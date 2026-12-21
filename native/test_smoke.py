import asyncio
import io
import sys
import tempfile
from pathlib import Path

import aiohttp
from PIL import Image, ImageDraw, ImageFont

import bridge
import image_pipeline
import net_helper
import win_ocr


async def run_tests():
    print("[1/5] Testing LAN adapter discovery & offline SVG QR code...")
    cands = net_helper.list_lan_candidates()
    best_ip = net_helper.get_best_lan_ip()
    qr = net_helper.make_qr_svg(f"http://{best_ip}:38421/m?token=test123")
    assert best_ip, "Expected a LAN IP"
    assert "<svg" in qr and "</svg>" in qr, "Expected valid SVG QR"
    print(f"      OK: best_ip={best_ip}, candidates={len(cands)}, qr_len={len(qr)}")

    print("[2/5] Testing image pipeline (EXIF + PNG + Thumbnail + HEIF flag)...")
    with tempfile.TemporaryDirectory() as tmp:
        tmp_dir = Path(tmp)
        im = Image.new("RGB", (600, 220), (255, 255, 255))
        dr = ImageDraw.Draw(im)
        try:
            font = ImageFont.truetype("C:/Windows/Fonts/arial.ttf", 52)
        except Exception:
            font = ImageFont.load_default()
        dr.text((40, 75), "CtrlMate 2026", fill=(10, 10, 10), font=font)
        jbuf = io.BytesIO()
        im.save(jbuf, format="JPEG", quality=92)

        info = image_pipeline.process_image_bytes(jbuf.getvalue(), "IMG_TEST.JPG", cache_dir=tmp_dir)
        assert Path(info["filePath"]).exists()
        assert info["originalFormat"] == "JPEG"
        assert info["convertedToPng"] is True
        assert info["thumbDataUrl"].startswith("data:image/jpeg;base64,")
        print(f"      OK: {info['originalFormat']} -> PNG ({info['width']}x{info['height']}), HEIF={info['heifSupported']}")

        print("[3/5] Testing Windows native offline WinRT OCR...")
        ocr_res = await win_ocr.ocr_image_file(info["filePath"])
        assert ocr_res.get("ok"), f"OCR failed: {ocr_res}"
        print(f"      OK: lang={ocr_res.get('language')}, text={ocr_res.get('text')!r}")

    print("[4/5] Testing live LAN HTTP server (auth, /m, /api/push/text, /api/sync, /api/push/image)...")
    svc = bridge.BridgeService()
    # Isolate test state in temp dir so we don't pollute user data or real clipboard
    with tempfile.TemporaryDirectory() as tmp:
        svc.cache_dir = Path(tmp) / "cache"
        svc.cache_dir.mkdir(parents=True, exist_ok=True)
        svc.history_path = Path(tmp) / "history.json"
        svc.config_path = Path(tmp) / "config.json"
        svc.history = []
        svc.config["autoCopyIncoming"] = False  # don't overwrite user's real clipboard during automated test
        svc.config["token"] = "test_secret_token_abc"
        svc.loop = asyncio.get_running_loop()

        test_port = 38499
        start_res = await svc.lan.start(test_port)
        assert start_res["ok"], f"LAN server failed to start: {start_res}"
        base = f"http://127.0.0.1:{test_port}"

        async with aiohttp.ClientSession() as sess:
            # Ping
            async with sess.get(f"{base}/api/ping") as r:
                assert r.status == 200
                d = await r.json()
                assert d["app"] == "CtrlMate"

            # Unauthorized check
            async with sess.get(f"{base}/api/pull?token=wrong") as r:
                assert r.status == 401

            # Mobile web page
            async with sess.get(f"{base}/m?token=test_secret_token_abc") as r:
                assert r.status == 200
                html = await r.text()
                assert "CtrlMate" in html

            # Push text with 2FA code & URL
            async with sess.post(
                f"{base}/api/push/text?token=test_secret_token_abc",
                json={"text": "验证码 520131，链接 https://example.com/drop"},
            ) as r:
                assert r.status == 200
                d = await r.json()
                assert d["ok"] is True
                assert d["item"]["otpCode"] == "520131"
                assert d["item"]["firstUrl"] == "https://example.com/drop"

            # Smart sync: same phone text -> pulls PC text back
            async with sess.post(
                f"{base}/api/sync?raw=1&token=test_secret_token_abc",
                data="验证码 520131，链接 https://example.com/drop".encode("utf-8"),
            ) as r:
                assert r.status == 200
                pulled = await r.text()
                assert "520131" in pulled

            # Smart sync: brand new phone text -> pushes to PC
            async with sess.post(
                f"{base}/api/sync?token=test_secret_token_abc",
                json={"text": "New text from iPhone Action Button"},
            ) as r:
                assert r.status == 200
                d = await r.json()
                assert d["action"] == "pushed"

            # Multipart image upload
            im2 = Image.new("RGB", (320, 200), (10, 132, 255))
            pbuf = io.BytesIO()
            im2.save(pbuf, format="PNG")
            form = aiohttp.FormData()
            form.add_field("file", pbuf.getvalue(), filename="IMG_9999.PNG", content_type="image/png")
            async with sess.post(f"{base}/api/push/image?token=test_secret_token_abc", data=form) as r:
                assert r.status == 200
                d = await r.json()
                assert d["ok"] is True
                assert d["item"]["width"] == 320
                assert d["item"]["height"] == 200

            # PC -> iPhone image flow: stage PC image, then verify /api/pull, /api/file/{id}, and /api/sync?raw=1 returns PNG!
            staged_path = Path(tmp) / "pc_send_demo.png"
            staged_path.write_bytes(pbuf.getvalue())
            info_pc = image_pipeline.process_image_bytes(staged_path.read_bytes(), staged_path.name, cache_dir=svc.cache_dir)
            svc.latest_pc_item = {"id": info_pc["id"], "kind": "image", "hash": info_pc["sha256"], "ts": 123456.0, **info_pc}
            svc.last_synced_hash = ""

            async with sess.get(f"{base}/api/pull?token=test_secret_token_abc") as r:
                assert r.status == 200
                d = await r.json()
                assert d["item"]["kind"] == "image"
                img_id = d["item"]["id"]

            async with sess.get(f"{base}/api/file/{img_id}?token=test_secret_token_abc") as r:
                assert r.status == 200
                raw_img = await r.read()
                assert raw_img.startswith(b"\x89PNG")

            async with sess.post(f"{base}/api/sync?raw=1&token=test_secret_token_abc", data=b"some old phone text") as r:
                assert r.status == 200
                assert "image/png" in (r.headers.get("Content-Type") or "")
                synced_png = await r.read()
                assert synced_png.startswith(b"\x89PNG")

            # Generic file upload (iPhone -> PC PDF via /api/push/file)
            svc.files_dir = Path(tmp) / "files"
            svc.files_dir.mkdir(parents=True, exist_ok=True)
            pdf_bytes = b"%PDF-1.4 CtrlMate test document content"
            form_pdf = aiohttp.FormData()
            form_pdf.add_field("file", pdf_bytes, filename="项目方案.pdf", content_type="application/pdf")
            async with sess.post(f"{base}/api/push/file?token=test_secret_token_abc", data=form_pdf) as r:
                assert r.status == 200
                d = await r.json()
                assert d["ok"] is True
                assert d["item"]["kind"] == "file"
                assert d["item"]["ext"] == "PDF"
                assert d["item"]["filename"] == "项目方案.pdf"
                pdf_id = d["item"]["id"]

            # Download back via /api/file/{id}?download=1 (PC -> iPhone file download)
            async with sess.get(f"{base}/api/file/{pdf_id}?download=1&token=test_secret_token_abc") as r:
                assert r.status == 200
                assert "attachment" in (r.headers.get("Content-Disposition") or "")
                got_pdf = await r.read()
                assert got_pdf == pdf_bytes

            # PC -> iPhone file via /api/sync?raw=1
            svc.last_synced_hash = ""
            async with sess.post(f"{base}/api/sync?raw=1&token=test_secret_token_abc", data=b"old") as r:
                assert r.status == 200
                assert "attachment" in (r.headers.get("Content-Disposition") or "")
                assert (await r.read()) == pdf_bytes

        await svc.lan.stop()
    print("      OK: all LAN HTTP endpoints verified!")

    print("[5/5] Testing smart metadata extractor...")
    meta = bridge.extract_smart_meta("Your code is 778899 for https://ctrlmate.app")
    assert meta["otpCode"] == "778899"
    assert meta["firstUrl"] == "https://ctrlmate.app"
    print("      OK: smart metadata extraction verified!")
    print("\nALL CTRLMATE SMOKE TESTS PASSED!")


if __name__ == "__main__":
    asyncio.run(run_tests())
