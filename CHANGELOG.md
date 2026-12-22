# Changelog

## [v0.3.0] - 2026-12-22
- **中英文双语界面（默认自动跟随系统语言）**：通过 Windows 原生 `GetUserDefaultUILanguage()` 自动适配系统语言，支持主界面标题栏 `EN / 中` 胶囊按钮一键切换、偏好设置「跟随系统 / 简体中文 / English」下拉选择，并实时联动右下角浮窗、配对向导、系统托盘右键菜单与 iPhone 手机扫码网页端。
- **Microsoft Store（MSIX）原生合规适配**：新增 Win32 `GetCurrentPackageFullName` 商店环境双检测、商店版原生 WinRT `StartupTask` 自启动、自动隐藏商店版自更新与 UAC 防火墙提权按钮，并附带完整 `AppxManifest.xml`、26 张商店磁贴资产与 `scripts/build-msix.ps1` 一键打包脚本。
- **修复启动时序竞态**：提前注册 Tauri `Runtime` 状态并在初始化阶段健壮重试，彻底修复「关于」卡片版本号偶尔滞留旧占位符的问题。

## [v0.2.0] - 2026-12-21
- **全面重构为 Tauri 2 + Rust 原生架构**：彻底移除 Electron（Chromium）与 Python 运行时，安装包由 `112.5 MB` 骤降至 **`3.12 MB`**（缩小 97%）、单文件便携版 **`8.31 MB`**，内存占用降至 ~24 MB，冷启动秒开。
- **纯 Rust HEIC 零依赖解码**：采用 `heic-decoder` 实现无 C 库、无外置 DLL 的 iPhone HEIC 原图转 PNG 与旋转修正。
- **原生 Win32 + WinRT 全栈集成**：使用 `windows-rs` 实现零轮询剪贴板监听（`CF_DIB + PNG` / `CF_HDROP`）、原生离线中英 WinRT OCR、原生文件拖出（`DoDragDrop`）与 `axum` 局域网高速服务。
- **聚焦极简局域网体验**：移除配置繁琐的跨网中继（Cloudflare Workers）功能，控制中心与配对向导更简洁专注。

## [v0.1.0] - 2026-12-21
- 首个公开版本：iPhone × Windows 零 App 无感剪贴板、传图与任意文件互传伴侣。
- 局域网毫秒级直连（单文件最高 150 MB）+ Cloudflare Workers 5G / 公司网私有中继双通道。
- 自动将 iPhone HEIC 照片转码为通用 PNG 并修正竖拍 EXIF，写入 Windows 剪贴板 `CF_DIB + PNG` / `CF_HDROP` 实现直接 `Ctrl+V`。
- 苹果风深浅双主题磨砂控制中心与右下角浮窗卡片，支持鼠标直接拖出原图/文件、Windows 原生离线中英 OCR 与 2FA 验证码一键提取。
- 内置 GitHub Releases 在线检测与直连/镜像加速无缝更新。
