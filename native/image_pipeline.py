import base64
import hashlib
import io
import mimetypes
import os
import re
import time
import uuid
from pathlib import Path
from typing import Any, Dict, Optional

from PIL import Image, ImageOps

IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".bmp", ".heic", ".heif", ".gif", ".tif", ".tiff"}

try:
    import pillow_heif

    pillow_heif.register_heif_opener()
    HEIF_SUPPORTED = True
except Exception:
    HEIF_SUPPORTED = False


def get_app_data_dir() -> Path:
    base = Path(os.environ.get("LOCALAPPDATA") or Path.home() / "AppData" / "Local")
    root = base / "CtrlMate"
    root.mkdir(parents=True, exist_ok=True)
    return root


def get_cache_dir() -> Path:
    d = get_app_data_dir() / "cache"
    d.mkdir(parents=True, exist_ok=True)
    return d


def get_files_dir() -> Path:
    d = get_app_data_dir() / "files"
    d.mkdir(parents=True, exist_ok=True)
    return d


def is_image_file(filename: str = "", content_type: str = "") -> bool:
    ext = Path(filename or "").suffix.lower()
    if ext in IMAGE_EXTENSIONS:
        return True
    if (content_type or "").lower().startswith("image/"):
        return True
    return False


def _safe_stem(name: str) -> str:
    stem = Path(name or "photo").stem
    stem = re.sub(r"[^a-zA-Z0-9_\-\u4e00-\u9fff]+", "_", stem).strip("_")
    return (stem or "photo")[:36]


def process_image_bytes(
    raw_bytes: bytes,
    filename: str = "photo.heic",
    cache_dir: Optional[Path] = None,
    thumb_max_px: int = 380,
) -> Dict[str, Any]:
    """
    Decode incoming iPhone/PC image (HEIC/HEIF/JPEG/PNG/WEBP/BMP),
    apply EXIF orientation, save lossless PNG to cache, and build a lightweight preview thumbnail.
    """
    target_dir = cache_dir or get_cache_dir()
    target_dir.mkdir(parents=True, exist_ok=True)

    img = Image.open(io.BytesIO(raw_bytes))
    orig_format = (img.format or Path(filename).suffix.lstrip(".") or "IMG").upper()
    if orig_format == "HEIF":
        orig_format = "HEIC"

    # Fix iPhone portrait EXIF orientation so pasted images are never rotated sideways
    img = ImageOps.exif_transpose(img)

    if img.mode not in ("RGB", "RGBA"):
        img = img.convert("RGBA" if "A" in img.getbands() else "RGB")

    width, height = img.size
    item_id = uuid.uuid4().hex[:12]
    ts = int(time.time())
    stem = _safe_stem(filename)
    out_name = f"{stem}_{ts}_{item_id[:6]}.png"
    out_path = target_dir / out_name

    png_buf = io.BytesIO()
    img.save(png_buf, format="PNG", optimize=False)
    png_bytes = png_buf.getvalue()
    out_path.write_bytes(png_bytes)

    # Thumbnail for dashboard & frosted toast popup
    thumb = img.copy()
    thumb.thumbnail((thumb_max_px, thumb_max_px), Image.Resampling.LANCZOS)
    if thumb.mode == "RGBA":
        bg = Image.new("RGB", thumb.size, (28, 28, 32))
        bg.paste(thumb, mask=thumb.split()[3])
        thumb = bg
    elif thumb.mode != "RGB":
        thumb = thumb.convert("RGB")
    tbuf = io.BytesIO()
    thumb.save(tbuf, format="JPEG", quality=82, optimize=True)
    thumb_b64 = base64.b64encode(tbuf.getvalue()).decode("ascii")

    digest = hashlib.sha256(png_bytes).hexdigest()
    return {
        "id": item_id,
        "filePath": str(out_path),
        "filename": out_name,
        "originalName": filename or out_name,
        "originalFormat": orig_format,
        "convertedToPng": orig_format not in ("PNG",),
        "width": width,
        "height": height,
        "sizeBytes": len(png_bytes),
        "thumbDataUrl": f"data:image/jpeg;base64,{thumb_b64}",
        "sha256": digest,
        "heifSupported": HEIF_SUPPORTED,
    }


def process_generic_file_bytes(
    raw_bytes: bytes,
    filename: str = "file.bin",
    files_dir: Optional[Path] = None,
) -> Dict[str, Any]:
    """Save any non-image file (PDF, DOCX, ZIP, MP4, etc.) cleanly while preserving its name & extension."""
    target_dir = files_dir or get_files_dir()
    target_dir.mkdir(parents=True, exist_ok=True)

    orig_name = Path(filename or "file.bin").name
    ext = Path(orig_name).suffix[:16]
    # Keep safe extension characters only
    ext = re.sub(r"[^a-zA-Z0-9.]", "", ext)
    stem = _safe_stem(orig_name)
    item_id = uuid.uuid4().hex[:12]

    # Prefer original clean filename; append short suffix only on collision
    out_name = f"{stem}{ext}" if ext else stem
    out_path = target_dir / out_name
    if out_path.exists():
        out_name = f"{stem}_{item_id[:6]}{ext}"
        out_path = target_dir / out_name

    out_path.write_bytes(raw_bytes)
    mime_type = mimetypes.guess_type(orig_name)[0] or "application/octet-stream"
    ext_label = ext.lstrip(".").upper() or "FILE"
    digest = hashlib.sha256(raw_bytes).hexdigest()

    return {
        "id": item_id,
        "filePath": str(out_path),
        "filename": out_name,
        "originalName": orig_name,
        "ext": ext_label,
        "mimeType": mime_type,
        "sizeBytes": len(raw_bytes),
        "sha256": digest,
    }


def make_dib_bytes(image_path: str) -> bytes:
    """Convert an image file to CF_DIB bytes (BMP without the 14-byte BITMAPFILEHEADER)."""
    img = Image.open(image_path)
    img = ImageOps.exif_transpose(img)
    if img.mode == "RGBA":
        bg = Image.new("RGB", img.size, (255, 255, 255))
        bg.paste(img, mask=img.split()[3])
        img = bg
    elif img.mode != "RGB":
        img = img.convert("RGB")
    buf = io.BytesIO()
    img.save(buf, format="BMP")
    return buf.getvalue()[14:]


def prune_cache(cache_dir: Optional[Path] = None, max_age_days: int = 7, max_files: int = 200) -> int:
    target_dir = cache_dir or get_cache_dir()
    if not target_dir.exists():
        return 0
    now = time.time()
    cutoff = now - max_age_days * 86400
    files = sorted(
        (p for p in target_dir.iterdir() if p.is_file()),
        key=lambda p: p.stat().st_mtime,
        reverse=True,
    )
    removed = 0
    for idx, p in enumerate(files):
        try:
            if idx >= max_files or p.stat().st_mtime < cutoff:
                p.unlink(missing_ok=True)
                removed += 1
        except Exception:
            pass
    return removed
