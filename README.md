# CtrlMate

**Ctrl+V, from your iPhone. Seamless clipboard & photo transfer between iPhone and Windows — no iOS app required.**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Platform](https://img.shields.io/badge/Platform-Windows%2010%2F11-0078D6.svg)](#download)
[![iPhone](https://img.shields.io/badge/iPhone-No%20app%20needed-black.svg)](#how-it-works)
[![Microsoft Store](https://img.shields.io/badge/Microsoft%20Store-CtrlMate-0078D6?style=flat&logo=microsoft&logoColor=white)](https://apps.microsoft.com/detail/9N0Z56B581CJ)
[![Buy Me a Coffee](https://img.shields.io/badge/Buy%20Me%20a%20Coffee-ffdd00?style=flat&logo=buy-me-a-coffee&logoColor=black)](https://buymeacoffee.com/omesut)

[简体中文](./README.zh-CN.md) · [Download](#download) · [iOS Shortcuts guide](./docs/IOS_SHORTCUTS_GUIDE.md)

![CtrlMate Demo — iPhone screenshot to Windows Ctrl+V and offline OCR](./docs/demo-en.gif)

CtrlMate is a lightweight **Tauri 2 + Rust** Apple-style frosted-glass desktop companion (**~3.1 MB installer / ~8.3 MB single-file portable**, zero Chromium or Python bundled) for people who carry an **iPhone and a Windows PC**. Your phone needs **no app install** — a native iOS Shortcut plus a built-in mobile web page over local Wi-Fi is all it takes. Send a screenshot or photo from your iPhone and it lands directly in the Windows clipboard, ready to paste with `Ctrl+V` into WeChat, Feishu, PowerPoint, Figma, or your browser.

It is the sister app of [PodMate](https://github.com/harri8807/airpods-win-client), the AirPods companion for Windows.

## Highlights

- **Ultra-lightweight Tauri 2 + Rust native app** — Uses Windows WebView2 and a single Rust binary (**~3.1 MB NSIS installer / ~8.3 MB portable**, ~24 MB idle RAM) with instant cold start.
- **Paste-ready photo transfer with pure-Rust HEIC conversion** — Share one or many photos/screenshots from iPhone; CtrlMate fixes EXIF rotation, converts `HEIC` to `PNG` with zero external DLLs, and writes the result to the Windows clipboard (single image as `CF_DIB` + `PNG`, multiple images as `CF_HDROP`). Just press `Ctrl+V`.
- **One-button two-way clipboard sync** — Windows watches your local `Ctrl+C` (text and screenshots) with zero polling via `AddClipboardFormatListener`. On iPhone, a single Shortcut button (Control Center or Action Button) smartly pushes your phone clipboard to the PC or pulls the PC clipboard to your phone.
- **Frosted-glass popup with native drag-out** — Incoming photos appear in a smooth preview card at the bottom-right of your screen. Hover to pause the countdown, or drag the thumbnail straight into any app.
- **Offline OCR, built into Windows** — Extract Chinese/English text from whiteboard, invoice, or shipping-label photos using the system's WinRT `Windows.Media.Ocr` engine. No cloud, no API key, no cost.
- **Verification-code & link chips** — Codes and URLs in received text are detected and highlighted for one-click copy or open.
- **File transfer both ways over LAN** — Send arbitrary files between iPhone and PC over local Wi-Fi (single file up to 150 MB), with drag-out and `Ctrl+V` file paste support, including Chinese filenames.
- **Zero-install pairing** — Scan a QR code to open the mobile web page as an instant fallback (supports iOS Add to Home Screen with native icon), or set up the Shortcuts once for the full one-tap experience.
- **Bilingual EN / ZH interface** — Automatically follows your Windows & iPhone system language by default, with a one-click `EN / 中` toggle synced across desktop, popup, pairing wizard, system tray, and mobile web.

## How it works

```mermaid
flowchart LR
    A[iPhone<br/>Share sheet / Shortcut / QR web page] -->|Local Wi-Fi LAN| C[CtrlMate on Windows<br/>Tauri 2 + Rust]
    C --> D[Windows clipboard<br/>Ctrl+V anywhere]
    C --> E[Frosted popup<br/>drag-out / OCR / history]
```

1. **Pair once** — Click "Pair iPhone" in CtrlMate and scan the QR code, or follow the [Shortcuts guide](./docs/IOS_SHORTCUTS_GUIDE.md) to add the two Shortcuts (clipboard sync + send photo). The first run asks iOS for local-network and paste permission; choose "Always Allow" for a silent experience afterwards.
2. **Send** — Screenshot on iPhone → Share → "Send to PC". Or tap the clipboard button in Control Center.
3. **Paste** — Press `Ctrl+V` on Windows. That's it.

## Download

- **Microsoft Store (Official Signed MSIX)**: Get **[CtrlMate on Microsoft Store](https://apps.microsoft.com/detail/9N0Z56B581CJ)** ($0.99) — officially signed MSIX package with Store-managed updates and native Windows StartupTask, and a great way to support ongoing development.
- **GitHub Releases (Free & Open Source)**: Grab the latest `CtrlMate-Setup-x.y.z.exe` (installer) or `CtrlMate-Portable-x.y.z.exe` (no install) from the [Releases page](https://github.com/harri8807/CtrlMate/releases).

Requirements: Windows 10/11 (x64) and an iPhone on the same local Wi-Fi network.

> CtrlMate checks GitHub Releases for updates and can fall back to a mirror if the direct connection is slow.

## Privacy & security

- **100% local network — your data never leaves your Wi-Fi.** Traffic goes directly between your iPhone and PC over LAN, authenticated with a per-install random token.
- **Clipboard content & OCR stay local.** History and WinRT OCR run completely offline on your PC.

## Build from source

Prerequisites: [Rust](https://rustup.rs/) (1.90+), Node.js 20+, and Visual Studio Build Tools (Windows MSVC).

```powershell
# 1. Install Tauri CLI
npm install

# 2. Run CtrlMate in dev mode
npm run dev

# 3. Build Windows installer (.exe)
npm run build:win
```

## Support

CtrlMate is free and open-source. If it saves you time every day, consider starring the repository or buying me a coffee ☕:

<a href="https://buymeacoffee.com/omesut" target="_blank">
  <img src="https://cdn.buymeacoffee.com/buttons/v2/default-yellow.png" alt="Buy Me A Coffee" height="44" />
</a>

## License

[MIT](./LICENSE) © o_mesut

---

*CtrlMate is not affiliated with Apple Inc. iPhone and AirPods are trademarks of Apple Inc.*
