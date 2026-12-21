import re
from pathlib import Path
from typing import Any, Dict


def _clean_cjk_spaces(text: str) -> str:
    """Windows OCR inserts spaces between CJK characters; collapse CJK-to-CJK spaces while keeping English intact."""
    # Repeat twice to handle consecutive single CJK chars like "你 好 世 界"
    pattern = re.compile(r"([\u4e00-\u9fff\u3000-\u303f\uff00-\uffef])\s+([\u4e00-\u9fff\u3000-\u303f\uff00-\uffef])")
    cleaned = pattern.sub(r"\1\2", text)
    cleaned = pattern.sub(r"\1\2", cleaned)
    return cleaned.strip()


async def ocr_image_file(file_path: str) -> Dict[str, Any]:
    """Run completely offline Windows 10/11 OCR via WinRT Windows.Media.Ocr."""
    p = Path(file_path)
    if not p.exists():
        return {"ok": False, "error": f"Image not found: {file_path}"}

    try:
        from winrt.windows.globalization import Language
        from winrt.windows.graphics.imaging import BitmapDecoder
        from winrt.windows.media.ocr import OcrEngine
        from winrt.windows.storage.streams import DataWriter, InMemoryRandomAccessStream
    except Exception as exc:
        return {"ok": False, "error": f"WinRT OCR runtime unavailable: {exc}"}

    try:
        raw = p.read_bytes()
        stream = InMemoryRandomAccessStream()
        writer = DataWriter(stream)
        writer.write_bytes(raw)
        await writer.store_async()
        await writer.flush_async()
        writer.detach_stream()
        stream.seek(0)

        decoder = await BitmapDecoder.create_async(stream)
        bitmap = await decoder.get_software_bitmap_async()

        engine = OcrEngine.try_create_from_user_profile_languages()
        lang_tag = "user-profile"
        if engine is None:
            avail = list(OcrEngine.available_recognizer_languages)
            if not avail:
                return {"ok": False, "error": "No Windows OCR language pack installed"}
            # Prefer zh-Hans or en if available
            picked = avail[0]
            for lang in avail:
                tag = lang.language_tag.lower()
                if tag.startswith("zh-hans") or tag.startswith("zh-cn"):
                    picked = lang
                    break
            engine = OcrEngine.try_create_from_language(Language(picked.language_tag))
            lang_tag = picked.language_tag
        elif engine.recognizer_language is not None:
            lang_tag = engine.recognizer_language.language_tag

        if engine is None:
            return {"ok": False, "error": "Failed to initialize Windows OCR engine"}

        result = await engine.recognize_async(bitmap)
        lines = [_clean_cjk_spaces(line.text) for line in result.lines if line.text.strip()]
        full_text = "\n".join(lines).strip()
        return {
            "ok": True,
            "text": full_text,
            "lineCount": len(lines),
            "language": lang_tag,
        }
    except Exception as exc:
        return {"ok": False, "error": str(exc)}
