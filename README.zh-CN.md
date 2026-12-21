# CtrlMate

**iPhone × Windows 零 App 无感剪贴板与传图伴侣**（PodMate 姊妹产品）

> **Author**: [o_mesut](https://x.com/o_mesut_) · **License**: MIT · **Version**: `v0.1.0` · [English](./README.md) · [下载最新版](https://github.com/harri8807/CtrlMate/releases)

![CtrlMate 演示：iPhone 传图直达 Windows Ctrl+V 与离线 OCR](./docs/demo.gif)

专为 **iPhone + Windows 双持党** 打造的苹果风磨砂玻璃桌面客户端：手机端 **零 App 安装**（通过原生 iOS 快捷指令 + 内置移动网页即可使用），支持 **在家局域网毫秒级直连** 与 **公司 Wi-Fi 隔离 / 5G 私有 Cloudflare Workers 中继** 双通道。

## 核心亮点

- **传图即 `Ctrl+V` + HEIC 无损自动转码**：iPhone 截屏或相册多选分享到 Windows，自动修正竖拍 EXIF 旋转并将 `HEIC` 转为通用 `PNG`，直接写入 Windows 系统剪贴板（`CF_DIB` + `PNG` 单图 / `CF_HDROP` 多图），微信、飞书、PPT、Figma、Chrome 直接按 `Ctrl+V` 即可粘贴。
- **苹果风磨砂浮窗 + 鼠标直接拖出**：收到手机图片时，Windows 右下角平滑弹出磨砂预览卡片（悬停自动暂停倒计时），支持直接**按住缩略图拖入任意软件**。
- **Windows 原生离线中英 OCR**：零成本调用系统内置 WinRT `Windows.Media.Ocr`，手机拍白板/发票/快递单传到电脑，点一下「提取文字」直接复制全部识别内容。
- **单键智能双向剪贴板**：Windows 端通过 Win32 `AddClipboardFormatListener` 零轮询监听本机 `Ctrl+C`（文字 + 截图）；iPhone 端只需一个按钮（控制中心 / Action Button），自动判断是推送手机新剪贴板到电脑，还是拉取电脑新剪贴板到 iPhone。
- **验证码 & 链接智能芯片**：收到短信验证码或网页链接时，浮窗与历史卡片自动提取高亮，一键单独复制验证码或打开网页。
- **零 App 扫码即用 + 双通道（局域网 & 5G/公司网中继）**：内置扫码移动网页随时兜底；内置开箱即用的 [Cloudflare Workers 免费中继](./relay/README.md)（10 分钟自动焚毁、阅后即焚），彻底穿透公司 Wi-Fi 隔离与 5G 场景。

## 快速开始

```powershell
# 1. 安装前端依赖
npm install

# 2. 创建 Python 原生桥接环境
cd native
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt

# 3. 启动 CtrlMate
cd ..
npm start
```

或直接双击根目录的 `start.bat` 启动，然后点击顶部「**配对 iPhone（扫码 / 快捷指令）**」即可 30 秒开始体验！

## 文档

- [iPhone 零 App 快捷指令配置指南](./docs/IOS_SHORTCUTS_GUIDE.md)
- [Cloudflare Workers 5G / 公司网中继部署指南](./relay/README.md)
