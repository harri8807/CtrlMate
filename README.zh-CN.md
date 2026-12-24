# CtrlMate

**iPhone × Windows 零 App 轻量局域网剪贴板与传图伴侣**（PodMate 姊妹产品）

> **Author**: [o_mesut](https://x.com/o_mesut_) · **License**: MIT · **Version**: `v0.3.0` · [English](./README.md) · [Microsoft Store](https://apps.microsoft.com/detail/9N0Z56B581CJ) · [GitHub Releases](https://github.com/harri8807/CtrlMate/releases)

![CtrlMate 演示：iPhone 传图直达 Windows Ctrl+V 与离线 OCR](./docs/demo.gif)

专为 **iPhone + Windows 双持党** 打造的 **Tauri 2 + Rust** 苹果风磨砂玻璃桌面客户端（不打包 Chromium 和 Python，安装包仅 **~3.1 MB** / 单文件便携版 **~8.3 MB**，秒开低内存）：手机端 **零 App 安装**，通过原生 iOS 快捷指令 + 局域网扫码移动网页，即可实现毫秒级传图、传文件与双向剪贴板同步。

## 核心亮点

- **极致轻量化（Tauri 2 + Rust）**：复用系统 WebView2 与单一 Rust 原生内核，安装包仅 **~3.1 MB**、单文件便携版 **~8.3 MB**，常驻内存 ~24 MB，冷启动 < 0.3 秒。
- **传图即 `Ctrl+V` + 纯 Rust HEIC 无损转码**：iPhone 截屏或相册多选分享到 Windows，零外部 DLL 自动修正竖拍 EXIF 旋转并将 `HEIC` 转为通用 `PNG`，写入 Windows 系统剪贴板（`CF_DIB` + `PNG` 单图 / `CF_HDROP` 多图），微信、飞书、PPT、Figma、Chrome 直接按 `Ctrl+V` 即可粘贴。
- **苹果风磨砂浮窗 + 鼠标直接拖出**：收到手机图片或文件时，Windows 右下角平滑弹出磨砂预览卡片（悬停自动暂停倒计时），支持直接**按住缩略图拖入任意软件**。
- **Windows 原生离线中英 OCR**：零成本调用系统内置 WinRT `Windows.Media.Ocr`，手机拍白板/发票/快递单传到电脑，点一下「提取文字」直接复制全部识别内容。
- **单键智能双向剪贴板**：Windows 端通过 Win32 `AddClipboardFormatListener` 零轮询监听本机 `Ctrl+C`（文字 + 截图）；iPhone 端只需一个按钮（控制中心 / Action Button），自动判断是推送手机新剪贴板到电脑，还是拉取电脑新剪贴板到 iPhone。
- **验证码 & 链接智能芯片**：收到短信验证码或网页链接时，浮窗与历史卡片自动提取高亮，一键单独复制验证码或打开网页。
- **100% 本地局域网直连**：数据完全不经过任何第三方服务器，单文件最高支持 150 MB 双向互传，内置扫码网页并支持 iPhone 添加到主屏幕。

## 下载与安装

- **Microsoft Store（官方签名 MSIX）**：前往 **[Microsoft Store 获取 CtrlMate](https://apps.microsoft.com/detail/9N0Z56B581CJ)**（$0.99），采用官方签名 MSIX 封装，支持原生 StartupTask 自启与商店静默更新，也欢迎借此支持作者持续维护。
- **GitHub Releases（免费开源）**：前往 [Releases 页面](https://github.com/harri8807/CtrlMate/releases) 下载 `CtrlMate-Setup-x.y.z.exe`（标准安装版）或 `CtrlMate-Portable-x.y.z.exe`（单文件便携版）。

## 快速开始（从源码构建）

需要安装 [Rust](https://rustup.rs/)（1.90+）、Node.js 20+ 与 Visual Studio Build Tools（MSVC）：

```powershell
# 1. 安装 Tauri CLI
npm install

# 2. 启动开发运行
npm run dev

# 3. 构建 Windows 安装包
npm run build:win
```

## 文档

- [iPhone 零 App 快捷指令配置指南](./docs/IOS_SHORTCUTS_GUIDE.md)

## 支持作者

如果 **CtrlMate** 帮到了你，欢迎点个 ⭐ Star，也可以通过 Buy Me a Coffee 请作者喝杯咖啡 ☕：

<a href="https://buymeacoffee.com/omesut" target="_blank">
  <img src="https://cdn.buymeacoffee.com/buttons/v2/default-yellow.png" alt="Buy Me A Coffee" height="44" />
</a>
