import ctypes
import hashlib
import io
import os
import struct
import threading
import time
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional

import win32clipboard
import win32con
import win32gui
from PIL import Image, ImageGrab

import image_pipeline

CF_PNG = win32clipboard.RegisterClipboardFormat("PNG")
WM_CLIPBOARDUPDATE = 0x031D
IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp", ".bmp", ".heic", ".heif"}


def sha256_text(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _open_clipboard_retry(retries: int = 8, delay: float = 0.035) -> bool:
    for _ in range(retries):
        try:
            win32clipboard.OpenClipboard()
            return True
        except Exception:
            time.sleep(delay)
    return False


def _pack_hdrop(paths: List[str]) -> bytes:
    """Build Win32 DROPFILES structure (UTF-16LE, double null-terminated)."""
    # struct DROPFILES { DWORD pFiles; POINT pt; BOOL fNC; BOOL fWide; } -> 20 bytes
    header = struct.pack("<IiiiI", 20, 0, 0, 0, 1)
    joined = "\0".join(str(Path(p).resolve()) for p in paths) + "\0\0"
    return header + joined.encode("utf-16le")


class ClipboardController:
    """Thread-safe Windows clipboard reader/writer with echo-loop protection."""

    def __init__(self):
        self._lock = threading.Lock()
        self._ignore_hashes: Dict[str, float] = {}

    def _mark_ignore(self, digest: str, ttl_sec: float = 4.0):
        now = time.time()
        self._ignore_hashes = {k: v for k, v in self._ignore_hashes.items() if v > now}
        self._ignore_hashes[digest] = now + ttl_sec

    def should_ignore(self, digest: str) -> bool:
        now = time.time()
        exp = self._ignore_hashes.get(digest, 0.0)
        return exp > now

    def set_text(self, text: str) -> Dict[str, Any]:
        digest = sha256_text(text)
        with self._lock:
            self._mark_ignore(digest)
            if not _open_clipboard_retry():
                return {"ok": False, "error": "Clipboard busy"}
            try:
                win32clipboard.EmptyClipboard()
                win32clipboard.SetClipboardData(win32con.CF_UNICODETEXT, text)
            finally:
                win32clipboard.CloseClipboard()
        return {"ok": True, "hash": digest}

    def set_image_file(self, png_path: str) -> Dict[str, Any]:
        """Write single image as both CF_DIB and PNG format so Ctrl+V works in WeChat/Chrome/Word/Figma."""
        p = Path(png_path)
        if not p.exists():
            return {"ok": False, "error": f"Image not found: {png_path}"}
        png_bytes = p.read_bytes()
        dib_bytes = image_pipeline.make_dib_bytes(str(p))
        digest = hashlib.sha256(png_bytes).hexdigest()
        dib_digest = hashlib.sha256(dib_bytes).hexdigest()

        with self._lock:
            self._mark_ignore(digest)
            self._mark_ignore(dib_digest)
            if not _open_clipboard_retry():
                return {"ok": False, "error": "Clipboard busy"}
            try:
                win32clipboard.EmptyClipboard()
                win32clipboard.SetClipboardData(win32con.CF_DIB, dib_bytes)
                win32clipboard.SetClipboardData(CF_PNG, png_bytes)
            finally:
                win32clipboard.CloseClipboard()
        return {"ok": True, "hash": digest}

    def set_files(self, file_paths: List[str]) -> Dict[str, Any]:
        valid = [str(Path(p).resolve()) for p in file_paths if Path(p).exists()]
        if not valid:
            return {"ok": False, "error": "No valid files"}
        digest = sha256_text("|".join(valid))
        hdrop = _pack_hdrop(valid)

        with self._lock:
            self._mark_ignore(digest)
            if not _open_clipboard_retry():
                return {"ok": False, "error": "Clipboard busy"}
            try:
                win32clipboard.EmptyClipboard()
                win32clipboard.SetClipboardData(win32con.CF_HDROP, hdrop)
            finally:
                win32clipboard.CloseClipboard()
        return {"ok": True, "hash": digest, "count": len(valid)}

    def read_snapshot(self) -> Optional[Dict[str, Any]]:
        """Read current Windows clipboard (text, bitmap screenshot, or copied image file)."""
        with self._lock:
            if not _open_clipboard_retry():
                return None
            try:
                # 1. Raw PNG format if present (prefer image when apps set both PNG + text path)
                if win32clipboard.IsClipboardFormatAvailable(CF_PNG):
                    png_bytes = win32clipboard.GetClipboardData(CF_PNG)
                    if isinstance(png_bytes, (bytes, bytearray)) and len(png_bytes) > 32:
                        raw = bytes(png_bytes)
                        return {
                            "kind": "image",
                            "rawBytes": raw,
                            "filename": "clipboard.png",
                            "hash": hashlib.sha256(raw).hexdigest(),
                            "ts": time.time(),
                        }

                # 2. Single copied image or regular file in Explorer / WeChat (CF_HDROP)
                if win32clipboard.IsClipboardFormatAvailable(win32con.CF_HDROP):
                    files = win32clipboard.GetClipboardData(win32con.CF_HDROP)
                    if isinstance(files, tuple) and len(files) == 1:
                        fp = Path(files[0])
                        if fp.is_file():
                            size = fp.stat().st_size
                            if fp.suffix.lower() in IMAGE_EXTS and size <= 25 * 1024 * 1024:
                                raw = fp.read_bytes()
                                return {
                                    "kind": "image",
                                    "rawBytes": raw,
                                    "filename": fp.name,
                                    "hash": hashlib.sha256(raw).hexdigest(),
                                    "ts": time.time(),
                                }
                            if 0 < size <= 25 * 1024 * 1024:
                                raw = fp.read_bytes()
                                return {
                                    "kind": "file",
                                    "filePath": str(fp),
                                    "rawBytes": raw,
                                    "filename": fp.name,
                                    "hash": hashlib.sha256(raw).hexdigest(),
                                    "ts": time.time(),
                                }

                # 3. Unicode text
                if win32clipboard.IsClipboardFormatAvailable(win32con.CF_UNICODETEXT):
                    text = win32clipboard.GetClipboardData(win32con.CF_UNICODETEXT)
                    if isinstance(text, str) and text.strip():
                        digest = sha256_text(text)
                        return {
                            "kind": "text",
                            "text": text,
                            "hash": digest,
                            "ts": time.time(),
                        }
            except Exception:
                return None
            finally:
                try:
                    win32clipboard.CloseClipboard()
                except Exception:
                    pass

        # 4. Standard DIB / screenshot bitmap (Win+Shift+S) via ImageGrab outside clipboard lock
        try:
            grabbed = ImageGrab.grabclipboard()
            if isinstance(grabbed, Image.Image):
                buf = io.BytesIO()
                grabbed.save(buf, format="PNG")
                raw = buf.getvalue()
                # Also compute DIB hash so our own CF_DIB write gets ignored properly
                dib_buf = io.BytesIO()
                rgb = grabbed.convert("RGB")
                rgb.save(dib_buf, format="BMP")
                dib_hash = hashlib.sha256(dib_buf.getvalue()[14:]).hexdigest()
                return {
                    "kind": "image",
                    "rawBytes": raw,
                    "filename": "screenshot.png",
                    "hash": hashlib.sha256(raw).hexdigest(),
                    "altHash": dib_hash,
                    "ts": time.time(),
                }
        except Exception:
            pass
        return None


class ClipboardWatcher:
    """Zero-polling Win32 AddClipboardFormatListener watcher on a hidden message-only window."""

    def __init__(self, controller: ClipboardController, on_change: Callable[[Dict[str, Any]], None]):
        self.controller = controller
        self.on_change = on_change
        self._thread: Optional[threading.Thread] = None
        self._hwnd: Optional[int] = None
        self._running = False
        self._last_hash: Optional[str] = None
        self._debounce_timer: Optional[threading.Timer] = None

    def start(self):
        if self._running:
            return
        self._running = True
        self._thread = threading.Thread(target=self._run_loop, name="DropMateClipboardWatcher", daemon=True)
        self._thread.start()

    def stop(self):
        self._running = False
        if self._debounce_timer:
            self._debounce_timer.cancel()
        if self._hwnd:
            try:
                win32gui.PostMessage(self._hwnd, win32con.WM_CLOSE, 0, 0)
            except Exception:
                pass

    def _handle_clipboard_update(self):
        if not self._running:
            return
        snap = self.controller.read_snapshot()
        if not snap:
            return
        digest = snap.get("hash") or ""
        alt = snap.get("altHash") or ""
        if self.controller.should_ignore(digest) or (alt and self.controller.should_ignore(alt)):
            self._last_hash = digest
            return
        if digest and digest == self._last_hash:
            return
        self._last_hash = digest
        try:
            self.on_change(snap)
        except Exception:
            pass

    def _schedule_read(self):
        if self._debounce_timer:
            self._debounce_timer.cancel()
        self._debounce_timer = threading.Timer(0.14, self._handle_clipboard_update)
        self._debounce_timer.daemon = True
        self._debounce_timer.start()

    def _run_loop(self):
        user32 = ctypes.windll.user32

        def wnd_proc(hwnd, msg, wparam, lparam):
            if msg == WM_CLIPBOARDUPDATE:
                self._schedule_read()
                return 0
            if msg == win32con.WM_DESTROY:
                try:
                    user32.RemoveClipboardFormatListener(hwnd)
                except Exception:
                    pass
                win32gui.PostQuitMessage(0)
                return 0
            return win32gui.DefWindowProc(hwnd, msg, wparam, lparam)

        wc = win32gui.WNDCLASS()
        wc.lpszClassName = f"DropMateClipListener_{os.getpid()}"
        wc.lpfnWndProc = wnd_proc
        try:
            class_atom = win32gui.RegisterClass(wc)
        except Exception:
            class_atom = wc.lpszClassName

        hwnd = win32gui.CreateWindow(
            class_atom,
            "DropMateClipboardListener",
            0,
            0,
            0,
            0,
            0,
            win32con.HWND_MESSAGE,
            0,
            0,
            None,
        )
        self._hwnd = hwnd
        user32.AddClipboardFormatListener(hwnd)

        # Capture initial clipboard hash without triggering push
        initial = self.controller.read_snapshot()
        if initial:
            self._last_hash = initial.get("hash")

        win32gui.PumpMessages()
