import asyncio
import time
import urllib.request
from typing import Any, Callable, Coroutine, Dict, Optional

import aiohttp


class RelayClient:
    """
    Optional Cloudflare Workers Relay client for Company Wi-Fi isolation & 5G cellular fallback.
    - Polls the user's Relay inbox every 2.5s when enabled and pulls iPhone->PC items.
    - Pushes latest PC clipboard updates to Relay so iPhone on 5G can pull them instantly.
    """

    def __init__(
        self,
        on_incoming_text: Callable[[str, str], Coroutine[Any, Any, Dict[str, Any]]],
        on_incoming_image: Callable[[bytes, str, str, Optional[str], int, int], Coroutine[Any, Any, Dict[str, Any]]],
        on_incoming_file: Callable[[bytes, str, str, str, Optional[str], int, int], Coroutine[Any, Any, Dict[str, Any]]],
        on_status_change: Callable[[Dict[str, Any]], None],
    ):
        self._on_incoming_text = on_incoming_text
        self._on_incoming_image = on_incoming_image
        self._on_incoming_file = on_incoming_file
        self._on_status_change = on_status_change

        self.enabled: bool = False
        self.relay_url: str = ""
        self.token: str = ""
        self.poll_interval: float = 2.5

        self._task: Optional[asyncio.Task] = None
        self._session: Optional[aiohttp.ClientSession] = None
        self._seen_ids: Dict[str, float] = {}
        self.connected: bool = False
        self.last_error: Optional[str] = None
        self.last_ok_ts: float = 0.0

    def configure(self, enabled: bool, relay_url: str, token: str):
        clean_url = (relay_url or "").strip().rstrip("/")
        changed = (
            enabled != self.enabled
            or clean_url != self.relay_url
            or token != self.token
        )
        self.enabled = bool(enabled and clean_url and token)
        self.relay_url = clean_url
        self.token = (token or "").strip()

        if not self.enabled:
            self.connected = False
            self.last_error = None
            if self._task and not self._task.done():
                self._task.cancel()
            self._task = None
            self._emit_status()
            return

        if changed or not self._task or self._task.done():
            if self._task and not self._task.done():
                self._task.cancel()
            self._task = asyncio.create_task(self._poll_loop())

    def get_status(self) -> Dict[str, Any]:
        return {
            "enabled": self.enabled,
            "connected": self.connected,
            "relayUrl": self.relay_url,
            "lastError": self.last_error,
            "lastOkTs": self.last_ok_ts,
        }

    def _emit_status(self):
        try:
            self._on_status_change(self.get_status())
        except Exception:
            pass

    async def _ensure_session(self) -> aiohttp.ClientSession:
        if self._session is None or self._session.closed:
            timeout = aiohttp.ClientTimeout(total=15)
            self._session = aiohttp.ClientSession(timeout=timeout, trust_env=True)
        return self._session

    def _get_proxy_url(self, target_url: str) -> Optional[str]:
        """Respect Windows System Proxy (IE/WinINET registry) as well as env HTTP(S)_PROXY."""
        try:
            proxies = urllib.request.getproxies()
            scheme = "https" if (target_url or "").lower().startswith("https://") else "http"
            proxy = proxies.get(scheme) or proxies.get("http") or proxies.get("all")
            if not proxy:
                return None
            if "://" not in proxy:
                proxy = f"http://{proxy}"
            # aiohttp supports http/https proxies directly
            if proxy.lower().startswith(("http://", "https://")):
                return proxy
        except Exception:
            pass
        return None

    async def stop(self):
        self.enabled = False
        if self._task and not self._task.done():
            self._task.cancel()
            try:
                await self._task
            except Exception:
                pass
        self._task = None
        if self._session and not self._session.closed:
            await self._session.close()
        self._session = None

    def _headers(self) -> Dict[str, str]:
        return {
            "Authorization": f"Bearer {self.token}",
            "X-CtrlMate-Token": self.token,
            "X-DropMate-Token": self.token,
        }

    async def test_connection(self, relay_url: str, token: str) -> Dict[str, Any]:
        url = (relay_url or "").strip().rstrip("/")
        if not url:
            return {"ok": False, "error": "Relay URL is empty"}
        try:
            sess = await self._ensure_session()
            proxy = self._get_proxy_url(url)
            async with sess.get(
                f"{url}/api/ping",
                headers={"Authorization": f"Bearer {token}", "X-CtrlMate-Token": token, "X-DropMate-Token": token},
                proxy=proxy,
            ) as resp:
                data = await resp.json()
                return {"ok": resp.status == 200 and bool(data.get("ok")), "data": data, "status": resp.status}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    async def push_pc_text(self, text: str, text_hash: str) -> bool:
        if not self.enabled or not text:
            return False
        try:
            sess = await self._ensure_session()
            proxy = self._get_proxy_url(self.relay_url)
            async with sess.post(
                f"{self.relay_url}/api/pc/clipboard",
                headers=self._headers(),
                json={"kind": "text", "text": text, "hash": text_hash, "ts": time.time()},
                proxy=proxy,
            ) as resp:
                return resp.status == 200
        except Exception:
            return False

    async def push_pc_image(self, png_bytes: bytes, filename: str, digest: str) -> bool:
        if not self.enabled or not png_bytes or len(png_bytes) > 18 * 1024 * 1024:
            return False
        try:
            sess = await self._ensure_session()
            proxy = self._get_proxy_url(self.relay_url)
            headers = self._headers()
            headers["Content-Type"] = "image/png"
            headers["X-Filename"] = filename or "pc_clipboard.png"
            headers["X-Content-Hash"] = digest
            async with sess.post(
                f"{self.relay_url}/api/pc/image",
                headers=headers,
                data=png_bytes,
                proxy=proxy,
            ) as resp:
                return resp.status == 200
        except Exception:
            return False

    async def push_pc_file(self, raw_bytes: bytes, filename: str, mime_type: str, digest: str) -> bool:
        if not self.enabled or not raw_bytes or len(raw_bytes) > 18 * 1024 * 1024:
            return False
        try:
            from urllib.parse import quote

            sess = await self._ensure_session()
            proxy = self._get_proxy_url(self.relay_url)
            headers = self._headers()
            headers["Content-Type"] = mime_type or "application/octet-stream"
            headers["X-Filename"] = quote(filename or "file.bin")
            headers["X-Content-Hash"] = digest
            async with sess.post(
                f"{self.relay_url}/api/pc/file",
                headers=headers,
                data=raw_bytes,
                proxy=proxy,
            ) as resp:
                return resp.status == 200
        except Exception:
            return False

    async def _poll_loop(self):
        backoff = self.poll_interval
        while self.enabled:
            try:
                sess = await self._ensure_session()
                proxy = self._get_proxy_url(self.relay_url)
                async with sess.get(
                    f"{self.relay_url}/api/pc/inbox",
                    headers=self._headers(),
                    proxy=proxy,
                ) as resp:
                    if not self.enabled:
                        break
                    if resp.status == 200:
                        data = await resp.json()
                        if not self.enabled:
                            break
                        if not self.connected:
                            self.connected = True
                            self.last_error = None
                            self._emit_status()
                        self.last_ok_ts = time.time()
                        backoff = self.poll_interval

                        items = data.get("items") or []
                        for entry in items:
                            if not self.enabled:
                                break
                            await self._process_relay_entry(sess, entry, proxy)
                    elif resp.status == 401:
                        self.connected = False
                        self.last_error = "Relay Token 不匹配 (401)"
                        self._emit_status()
                        backoff = min(backoff * 2, 15.0)
                    else:
                        self.connected = False
                        self.last_error = f"Relay HTTP {resp.status}"
                        self._emit_status()
                        backoff = min(backoff * 1.5, 15.0)
            except asyncio.CancelledError:
                break
            except Exception as exc:
                if not self.enabled:
                    break
                self.connected = False
                self.last_error = str(exc)
                self._emit_status()
                backoff = min(backoff * 1.5, 15.0)

            await asyncio.sleep(backoff)

    async def _process_relay_entry(
        self, sess: aiohttp.ClientSession, entry: Dict[str, Any], proxy: Optional[str] = None
    ):
        eid = str(entry.get("id") or "")
        if not eid:
            return
        now = time.time()
        self._seen_ids = {k: v for k, v in self._seen_ids.items() if v > now}
        if eid in self._seen_ids:
            return
        self._seen_ids[eid] = now + 600

        kind = entry.get("kind")
        if kind == "text":
            text = str(entry.get("text") or "")
            if text:
                await self._on_incoming_text(text, "relay")
        elif kind in ("image", "file"):
            # Fetch binary blob from relay (auto-routes images vs generic files)
            try:
                async with sess.get(
                    f"{self.relay_url}/api/pc/inbox/{eid}/blob",
                    headers=self._headers(),
                    proxy=proxy,
                ) as resp:
                    if resp.status == 200:
                        raw = await resp.read()
                        if raw:
                            await self._on_incoming_file(
                                raw,
                                str(entry.get("filename") or ("iphone_5g.heic" if kind == "image" else "iphone_5g.bin")),
                                str(entry.get("mimeType") or ""),
                                "relay",
                                entry.get("batchId"),
                                int(entry.get("index") or 1),
                                int(entry.get("total") or 1),
                            )
            except Exception:
                pass

        # Acknowledge / burn after read
        try:
            await sess.delete(f"{self.relay_url}/api/pc/inbox/{eid}", headers=self._headers(), proxy=proxy)
        except Exception:
            pass
