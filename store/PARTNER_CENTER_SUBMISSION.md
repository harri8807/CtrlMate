# CtrlMate Microsoft Store（MSIX）上架提审操作包

本目录已准备好 CtrlMate 上架 Microsoft Store 所需的**代码适配、MSIX 打包清单、全套磁贴图标、商店展示图、隐私政策与后台填表文案**。

---

## 一、已就绪的本地交付物

| 类别 | 路径 | 说明 |
| --- | --- | --- |
| 隐私政策 URL | `PRIVACY.md` | 推送后填：`https://github.com/harri8807/CtrlMate/blob/main/PRIVACY.md` |
| MSIX 清单模板 | `store/msix/AppxManifest.xml` | 已声明 `StartupTask`、`privateNetworkClientServer`、`runFullTrust` |
| 全套 MSIX 磁贴图标 | `store/msix/Assets/` | 含 StoreLogo / 44 / 150 / 310x150 / LargeTile / SplashScreen 多倍图 |
| 一键打包脚本 | `scripts/build-msix.ps1` | 自动调用 Windows SDK `makeappx.exe` 打出 `.msix` |
| 商店 300×300 徽标 | `store/listing/StoreAppIcon-300x300.png` | 直接上传到 Partner Center 商店列表 |
| 商店中文截图（3 张，zh-CN） | `store/listing/screenshot-1-overview.png`<br>`store/listing/screenshot-2-heic-popup.png`<br>`store/listing/screenshot-3-offline-ocr.png` | 1366×768 中文真实 UI 截图 |
| 商店英文截图（3 张，en-US） | `store/listing/en/screenshot-1-overview.png`<br>`store/listing/en/screenshot-2-heic-popup.png`<br>`store/listing/en/screenshot-3-offline-ocr.png` | 1366×768 英文真实 `v0.3.0` UI 截图 |
| 英文演示动图 & 社交封面 | `docs/demo-en.gif`<br>`docs/social-preview.png` | 英文实机 UI 动图与 1280×640 GitHub / X 预览封面 |

**代码层商店合规适配已完成：**
- 自动识别 MSIX 运行环境（Win32 `GetCurrentPackageFullName` + `WindowsApps` 路径双检测）
- 商店版自动隐藏所有自更新按钮、更新横幅、后台静默检查更新，并禁用 UAC 防火墙提权按钮
- 商店版开机自启动自动切换为 Windows 原生 WinRT `StartupTask`（`CtrlMateStartup`）

---

## 二、正式商店提审一键打包命令

已将 Partner Center 正式产品标识（Store ID: `9N0Z56B581CJ`）写入默认参数：
- `Package/Identity/Name`：`omesut.CtrlMate`
- `Package/Identity/Publisher`：`CN=C72DA69F-7A32-466C-91B1-41402EC38FEF`
- `Package/Properties/PublisherDisplayName`：`o_mesut`

在仓库根目录直接执行即可打包正式提审包：

```powershell
.\scripts\build-msix.ps1 -RebuildApp
```

（若不需重新编译 Rust 二进制，直接 `.\scripts\build-msix.ps1` 即可。）

执行完成后，将 `dist-store\CtrlMate_0.3.0.0_x64.msix` 直接上传至 Partner Center 即可（**无需自行购买代码签名证书**，微软商店审核通过后自动签名分发）。

### 本地自测 / 跑 WACK 认证检查（可选）
```powershell
.\scripts\build-msix.ps1 -SelfSign
```
会生成自签名版 `.msix` 与测试证书 `dist-store\ctrlmate-dev.cer`（导入到「本地计算机 → 受信任人」后即可双击安装，并用 **Windows App Certification Kit** 预检）。

---

## 三、Partner Center 后台直接复制粘贴的文案

