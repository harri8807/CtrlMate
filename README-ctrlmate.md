# CtrlMate

**Ctrl+V, from your iPhone. Seamless clipboard & photo transfer between iPhone and Windows — no iOS app required.**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Platform](https://img.shields.io/badge/Platform-Windows%2010%2F11-0078D6.svg)](#download)
[![iPhone](https://img.shields.io/badge/iPhone-No%20app%20needed-black.svg)](#how-it-works)

[简体中文](./README.zh-CN.md) · [Download](#download) · [iOS Shortcuts guide](./docs/IOS_SHORTCUTS_GUIDE.md) · [Relay setup](./relay/README.md)

<!-- TODO: replace this comment with a demo GIF (iPhone screenshot -> Ctrl+V on Windows).
     Keep it under 10 MB so GitHub renders it inline. -->

CtrlMate is an Apple-style frosted-glass desktop companion for people who carry an **iPhone and a Windows PC**. Your phone needs **no app install** — a native iOS Shortcut plus a built-in mobile web page is all it takes. Send a screenshot or photo from your iPhone and it lands directly in the Windows clipboard, ready to paste with `Ctrl+V` into WeChat, Feishu, PowerPoint, Figma, or your browser.

It is the sister app of [PodMate](https://github.com/harri8807/airpods-win-client), the AirPods companion for Windows.

## Highlights

- **Paste-ready photo transfer with HEIC conversion** — Share one or many photos/screenshots from iPhone; CtrlMate fixes EXIF rotation, converts `HEIC` to `PNG`, and writes the result to the Windows clipboard (single image as `CF_DIB` + `PNG`, multiple images as `CF_HDROP`). Just press `Ctrl+V`.
- **One-button two-way clipboard sync** — Windows watches your local `Ctrl+C` (text and screenshots) with zero polling via `AddClipboardFormatListener`. On iPhone, a single Shortcut button (Control Center or Action Button) smartly pushes your phone clipboard to the PC or pulls the PC clipboard to your phone.
- **Frosted-glass popup with drag-out** — Incoming photos appear in a smooth preview card at the bottom-right of your screen. Hover to pause the countdown, or drag the thumbnail straight into any app.
- **Offline OCR, built into Windows** — Extract Chinese/English text from whiteboard, invoice, or shipping-label photos using the system's WinRT `Windows.Media.Ocr` engine. No cloud, no API key, no cost.
- **Verification-code & link chips** — Codes and URLs in received text are detected and highlighted for one-click copy or open.
- **File transfer both ways** — Send arbitrary files between iPhone and PC over LAN (single file up to 150 MB), with drag-out and `Ctrl+V` file paste support, including Chinese filenames.
- **Two connection modes** — Fast LAN direct connection at home, plus an optional **self-hosted** Cloudflare Workers relay for office Wi-Fi with AP isolation or 5G. Relay payloads expire automatically after 10 minutes and are deleted after the PC receives them.
- **Zero-install pairing** — Scan a QR code to open the mobile web page as an instant fallback, or set up the Shortcuts once for the full one-tap experience.

## How it works

```mermaid
flowchart LR
    A[iPhone<br/>Share sheet / Shortcut / QR web page] -->|LAN direct| C[CtrlMate on Windows<br/>Electron + native bridge]
    A -->|Optional relay| B[Your Cloudflare Worker<br/>10-min TTL, delete on receipt]
    B --> C
    C --> D[Windows clipboard<br/>Ctrl+V anywhere]
    C --> E[Frosted popup<br/>drag-out / OCR / history]
```

1. **Pair once** — Click "Pair iPhone" in CtrlMate and scan the QR code, or follow the [Shortcuts guide](./docs/IOS_SHORTCUTS_GUIDE.md) to add the two Shortcuts (clipboard sync + send photo). The first run asks iOS for local-network and paste permission; choose "Always Allow" for a silent experience afterwards.
2. **Send** — Screenshot on iPhone → Share → "Send to PC". Or tap the clipboard button in Control Center.
3. **Paste** — Press `Ctrl+V` on Windows. That's it.

## Download

Grab the latest `CtrlMate-Setup-x.y.z.exe` (installer) or `CtrlMate-Portable-x.y.z.exe` (no install) from the [Releases page](https://github.com/harri8807/CtrlMate/releases).

Requirements: Windows 10/11 (x64) and an iPhone. For LAN mode, both devices should be on the same network; for office/5G use, deploy the optional relay below.

> CtrlMate checks GitHub Releases for updates and can fall back to a mirror if the direct connection is slow.

## Optional: self-hosted relay for office Wi-Fi / 5G

If your office Wi-Fi isolates devices from each other, or your phone is on 5G while the PC is wired, deploy the included ~200-line Cloudflare Worker relay. It runs on the Workers + KV free tier (no credit card required), is protected by your own token, and every payload auto-expires after 10 minutes.

See the [relay deployment guide](./relay/README.md) — about three commands with `wrangler`.

## Privacy & security

- **LAN mode never leaves your network.** Traffic goes directly between your iPhone and PC, authenticated with a per-install token.
- **The relay is yours.** You deploy it to your own Cloudflare account; the developer never sees your data. Payloads are stored only until your PC picks them up (then deleted) or 10 minutes pass (then expired). Note that relay payloads are not end-to-end encrypted — if that matters for your use case, prefer LAN mode.
- **Clipboard content stays local.** History and OCR run entirely on your PC.

## FAQ

**Why is there no iOS app?**
Because there doesn't need to be one. iOS Shortcuts can read the clipboard and receive shared photos natively, and the QR web page covers everything else. No App Store account, no install, nothing running in the background on your phone.

**Do both devices need to be on the same Wi-Fi?**
For LAN mode, yes. If they can't reach each other (office AP isolation, 5G, different subnets), use the self-hosted relay instead. You can even make one Shortcut auto-switch between LAN at home and relay elsewhere based on the Wi-Fi name — see the [Shortcuts guide](./docs/IOS_SHORTCUTS_GUIDE.md).

**What happens to HEIC photos and Live Photos?**
HEIC is converted to PNG so every Windows app can paste it, with EXIF rotation corrected. The original file transfer mode keeps files byte-for-byte if you need the untouched original.

**Which languages does OCR support?**
Whatever OCR language packs are installed in your Windows. Chinese and English work out of the box on most systems.

**Is this a replacement for Phone Link / Intel Unison / LocalSend?**
CtrlMate focuses on one workflow those tools handle poorly for iPhone users: *screenshot or copy on iPhone → paste on Windows*, with HEIC conversion and zero phone-side install. If you mainly move large files between Android and PC, LocalSend is great too.

## Build from source

```powershell
# 1. Install frontend dependencies
npm install

# 2. Create the Python native-bridge environment
cd native
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt

# 3. Run CtrlMate
cd ..
npm start
```

Or double-click `start.bat` in the repo root, then click "Pair iPhone" to start.

## Roadmap

- [ ] One-tap Shortcut import with personal token embedded
- [ ] End-to-end encryption for relay payloads
- [ ] Microsoft Store release
- [ ] More OCR language guidance and batch extraction

## License

[MIT](./LICENSE) © o_mesut

---

*CtrlMate is not affiliated with Apple Inc. iPhone and AirPods are trademarks of Apple Inc.*
