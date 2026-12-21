import asyncio
import mimetypes
import time
from pathlib import Path
from typing import Any, Callable, Coroutine, Dict, Optional
from urllib.parse import quote, unquote

from aiohttp import web

import mobile_icon_data
import mobile_web


class LanServer:
    """Local HTTP server handling zero-app iOS Shortcuts and mobile web companion traffic."""

    def __init__(
        self,
        get_state: Callable[[], Dict[str, Any]],
        on_incoming_text: Callable[[str, str], Coroutine[Any, Any, Dict[str, Any]]],
        on_incoming_image: Callable[[bytes, str, str, Optional[str], int, int], Coroutine[Any, Any, Dict[str, Any]]],
        on_incoming_file: Callable[[bytes, str, str, str, Optional[str], int, int], Coroutine[Any, Any, Dict[str, Any]]],
        on_smart_sync: Callable[[str, str, str], Coroutine[Any, Any, Dict[str, Any]]],
        get_latest_pc_item: Callable[[], Optional[Dict[str, Any]]],
        get_history: Callable[[], Any],
        get_file_by_id: Callable[[str], Optional[Path]],
    ):
        self._get_state = get_state
        self._on_incoming_text = on_incoming_text
        self._on_incoming_image = on_incoming_image
        self._on_incoming_file = on_incoming_file
        self._on_smart_sync = on_smart_sync
        self._get_latest_pc_item = get_latest_pc_item
        self._get_history = get_history
        self._get_file_by_id = get_file_by_id

        self._runner: Optional[web.AppRunner] = None
        self._site: Optional[web.TCPSite] = None
        self.port: int = 38421
        self.running: bool = False
        self.last_error: Optional[str] = None

    def _check_auth(self, request: web.Request) -> bool:
        expected = self._get_state().get("token") or ""
        if not expected:
            return True
        provided = (
            request.headers.get("X-CtrlMate-Token")
            or request.headers.get("X-DropMate-Token")
            or request.query.get("token")
            or ""
        ).strip()
        if not provided:
            auth = request.headers.get("Authorization", "")
            if auth.lower().startswith("bearer "):
                provided = auth[7:].strip()
        return provided == expected

    def _unauthorized(self) -> web.Response:
        return web.json_response({"ok": False, "error": "Unauthorized: invalid CtrlMate token"}, status=401)

    async def start(self, port: int = 38421) -> Dict[str, Any]:
        await self.stop()
        self.port = int(port)
        self.last_error = None

        app = web.Application(client_max_size=150 * 1024 * 1024)  # 150 MB max upload for LAN files/videos/ProRAW
        app.router.add_get("/apple-touch-icon.png", self._handle_icon)
        app.router.add_get("/apple-touch-icon-precomposed.png", self._handle_icon)
        app.router.add_get("/favicon.png", self._handle_icon)
        app.router.add_get("/favicon.ico", self._handle_icon)
        app.router.add_get("/manifest.json", self._handle_manifest)
        app.router.add_get("/api/ping", self._handle_ping)
        app.router.add_post("/api/sync", self._handle_sync)
        app.router.add_get("/api/pull", self._handle_pull)
        app.router.add_post("/api/push/text", self._handle_push_text)
        app.router.add_post("/api/push/image", self._handle_push_file_or_image)
        app.router.add_post("/api/push/file", self._handle_push_file_or_image)
        app.router.add_get("/api/history", self._handle_history)
        app.router.add_get("/api/file/{item_id}", self._handle_file)
        app.router.add_get("/m", self._handle_mobile_page)
        app.router.add_get("/", self._handle_mobile_page)

        try:
            self._runner = web.AppRunner(app)
            await self._runner.setup()
            self._site = web.TCPSite(self._runner, "0.0.0.0", self.port)
            await self._site.start()
            self.running = True
            return {"ok": True, "port": self.port}
        except Exception as exc:
            self.running = False
            self.last_error = str(exc)
            return {"ok": False, "error": str(exc), "port": self.port}

    async def stop(self):
        self.running = False
        if self._runner:
            try:
                await self._runner.cleanup()
            except Exception:
                pass
        self._runner = None
        self._site = None

    async def _handle_icon(self, request: web.Request) -> web.Response:
        return web.Response(
            body=mobile_icon_data.APPLE_TOUCH_ICON_PNG,
            content_type="image/png",
            headers={"Cache-Control": "public, max-age=86400"},
        )

    async def _handle_manifest(self, request: web.Request) -> web.Response:
        tok = (request.query.get("token") or "").strip()
        start_url = f"/m?token={quote(tok)}" if tok else "/m"
        return web.json_response(
            {
                "name": "CtrlMate",
                "short_name": "CtrlMate",
                "start_url": start_url,
                "display": "standalone",
                "background_color": "#f2f2f7",
                "theme_color": "#007aff",
                "icons": [
                    {
                        "src": "/apple-touch-icon.png",
                        "sizes": "180x180",
                        "type": "image/png",
                        "purpose": "any maskable",
                    }
                ],
            },
            headers={"Cache-Control": "no-cache"},
        )

    async def _handle_ping(self, request: web.Request) -> web.Response:
        st = self._get_state()
        return web.json_response(
            {
                "ok": True,
                "app": "CtrlMate",
                "version": st.get("version", "0.1.0"),
                "deviceName": st.get("deviceName", "Windows PC"),
                "lanIp": st.get("lanIp"),
                "port": self.port,
                "ts": time.time(),
            }
        )

    async def _handle_mobile_page(self, request: web.Request) -> web.Response:
        if not self._check_auth(request):
            return web.Response(
                text="<h1>CtrlMate</h1><p>请扫描电脑端 CtrlMate 配对向导中的二维码打开。</p>",
                content_type="text/html",
                charset="utf-8",
                status=401,
            )
        st = self._get_state()
        html = mobile_web.render_mobile_html(
            device_name=st.get("deviceName", "Windows PC"),
            token=st.get("token", ""),
            lan_url=st.get("lanUrl", ""),
            relay_url=st.get("relayUrl", ""),
        )
        return web.Response(text=html, content_type="text/html", charset="utf-8")

    async def _handle_push_text(self, request: web.Request) -> web.Response:
        if not self._check_auth(request):
            return self._unauthorized()
        text = ""
        ctype = (request.content_type or "").lower()
        if "json" in ctype:
            try:
                body = await request.json()
                text = str(body.get("text") or "")
            except Exception:
                text = (await request.text()) or ""
        elif "multipart" in ctype or "form-urlencoded" in ctype:
            data = await request.post()
            text = str(data.get("text") or "")
        else:
            text = (await request.text()) or ""

        text = text.strip("\x00")
        if not text:
            return web.json_response({"ok": False, "error": "Empty text"}, status=400)

        item = await self._on_incoming_text(text, "lan")
        return web.json_response({"ok": True, "action": "pushed", "channel": "lan", "item": item})

    async def _handle_pull(self, request: web.Request) -> web.Response:
        if not self._check_auth(request):
            return self._unauthorized()
        item = self._get_latest_pc_item()
        raw_mode = (request.query.get("raw") or "").lower()

        if raw_mode == "1" or raw_mode == "text":
            if not item:
                return web.Response(text="", content_type="text/plain", charset="utf-8")
            if item.get("kind") == "text":
                return web.Response(text=item.get("text", ""), content_type="text/plain", charset="utf-8")
            return web.Response(text=item.get("ocrText") or "", content_type="text/plain", charset="utf-8")

        if raw_mode in ("image", "file"):
            if item and item.get("kind") in ("image", "file") and item.get("filePath"):
                p = Path(item["filePath"])
                if p.exists():
                    headers = {}
                    fname = item.get("originalName") or item.get("filename") or p.name
                    if item.get("kind") == "file":
                        headers["Content-Disposition"] = f"attachment; filename*=UTF-8''{quote(fname)}"
                    return web.FileResponse(p, headers=headers)
            return web.Response(status=204)

        return web.json_response({"ok": True, "item": item})

    async def _handle_sync(self, request: web.Request) -> web.Response:
        """
        Single-button Smart Bidirectional Clipboard Sync for iOS Shortcuts:
        Accepts JSON {text, mode} or raw text body.
        Returns JSON {ok, action: 'pushed'|'pulled'|'noop', kind, text, ...}
        or plain text / binary image / binary file if ?raw=1 is set.
        """
        if not self._check_auth(request):
            return self._unauthorized()
        text = ""
        mode = (request.query.get("mode") or "auto").lower()
        ctype = (request.content_type or "").lower()
        if "json" in ctype:
            try:
                body = await request.json()
                text = str(body.get("text") or "")
                mode = str(body.get("mode") or mode).lower()
            except Exception:
                text = (await request.text()) or ""
        elif "form-urlencoded" in ctype or "multipart" in ctype:
            data = await request.post()
            text = str(data.get("text") or "")
            mode = str(data.get("mode") or mode).lower()
        else:
            text = (await request.text()) or ""

        result = await self._on_smart_sync(text, mode, "lan")
        if (request.query.get("raw") or "") == "1":
            if result.get("action") == "pulled":
                if result.get("kind") in ("image", "file") and result.get("filePath"):
                    p = Path(result["filePath"])
                    if p.exists():
                        headers = {}
                        fname = result.get("filename") or p.name
                        if result.get("kind") == "file":
                            headers["Content-Disposition"] = f"attachment; filename*=UTF-8''{quote(fname)}"
                        return web.FileResponse(p, headers=headers)
                if result.get("text"):
                    return web.Response(text=result["text"], content_type="text/plain", charset="utf-8")
            return web.Response(text="", content_type="text/plain", charset="utf-8")
        return web.json_response(result)

    async def _handle_push_file_or_image(self, request: web.Request) -> web.Response:
        """Unified upload endpoint: automatically handles both Photos (HEIC->PNG) and any generic Files (PDF/ZIP/DOCX/MP4)."""
        if not self._check_auth(request):
            return self._unauthorized()

        raw_bytes: bytes = b""
        filename = request.headers.get("X-Filename") or request.query.get("filename") or ""
        part_ctype = request.headers.get("Content-Type") or ""
        batch_id = request.headers.get("X-Batch-Id") or request.query.get("batch_id") or None
        index = int(request.headers.get("X-Batch-Index") or request.query.get("index") or 1)
        total = int(request.headers.get("X-Batch-Total") or request.query.get("total") or 1)

        ctype = (request.content_type or "").lower()
        if "multipart" in ctype:
            reader = await request.multipart()
            while True:
                part = await reader.next()
                if part is None:
                    break
                name = part.name or ""
                if name in ("file", "photo", "image") or part.filename:
                    if part.filename:
                        filename = part.filename
                    if part.headers.get("Content-Type"):
                        part_ctype = part.headers.get("Content-Type")
                    chunks = []
                    while True:
                        chunk = await part.read_chunk(size=256 * 1024)
                        if not chunk:
                            break
                        chunks.append(chunk)
                    raw_bytes = b"".join(chunks)
                elif name == "batch_id":
                    batch_id = (await part.text()).strip() or None
                elif name == "index":
                    try:
                        index = int((await part.text()).strip())
                    except Exception:
                        pass
                elif name == "total":
                    try:
                        total = int((await part.text()).strip())
                    except Exception:
                        pass
        else:
            raw_bytes = await request.read()

        if not raw_bytes:
            return web.json_response({"ok": False, "error": "Empty upload payload"}, status=400)

        if not filename:
            ext = mimetypes.guess_extension((part_ctype or "").split(";")[0].strip()) or ""
            filename = f"iphone_file{ext}" if ext else "iphone_file.bin"
        else:
            filename = unquote(filename)

        try:
            item = await self._on_incoming_file(raw_bytes, filename, part_ctype, "lan", batch_id, index, total)
            return web.json_response({"ok": True, "channel": "lan", "item": item})
        except Exception as exc:
            return web.json_response({"ok": False, "error": f"Upload failed: {exc}"}, status=400)

    async def _handle_history(self, request: web.Request) -> web.Response:
        if not self._check_auth(request):
            return self._unauthorized()
        return web.json_response({"ok": True, "items": self._get_history()})

    async def _handle_file(self, request: web.Request) -> web.Response:
        if not self._check_auth(request):
            return self._unauthorized()
        item_id = request.match_info.get("item_id", "")
        p = self._get_file_by_id(item_id)
        if not p or not p.exists():
            return web.Response(status=404, text="File not found")
        headers = {}
        if request.query.get("download") == "1":
            headers["Content-Disposition"] = f"attachment; filename*=UTF-8''{quote(p.name)}"
        return web.FileResponse(p, headers=headers)