### 1. 应用基本信息
- **应用名称**：`CtrlMate`
- **类别**：`效率（Productivity）` 或 `实用工具（Utilities & tools）`
- **隐私政策 URL**：`https://github.com/harri8807/CtrlMate/blob/main/PRIVACY.md`
- **支持 URL**：`https://github.com/harri8807/CtrlMate/issues`
- **定价**：免费（Free）

### 2. 中文商店详情（zh-CN）
- **一句话简介（Short description）**：
  > 手机不用装 App，扫码即连 Windows 剪贴板与传图：拍图自动 HEIC 转 PNG 秒进 Ctrl+V，支持离线 OCR。
- **详细说明（Description）**：
  > CtrlMate 是一款专为 iPhone 与 Windows 打造的轻量局域网剪贴板与传图伴侣，手机端完全无需安装任何 App，打开系统 Safari 扫码即可使用。
  >
  > 【核心功能】
  > • 零 App 手机传图与任意文件：支持 iPhone 原图（HEIC/HEIF 自动无损转 PNG 并修正拍摄旋转方向）、PDF、Word、ZIP、视频等任意文件直达 Windows。
  > • 自动写入 Ctrl+V 剪贴板：手机发送文字、验证码或图片后，电脑端自动写入系统剪贴板，直接 Ctrl+V 即可粘贴到微信、Word、PPT、Figma 等任意软件。
  > • 右下角苹果风磨砂浮窗：收到内容即时预览，支持按住缩略图直接拖入其他软件或桌面。
  > • Windows 原生离线 OCR：调用系统内置 WinRT 引擎一键离线提取图片中的中英文字并自动复制，数据全程不出本地局域网。
  > • 双向剪贴板同步：电脑按 Ctrl+C 复制的文字或截图，手机端网页或 iOS 快捷指令一键即可拉取。
  > • 极致轻量与隐私安全：采用纯 Rust + Tauri 2 构建，内存占用约 24 MB，无广告、无账号、零云端上传。
- **产品特色（Features，逐条粘贴）**：
  1. iPhone 零 App 扫码直连，支持添加到手机主屏幕
  2. HEIC 照片自动无损转 PNG + 修正 EXIF 方向，秒进 Ctrl+V
  3. 双向剪贴板与任意文件局域网高速传输，零云端上传
  4. 右下角磨砂浮窗支持一键拖拽文件与 Windows 原生离线 OCR
  5. 纯 Rust 轻量内核，支持全局快捷键 Ctrl+Alt+D 与托盘静默常驻
- **搜索关键词（Keywords）**：
  `剪贴板同步`, `iPhone传图`, `局域网传输`, `HEIC转PNG`, `离线OCR`, `CtrlMate`, `跨设备粘贴`

### 3. 英文商店详情（en-US）
- **Short description**：
  > Zero-app iPhone to Windows LAN clipboard & photo transfer: auto HEIC-to-PNG straight into Ctrl+V, with offline WinRT OCR.
- **Description**：
  > CtrlMate is a lightweight local-network clipboard, photo, and file transfer companion built for iPhone and Windows — with zero iOS app required. Simply scan a QR code in iPhone Safari to start transferring instantly.
  >
  > Key Highlights:
  > • Zero-App Photo & File Transfer: Send iPhone photos (HEIC/HEIF automatically decoded to lossless PNG with EXIF orientation fixed) and any files (PDF, ZIP, DOCX, video) directly to Windows.
  > • Instant Ctrl+V Ready: Incoming text, OTP codes, and images are automatically written to the Windows clipboard — press Ctrl+V anywhere.
  > • Floating Frosted Preview & Drag-Out: Preview incoming items in a sleek bottom-right card and drag files directly into Figma, PowerPoint, chat apps, or Explorer.
  > • Offline Windows WinRT OCR: Extract Chinese & English text from received photos completely offline with one click.
  > • Two-Way Clipboard Sync: Copy text or screenshots on Windows and pull them from iPhone Safari or Apple Shortcuts.
  > • Ultra-Lightweight & Private: Built with Rust and Tauri 2 (~24 MB RAM), 100% LAN-only with no accounts, ads, or cloud uploads.
