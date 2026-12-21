# CtrlMate 隐私政策 / Privacy Policy

**生效日期 / Effective Date:** 2026-12-21  
**应用名称 / Application:** CtrlMate  
**开发者 / Developer:** o_mesut (`https://github.com/harri8807/CtrlMate`)

---

## 中文说明

CtrlMate 是一款面向 Windows 与 iPhone 用户的**纯本地局域网**剪贴板、图片与文件传输工具。我们高度重视您的隐私：

1. **零数据收集与零云端上传**  
   CtrlMate 不收集、不存储、不出售也不向任何第三方服务器上传您的个人信息、剪贴板内容、图片、文件、识别文字或设备标识符。
2. **仅限本地局域网通信**  
   手机与 Windows 电脑之间的文本、图片和文件传输仅在您自己的局域网（Wi-Fi / 热点）内点对点直连完成，并受随机生成的本地安全 Token 保护。
3. **完全离线图片处理与 OCR**  
   HEIC/HEIF 图片解码、EXIF 方向修正及文字识别（OCR）均在您的 Windows 本地设备上离线完成（调用本地 Rust 解码器及 Windows 原生 WinRT OCR 引擎），不会将图片发送到任何云端接口。
4. **本地缓存与可控清理**  
   接收到的图片与文件仅保存在您本机 `%LOCALAPPDATA%\CtrlMate` 缓存目录中，供粘贴、拖拽与历史查看使用；您可随时在应用内点击「清空」或直接删除缓存目录彻底清除。
5. **无广告与无追踪分析**  
   本应用不包含任何广告 SDK、行为埋点或遥测统计。
6. **联系我们**  
   如对本隐私政策有任何疑问，请通过 GitHub Issues 联系开发者：  
   https://github.com/harri8807/CtrlMate/issues

---

## English Version

CtrlMate is a **local-network-only** clipboard, photo, and file transfer companion between iPhone and Windows. Your privacy is fundamental to its design:

1. **No Data Collection & No Cloud Uploads**  
   CtrlMate does not collect, store, sell, or transmit your personal information, clipboard contents, photos, files, OCR text, or device identifiers to any external or third-party servers.
2. **Local Network (LAN) Only**  
   All transfers between your phone and Windows PC occur directly over your private local network (Wi-Fi / hotspot) and are authenticated with a locally generated random security token.
3. **100% Offline Image Processing & OCR**  
   HEIC/HEIF conversion, EXIF orientation correction, and Optical Character Recognition (OCR) run strictly offline on your Windows PC using an embedded Rust decoder and Windows native WinRT OCR APIs.
4. **Local Storage Under Your Control**  
   Transferred photos and files are cached locally under `%LOCALAPPDATA%\CtrlMate` so you can paste, drag-and-drop, or browse recent history. You may clear history or delete cached files at any time.
5. **No Ads or Telemetry**  
   CtrlMate contains no advertising SDKs, analytics trackers, or telemetry.
6. **Contact**  
   If you have questions about this Privacy Policy, please contact the developer via GitHub Issues:  
   https://github.com/harri8807/CtrlMate/issues
