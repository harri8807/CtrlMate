import sys
# Force Windows COM Multithreaded Apartment (MTA) BEFORE WinRT imports
sys.coinit_flags = 0

import asyncio
import json
import os
import re
import secrets
import time
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional

import image_pipeline
import lan_server
import net_helper
import relay_client
import win_clipboard
import win_ocr

VERSION = "0.1.0"
MAX_HISTORY = 60

URL_RE = re.compile(r"https?://[^\s<>\"']+", re.IGNORECASE)
OTP_CONTEXT_RE = re.compile(
    r"(?:验证码|校验码|动态码|确认码|code|otp|pin|passcode|verification)[^0-9]{0,12}(\d{4,8})\b",
    re.IGNORECASE,
)
PURE_OTP_RE = re.compile(r"^\s*(\d{4,8})\s*$")


def emit(event: str, payload: Any):
    msg = json.dumps({"type": "event", "event": event, "data": payload}, ensure_ascii=False)
    sys.stdout.write(msg + "\n")
    sys.stdout.flush()


def reply(req_id: Optional[str], ok: bool, data: Any = None, error: Optional[str] = None):
    msg = json.dumps(
        {"type": "response", "id": req_id, "ok": ok, "data": data, "error": error},
        ensure_ascii=False,
    )
    sys.stdout.write(msg + "\n")
    sys.stdout.flush()


def extract_smart_meta(text: str) -> Dict[str, Any]:
    """Detect 2FA verification codes and URLs for one-click action chips."""
    otp = None
    m_pure = PURE_OTP_RE.match(text)
    if m_pure:
        otp = m_pure.group(1)
    else:
        m_ctx = OTP_CONTEXT_RE.search(text)
        if m_ctx:
            otp = m_ctx.group(1)
    urls = URL_RE.findall(text)
    return {
        "otpCode": otp,
        "firstUrl": urls[0] if urls else None,
        "charCount": len(text),
    }