- **Keywords**：
  `clipboard sync`, `iPhone transfer`, `HEIC to PNG`, `LAN file share`, `offline OCR`, `CtrlMate`, `universal clipboard`

---

## 四、年龄分级（IARC 问卷参考）
- 应用类型：**Utility / Productivity（工具/效率）**
- 所有涉及暴力、色情、赌博、恐怖、用户间公开社交/聊天室、位置分享、应用内购买的问题全部选 **否（No）**
- 审核结果自动生成 **全年龄（IARC 3+ / Everyone）**

---

## 五、审核备注（Notes for certification — 强烈建议原样填入）

```text
1. Purpose of Capabilities (runFullTrust & privateNetworkClientServer):
   - CtrlMate is a local-network (LAN) clipboard and photo transfer utility between Windows and a user's mobile phone (via mobile browser, no mobile app required).
   - "privateNetworkClientServer" is used solely to host a local HTTP server on the user's private LAN (default port 38421) protected by a random per-device token. No data is uploaded to any external cloud server.
   - "runFullTrust" is required for Win32 global clipboard monitoring, system tray icon, global hotkey (Ctrl+Alt+D), native drag-and-drop (DoDragDrop), and Windows WinRT offline OCR.

2. How to Test Without a Mobile Phone:
   - Launch CtrlMate. The main dashboard opens with the local LAN URL displayed (e.g., http://<local-ip>:38421).
   - Click "测试弹窗" (Test Popup) in the top card or "模拟收图" (Simulate Incoming Image) in the History tab to immediately verify the floating preview window, clipboard copy, and one-click offline OCR ("提取文字").
   - You may also click "配对 iPhone" to view the QR code and open the displayed LAN URL directly in any browser on the same PC or same Wi-Fi network to test real text/image/file transfers.
```

---

## 六、英文社区宣发模板（X / Reddit / Hacker News / Product Hunt）

### X (Twitter) 发布文案（配 `docs/demo-en.gif` 或 `docs/social-preview.png`）
```text
Built CtrlMate v0.3.0 — Ctrl+V on Windows, straight from your iPhone (zero iOS app required).

• 3.1 MB Tauri 2 + Rust installer (~24 MB RAM)
• Scan QR in Safari → send photos/files over private LAN
• Auto HEIC → lossless PNG + EXIF fix right into Ctrl+V
• Frosted floating popup with native drag-out & offline Windows WinRT OCR
• Bilingual EN/ZH UI (auto follows system language)

Free & MIT open source 👇
https://imhsh.com/ctrlmate/
https://github.com/harri8807/CtrlMate
```

### Reddit (`r/windows` / `r/iphone` / `r/opensource`)
- **Title**: `I built CtrlMate (3.1 MB Rust + Tauri 2): send iPhone photos & clipboard straight to Windows Ctrl+V with zero iOS app`
- **Body**:
  > If you use an iPhone alongside a Windows PC, sending a quick screenshot or whiteboard photo usually means emailing yourself or compressing it through a chat app.
  >
  > I built **CtrlMate** (free & MIT open-source) to make it feel native:
  > - **No iOS app install** — scan a QR code in iPhone Safari (or use Apple Shortcuts) over your local Wi-Fi.
  > - **Auto HEIC → PNG** — pure-Rust decoder fixes rotation and puts the photo directly in your Windows clipboard (`Ctrl+V` anywhere).
  > - **Offline WinRT OCR & Drag-Out** — frosted bottom-right popup lets you drag files straight into Figma/PPT/chat or extract text completely offline.
  > - **Tiny footprint** — 3.1 MB installer, ~24 MB RAM, 100% LAN-only with zero cloud uploads.
  >
  > Landing page & live demo: https://imhsh.com/ctrlmate/
  > Source & Releases: https://github.com/harri8807/CtrlMate
```