class BridgeService:
    def __init__(self):
        self.loop: Optional[asyncio.AbstractEventLoop] = None
        self.data_dir = image_pipeline.get_app_data_dir()
        self.cache_dir = image_pipeline.get_cache_dir()
        self.files_dir = image_pipeline.get_files_dir()
        self.config_path = self.data_dir / "bridge_config.json"
        self.history_path = self.data_dir / "history.json"

        self.config: Dict[str, Any] = {
            "port": 38421,
            "token": secrets.token_urlsafe(18),
            "preferredIp": "",
            "autoCopyIncoming": True,
            "autoSyncPcClipboard": True,
            "autoOcrOnImage": False,
            "relayEnabled": False,
            "relayUrl": "",
            "relayToken": "",
        }
        self._load_config()

        self.history: List[Dict[str, Any]] = []
        self._load_history()

        self.clipboard = win_clipboard.ClipboardController()
        self.watcher = win_clipboard.ClipboardWatcher(self.clipboard, self._on_pc_clipboard_change)

        self.latest_pc_item: Optional[Dict[str, Any]] = None
        self.last_synced_hash: str = ""
        self._batch_buffers: Dict[str, Dict[str, Any]] = {}

        self.lan = lan_server.LanServer(
            get_state=self.get_connection_state,
            on_incoming_text=self.handle_incoming_text,
            on_incoming_image=self.handle_incoming_image,
            on_incoming_file=self.handle_incoming_file,
            on_smart_sync=self.handle_smart_sync,
            get_latest_pc_item=self.get_latest_pc_item,
            get_history=lambda: self.history[:30],
            get_file_by_id=self.find_file_by_id,
        )
        self.relay = relay_client.RelayClient(
            on_incoming_text=self.handle_incoming_text,
            on_incoming_image=self.handle_incoming_image,
            on_incoming_file=self.handle_incoming_file,
            on_status_change=lambda st: emit("relay_status", st),
        )

    def _load_config(self):
        if self.config_path.exists():
            try:
                saved = json.loads(self.config_path.read_text(encoding="utf-8"))
                self.config.update(saved)
            except Exception:
                pass
        if not self.config.get("token"):
            self.config["token"] = secrets.token_urlsafe(18)
        if not self.config.get("relayToken"):
            self.config["relayToken"] = self.config["token"]
        self._save_config()

    def _save_config(self):
        try:
            self.config_path.write_text(json.dumps(self.config, indent=2, ensure_ascii=False), encoding="utf-8")
        except Exception:
            pass

    def _load_history(self):
        if self.history_path.exists():
            try:
                items = json.loads(self.history_path.read_text(encoding="utf-8"))
                if isinstance(items, list):
                    self.history = items[:MAX_HISTORY]
            except Exception:
                self.history = []

    def _save_history(self):
        try:
            self.history_path.write_text(
                json.dumps(self.history[:MAX_HISTORY], ensure_ascii=False),
                encoding="utf-8",
            )
        except Exception:
            pass

    def _prepend_history(self, item: Dict[str, Any]):
        # Avoid duplicate consecutive entry with same hash & direction
        if self.history and self.history[0].get("hash") == item.get("hash") and self.history[0].get("direction") == item.get("direction"):
            self.history[0] = item
        else:
            self.history.insert(0, item)
            self.history = self.history[:MAX_HISTORY]
        self._save_history()

    def find_file_by_id(self, item_id: str) -> Optional[Path]:
        if self.latest_pc_item and self.latest_pc_item.get("id") == item_id and self.latest_pc_item.get("filePath"):
            return Path(self.latest_pc_item["filePath"])
        for it in self.history:
            if it.get("id") == item_id and it.get("filePath"):
                return Path(it["filePath"])
            for sub in it.get("batchFiles") or []:
                if sub.get("id") == item_id and sub.get("filePath"):
                    return Path(sub["filePath"])
        return None

    def get_connection_state(self) -> Dict[str, Any]:
        candidates = net_helper.list_lan_candidates()
        lan_ip = net_helper.get_best_lan_ip(self.config.get("preferredIp") or None)
        port = int(self.config.get("port") or 38421)
        token = self.config.get("token", "")
        lan_url = f"http://{lan_ip}:{port}"
        mobile_url = f"{lan_url}/m?token={token}"
        relay_url = (self.config.get("relayUrl") or "").strip().rstrip("/")
        relay_token = (self.config.get("relayToken") or token).strip()
        relay_mobile_url = f"{relay_url}/m?token={relay_token}" if relay_url else ""

        return {
            "version": VERSION,
            "deviceName": net_helper.get_device_name(),
            "lanIp": lan_ip,
            "port": port,
            "lanUrl": lan_url,
            "mobileUrl": mobile_url,
            "lanRunning": self.lan.running,
            "lanError": self.lan.last_error,
            "token": token,
            "candidates": candidates,
            "relayEnabled": bool(self.config.get("relayEnabled")),
            "relayUrl": relay_url,
            "relayToken": relay_token,
            "relayMobileUrl": relay_mobile_url,
            "relayStatus": self.relay.get_status(),
            "firewallCommand": net_helper.get_firewall_command(port),
            "heifSupported": image_pipeline.HEIF_SUPPORTED,
            "cacheDir": str(self.cache_dir),
            "filesDir": str(self.files_dir),
            "config": self.config,
        }

    def get_latest_pc_item(self) -> Optional[Dict[str, Any]]:
        if self.latest_pc_item:
            return self.latest_pc_item
        # Fallback: read current live Windows clipboard if nothing captured yet
        snap = self.clipboard.read_snapshot()
        if not snap:
            return None
        if snap["kind"] == "text":
            return {
                "id": uuid.uuid4().hex[:10],
                "kind": "text",
                "text": snap["text"],
                "hash": snap["hash"],
                "direction": "pc_to_phone",
                "channel": "local",
                "ts": snap["ts"],
                **extract_smart_meta(snap["text"]),
            }
        return None

    def _on_pc_clipboard_change(self, snap: Dict[str, Any]):
        if not self.config.get("autoSyncPcClipboard", True):
            return
        if not self.loop:
            return
        asyncio.run_coroutine_threadsafe(self._process_pc_clipboard_snap(snap), self.loop)

    async def _process_pc_clipboard_snap(self, snap: Dict[str, Any]):
        kind = snap.get("kind")
        if kind == "text":
            text = snap.get("text", "")
            digest = snap.get("hash", win_clipboard.sha256_text(text))
            item = {
                "id": uuid.uuid4().hex[:10],
                "kind": "text",
                "text": text,
                "hash": digest,
                "direction": "pc_to_phone",
                "channel": "local",
                "ts": time.time(),
                **extract_smart_meta(text),
            }
            self.latest_pc_item = item
            self._prepend_history(item)
            emit("clipboard_item", {"item": item, "showPopup": False})
            if self.relay.enabled:
                asyncio.create_task(self.relay.push_pc_text(text, digest))

        elif kind == "image":
            raw = snap.get("rawBytes") or b""
            if not raw:
                return
            try:
                info = await self.loop.run_in_executor(
                    None,
                    image_pipeline.process_image_bytes,
                    raw,
                    snap.get("filename") or "pc_screenshot.png",
                    self.cache_dir,
                )
            except Exception:
                return
            item = {
                "id": info["id"],
                "kind": "image",
                "direction": "pc_to_phone",
                "channel": "local",
                "ts": time.time(),
                "hash": info["sha256"],
                **info,
            }
            self.latest_pc_item = item
            self._prepend_history(item)
            emit("clipboard_item", {"item": item, "showPopup": False})
            if self.relay.enabled:
                png_bytes = Path(info["filePath"]).read_bytes()
                asyncio.create_task(self.relay.push_pc_image(png_bytes, info["filename"], info["sha256"]))

        elif kind == "file":
            raw = snap.get("rawBytes") or b""
            if not raw:
                return
            try:
                info = await self.loop.run_in_executor(
                    None,
                    image_pipeline.process_generic_file_bytes,
                    raw,
                    snap.get("filename") or "file.bin",
                    self.files_dir,
                )
            except Exception:
                return
            item = {
                "id": info["id"],
                "kind": "file",
                "direction": "pc_to_phone",
                "channel": "local",
                "ts": time.time(),
                "hash": info["sha256"],
                **info,
            }
            self.latest_pc_item = item
            self._prepend_history(item)
            emit("clipboard_item", {"item": item, "showPopup": False})
            if self.relay.enabled:
                asyncio.create_task(
                    self.relay.push_pc_file(raw, info["originalName"], info["mimeType"], info["sha256"])
                )

    async def handle_incoming_text(self, text: str, channel: str = "lan") -> Dict[str, Any]:
        digest = win_clipboard.sha256_text(text)
        copied = False
        if self.config.get("autoCopyIncoming", True):
            res = self.clipboard.set_text(text)
            copied = bool(res.get("ok"))

        self.last_synced_hash = digest
        item = {
            "id": uuid.uuid4().hex[:10],
            "kind": "text",
            "text": text,
            "hash": digest,
            "direction": "phone_to_pc",
            "channel": channel,
            "copiedToClipboard": copied,
            "ts": time.time(),
            **extract_smart_meta(text),
        }
        self.latest_pc_item = item
        self._prepend_history(item)
        emit("clipboard_item", {"item": item, "showPopup": True})
        return item

    async def handle_incoming_image(
        self,
        raw_bytes: bytes,
        filename: str,
        channel: str = "lan",
        batch_id: Optional[str] = None,
        index: int = 1,
        total: int = 1,
    ) -> Dict[str, Any]:
        info = await self.loop.run_in_executor(
            None,
            image_pipeline.process_image_bytes,
            raw_bytes,
            filename,
            self.cache_dir,
        )

        # Multi-photo batch aggregation
        if batch_id and total > 1:
            buf = self._batch_buffers.setdefault(
                batch_id,
                {"files": [], "total": total, "ts": time.time(), "channel": channel},
            )
            buf["files"].append(info)
            is_complete = len(buf["files"]) >= total
            all_paths = [f["filePath"] for f in buf["files"]]
            copied = False
            if self.config.get("autoCopyIncoming", True):
                if len(all_paths) == 1:
                    copied = bool(self.clipboard.set_image_file(all_paths[0]).get("ok"))
                else:
                    copied = bool(self.clipboard.set_files(all_paths).get("ok"))

            item = {
                "id": buf["files"][0]["id"],
                "kind": "image",
                "direction": "phone_to_pc",
                "channel": channel,
                "copiedToClipboard": copied,
                "ts": time.time(),
                "hash": info["sha256"],
                "batchId": batch_id,
                "batchCount": len(buf["files"]),
                "batchTotal": total,
                "batchFiles": [
                    {
                        "id": f["id"],
                        "filePath": f["filePath"],
                        "filename": f["filename"],
                        "thumbDataUrl": f["thumbDataUrl"],
                        "originalFormat": f["originalFormat"],
                    }
                    for f in buf["files"]
                ],
                **info,
            }
            if is_complete:
                self._batch_buffers.pop(batch_id, None)
            self.latest_pc_item = item
            self._prepend_history(item)
            emit("clipboard_item", {"item": item, "showPopup": is_complete or index == 1})
            return item

        # Single photo flow -> directly set CF_DIB + PNG so Ctrl+V works everywhere
        copied = False
        if self.config.get("autoCopyIncoming", True):
            res = self.clipboard.set_image_file(info["filePath"])
            copied = bool(res.get("ok"))

        ocr_text = None
        if self.config.get("autoOcrOnImage", False):
            ocr_res = await win_ocr.ocr_image_file(info["filePath"])
            if ocr_res.get("ok") and ocr_res.get("text"):
                ocr_text = ocr_res["text"]

        item = {
            "id": info["id"],
            "kind": "image",
            "direction": "phone_to_pc",
            "channel": channel,
            "copiedToClipboard": copied,
            "ocrText": ocr_text,
            "ts": time.time(),
            "hash": info["sha256"],
            "batchCount": 1,
            "batchTotal": 1,
            **info,
        }
        self.latest_pc_item = item
        self._prepend_history(item)
        emit("clipboard_item", {"item": item, "showPopup": True})
        return item

    async def handle_incoming_file(
        self,
        raw_bytes: bytes,
        filename: str,
        content_type: str = "",
        channel: str = "lan",
        batch_id: Optional[str] = None,
        index: int = 1,
        total: int = 1,
    ) -> Dict[str, Any]:
        """Auto-route incoming upload: images go through HEIC->PNG pipeline; all other files save cleanly & set CF_HDROP."""
        if image_pipeline.is_image_file(filename, content_type):
            try:
                return await self.handle_incoming_image(raw_bytes, filename, channel, batch_id, index, total)
            except Exception:
                # Fallback to generic file if decoding fails (e.g. unsupported RAW or SVG)
                pass

        info = await self.loop.run_in_executor(
            None,
            image_pipeline.process_generic_file_bytes,
            raw_bytes,
            filename,
            self.files_dir,
        )

        # Multi-file batch aggregation
        if batch_id and total > 1:
            buf = self._batch_buffers.setdefault(
                batch_id,
                {"files": [], "total": total, "ts": time.time(), "channel": channel},
            )
            buf["files"].append(info)
            is_complete = len(buf["files"]) >= total
            all_paths = [f["filePath"] for f in buf["files"]]
            copied = False
            if self.config.get("autoCopyIncoming", True):
                copied = bool(self.clipboard.set_files(all_paths).get("ok"))

            item = {
                "id": buf["files"][0]["id"],
                "kind": "file",
                "direction": "phone_to_pc",
                "channel": channel,
                "copiedToClipboard": copied,
                "ts": time.time(),
                "hash": info["sha256"],
                "batchId": batch_id,
                "batchCount": len(buf["files"]),
                "batchTotal": total,
                "batchFiles": [
                    {
                        "id": f["id"],
                        "filePath": f["filePath"],
                        "filename": f["filename"],
                        "originalName": f["originalName"],
                        "ext": f["ext"],
                        "sizeBytes": f["sizeBytes"],
                    }
                    for f in buf["files"]
                ],
                **info,
            }
            if is_complete:
                self._batch_buffers.pop(batch_id, None)
            self.latest_pc_item = item
            self._prepend_history(item)
            emit("clipboard_item", {"item": item, "showPopup": is_complete or index == 1})
            return item

        copied = False
        if self.config.get("autoCopyIncoming", True):
            res = self.clipboard.set_files([info["filePath"]])
            copied = bool(res.get("ok"))

        item = {
            "id": info["id"],
            "kind": "file",
            "direction": "phone_to_pc",
            "channel": channel,
            "copiedToClipboard": copied,
            "ts": time.time(),
            "hash": info["sha256"],
            "batchCount": 1,
            "batchTotal": 1,
            **info,
        }
        self.latest_pc_item = item
        self._prepend_history(item)
        emit("clipboard_item", {"item": item, "showPopup": True})
        return item

    async def handle_smart_sync(self, phone_text: str, mode: str = "auto", channel: str = "lan") -> Dict[str, Any]:
        """
        Single-button smart bidirectional clipboard sync:
        - mode == 'push': always push phone_text -> PC
        - mode == 'pull': always pull PC latest -> phone
        - mode == 'auto': if phone_text is non-empty AND different from lastSyncedHash and PC latest -> push;
                          else -> pull PC latest to phone!
        """
        clean_phone = (phone_text or "").strip("\x00")
        phone_hash = win_clipboard.sha256_text(clean_phone) if clean_phone else ""
        pc_item = self.get_latest_pc_item()
        pc_hash = (pc_item or {}).get("hash", "")

        if mode == "push":
            if not clean_phone:
                return {"ok": False, "action": "noop", "message": "iPhone 剪贴板为空"}
            item = await self.handle_incoming_text(clean_phone, channel)
            return {"ok": True, "action": "pushed", "message": "已发送到电脑剪贴板", "item": item}

        if mode == "pull":
            if not pc_item:
                return {"ok": True, "action": "noop", "message": "电脑剪贴板暂无内容", "text": ""}
            self.last_synced_hash = pc_hash
            return {
                "ok": True,
                "action": "pulled",
                "kind": pc_item.get("kind"),
                "text": pc_item.get("text", ""),
                "item": pc_item,
                "message": "已从电脑同步到 iPhone",
            }

        # Smart AUTO decision
        # If PC just staged/copied a brand-new image or file (not yet pulled by phone), prioritize pulling it!
        if pc_item and pc_item.get("kind") in ("image", "file") and pc_hash and pc_hash != self.last_synced_hash:
            self.last_synced_hash = pc_hash
            return {
                "ok": True,
                "action": "pulled",
                "kind": pc_item.get("kind"),
                "filePath": pc_item.get("filePath"),
                "filename": pc_item.get("originalName") or pc_item.get("filename"),
                "message": "已拉取电脑图片/文件到 iPhone",
                "item": pc_item,
            }

        if clean_phone and phone_hash != self.last_synced_hash and phone_hash != pc_hash:
            item = await self.handle_incoming_text(clean_phone, channel)
            return {
                "ok": True,
                "action": "pushed",
                "kind": "text",
                "text": clean_phone,
                "message": "已发送到电脑，直接 Ctrl+V",
                "item": item,
            }

        if pc_item and pc_item.get("kind") == "text" and pc_item.get("text"):
            self.last_synced_hash = pc_hash
            return {
                "ok": True,
                "action": "pulled",
                "kind": "text",
                "text": pc_item["text"],
                "message": "已复制电脑剪贴板到 iPhone",
                "item": pc_item,
            }

        if pc_item and pc_item.get("kind") in ("image", "file") and pc_item.get("filePath"):
            self.last_synced_hash = pc_hash
            return {
                "ok": True,
                "action": "pulled",
                "kind": pc_item.get("kind"),
                "filePath": pc_item.get("filePath"),
                "filename": pc_item.get("originalName") or pc_item.get("filename"),
                "message": "已拉取电脑图片/文件到 iPhone",
                "item": pc_item,
            }

        return {
            "ok": True,
            "action": "noop",
            "text": "",
            "message": "双端已是最新状态",
        }

    async def handle_command(self, cmd: Dict[str, Any]):
        req_id = cmd.get("id")
        action = cmd.get("action")
        params = cmd.get("params") or {}

        try:
            if action == "ping":
                reply(req_id, True, {"ts": time.time(), "version": VERSION})

            elif action == "get_status":
                st = self.get_connection_state()
                st["history"] = self.history[:MAX_HISTORY]
                st["latestPcItem"] = self.latest_pc_item
                reply(req_id, True, st)

            elif action == "get_pairing_info":
                st = self.get_connection_state()
                lan_qr = net_helper.make_qr_svg(st["mobileUrl"])
                relay_qr = net_helper.make_qr_svg(st["relayMobileUrl"]) if st["relayMobileUrl"] else ""
                reply(
                    req_id,
                    True,
                    {
                        **st,
                        "lanQrSvg": lan_qr,
                        "relayQrSvg": relay_qr,
                    },
                )

            elif action == "set_config":
                old_port = int(self.config.get("port") or 38421)
                self.config.update(params)
                self._save_config()

                new_port = int(self.config.get("port") or 38421)
                if new_port != old_port or not self.lan.running:
                    await self.lan.start(new_port)

                self.relay.configure(
                    bool(self.config.get("relayEnabled")),
                    str(self.config.get("relayUrl") or ""),
                    str(self.config.get("relayToken") or self.config.get("token") or ""),
                )
                reply(req_id, True, self.get_connection_state())

            elif action == "regenerate_token":
                new_token = secrets.token_urlsafe(18)
                self.config["token"] = new_token
                if not params.get("keepRelayToken"):
                    self.config["relayToken"] = new_token
                self._save_config()
                self.relay.configure(
                    bool(self.config.get("relayEnabled")),
                    str(self.config.get("relayUrl") or ""),
                    str(self.config.get("relayToken") or new_token),
                )
                reply(req_id, True, self.get_connection_state())

            elif action == "test_relay":
                url = str(params.get("relayUrl") or self.config.get("relayUrl") or "")
                tok = str(params.get("relayToken") or self.config.get("relayToken") or self.config.get("token") or "")
                res = await self.relay.test_connection(url, tok)
                reply(req_id, bool(res.get("ok")), res, res.get("error"))

            elif action == "add_firewall_rule":
                port = int(self.config.get("port") or 38421)
                res = net_helper.add_firewall_rule_elevated(port)
                reply(req_id, bool(res.get("ok")), res, res.get("error"))

            elif action == "copy_item":
                item_id = params.get("id")
                target = next((x for x in self.history if x.get("id") == item_id), None)
                if not target:
                    reply(req_id, False, error="Item not found")
                    return
                if target.get("kind") == "text":
                    res = self.clipboard.set_text(target.get("text", ""))
                elif target.get("kind") == "file":
                    batch_files = target.get("batchFiles") or []
                    if len(batch_files) > 1:
                        res = self.clipboard.set_files([f["filePath"] for f in batch_files])
                    else:
                        res = self.clipboard.set_files([target.get("filePath", "")])
                else:
                    batch_files = target.get("batchFiles") or []
                    if len(batch_files) > 1:
                        res = self.clipboard.set_files([f["filePath"] for f in batch_files])
                    else:
                        res = self.clipboard.set_image_file(target.get("filePath", ""))
                reply(req_id, bool(res.get("ok")), res, res.get("error"))

            elif action == "copy_text":
                text = str(params.get("text") or "")
                res = self.clipboard.set_text(text)
                reply(req_id, bool(res.get("ok")), res, res.get("error"))

            elif action == "ocr_item":
                file_path = str(params.get("filePath") or "")
                item_id = params.get("id")
                if not file_path and item_id:
                    found = self.find_file_by_id(item_id)
                    file_path = str(found) if found else ""
                res = await win_ocr.ocr_image_file(file_path)
                if res.get("ok") and res.get("text"):
                    if params.get("copyToClipboard", True):
                        self.clipboard.set_text(res["text"])
                    if item_id:
                        for it in self.history:
                            if it.get("id") == item_id:
                                it["ocrText"] = res["text"]
                                self._save_history()
                                break
                reply(req_id, bool(res.get("ok")), res, res.get("error"))

            elif action == "stage_pc_file":
                # Drag-and-drop or pick ANY local Windows image/file to send to iPhone
                fp = Path(str(params.get("filePath") or ""))
                if not fp.exists() or not fp.is_file():
                    reply(req_id, False, error="File not found")
                    return
                if fp.stat().st_size > 150 * 1024 * 1024:
                    reply(req_id, False, error="单个文件暂不支持超过 150 MB")
                    return
                raw = fp.read_bytes()
                if image_pipeline.is_image_file(fp.name):
                    try:
                        info = await self.loop.run_in_executor(
                            None,
                            image_pipeline.process_image_bytes,
                            raw,
                            fp.name,
                            self.cache_dir,
                        )
                        item = {
                            "id": info["id"],
                            "kind": "image",
                            "direction": "pc_to_phone",
                            "channel": "local",
                            "ts": time.time(),
                            "hash": info["sha256"],
                            **info,
                        }
                        self.latest_pc_item = item
                        if self.last_synced_hash == item["hash"]:
                            self.last_synced_hash = ""
                        self._prepend_history(item)
                        if self.relay.enabled:
                            png_bytes = Path(info["filePath"]).read_bytes()
                            asyncio.create_task(self.relay.push_pc_image(png_bytes, info["filename"], info["sha256"]))
                        emit("clipboard_item", {"item": item, "showPopup": False})
                        reply(req_id, True, {"item": item})
                        return
                    except Exception:
                        pass

                info = await self.loop.run_in_executor(
                    None,
                    image_pipeline.process_generic_file_bytes,
                    raw,
                    fp.name,
                    self.files_dir,
                )
                item = {
                    "id": info["id"],
                    "kind": "file",
                    "direction": "pc_to_phone",
                    "channel": "local",
                    "ts": time.time(),
                    "hash": info["sha256"],
                    **info,
                }
                self.latest_pc_item = item
                if self.last_synced_hash == item["hash"]:
                    self.last_synced_hash = ""
                self._prepend_history(item)
                if self.relay.enabled:
                    asyncio.create_task(
                        self.relay.push_pc_file(raw, info["originalName"], info["mimeType"], info["sha256"])
                    )
                emit("clipboard_item", {"item": item, "showPopup": False})
                reply(req_id, True, {"item": item})

            elif action == "delete_history_item":
                item_id = params.get("id")
                self.history = [x for x in self.history if x.get("id") != item_id]
                self._save_history()
                reply(req_id, True, {"history": self.history})

            elif action == "clear_history":
                self.history = []
                self._save_history()
                reply(req_id, True, {"history": []})

            elif action == "simulate_toast":
                mode = params.get("mode", "text")
                if mode == "text":
                    demo = {
                        "id": "demo_" + uuid.uuid4().hex[:6],
                        "kind": "text",
                        "text": "【DropMate】您的登录验证码是 849201，5 分钟内有效。https://github.com",
                        "hash": "demo",
                        "direction": "phone_to_pc",
                        "channel": "lan",
                        "copiedToClipboard": True,
                        "ts": time.time(),
                        "otpCode": "849201",
                        "firstUrl": "https://github.com",
                        "charCount": 42,
                        "simulated": True,
                    }
                    emit("clipboard_item", {"item": demo, "showPopup": True})
                    reply(req_id, True, demo)
                else:
                    # Generate a crisp demo PNG card via Pillow
                    from PIL import Image, ImageDraw
                    import io

                    im = Image.new("RGB", (640, 400), (24, 30, 46))
                    dr = ImageDraw.Draw(im)
                    dr.rounded_rectangle([32, 32, 608, 368], radius=24, fill=(40, 52, 82), outline=(90, 160, 255), width=3)
                    dr.text((72, 120), "DropMate Demo Photo", fill=(245, 248, 255))
                    dr.text((72, 175), "HEIC -> PNG Auto Converted", fill=(150, 210, 255))
                    dr.text((72, 230), "Ready for Ctrl+V & Offline OCR", fill=(120, 235, 160))
                    buf = io.BytesIO()
                    im.save(buf, format="PNG")
                    item = await self.handle_incoming_image(buf.getvalue(), "IMG_DEMO.HEIC", "lan")
                    reply(req_id, True, item)

            else:
                reply(req_id, False, error=f"Unknown action: {action}")
        except Exception as exc:
            reply(req_id, False, error=str(exc))

    async def run(self):
        self.loop = asyncio.get_running_loop()
        image_pipeline.prune_cache(self.cache_dir, max_age_days=7, max_files=200)

        lan_res = await self.lan.start(int(self.config.get("port") or 38421))
        self.watcher.start()
        self.relay.configure(
            bool(self.config.get("relayEnabled")),
            str(self.config.get("relayUrl") or ""),
            str(self.config.get("relayToken") or self.config.get("token") or ""),
        )

        emit("ready", {"lan": lan_res, "state": self.get_connection_state()})

        while True:
            line = await self.loop.run_in_executor(None, sys.stdin.readline)
            if not line:
                break
            line = line.strip()
            if not line:
                continue
            try:
                cmd = json.loads(line)
            except json.JSONDecodeError:
                continue
            asyncio.create_task(self.handle_command(cmd))

        self.watcher.stop()
        await self.relay.stop()
        await self.lan.stop()


if __name__ == "__main__":
    sys.stdin.reconfigure(encoding="utf-8")
    sys.stdout.reconfigure(encoding="utf-8")
    service = BridgeService()
    asyncio.run(service.run())
