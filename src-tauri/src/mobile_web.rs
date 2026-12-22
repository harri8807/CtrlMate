use crate::net_helper::url_encode;

/// Embedded 180x180 full-bleed iOS Apple Touch Icon PNG (zero external file dependency).
pub const APPLE_TOUCH_ICON_PNG: &[u8] = include_bytes!("../../src/assets/apple-touch-icon.png");

pub fn render_mobile_html(device_name: &str, token: &str, lan_url: &str) -> String {
    let safe_device = if device_name.is_empty() {
        "Windows PC"
    } else {
        device_name
    }
    .replace('&', "&amp;")
    .replace('<', "&lt;")
    .replace('>', "&gt;");

    let safe_token = token.replace('"', "");
    let safe_token_url = url_encode(&safe_token);
    let safe_lan = lan_url.replace('"', "");

    format!(
        r##"<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<meta name="apple-mobile-web-app-capable" content="yes" />
<meta name="apple-mobile-web-app-title" content="CtrlMate" />
<meta name="apple-mobile-web-app-status-bar-style" content="default" />
<meta name="theme-color" content="#f2f2f7" media="(prefers-color-scheme: light)" />
<meta name="theme-color" content="#0f1014" media="(prefers-color-scheme: dark)" />
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
<link rel="icon" type="image/png" sizes="180x180" href="/apple-touch-icon.png" />
<link rel="manifest" href="/manifest.json?token={safe_token_url}" />
<title>CtrlMate · {safe_device}</title>
<style>
  :root {{
    --bg: #f2f2f7;
    --card: rgba(255,255,255,0.88);
    --border: rgba(0,0,0,0.08);
    --text: #1c1c1e;
    --sub: rgba(60,60,67,0.62);
    --blue: #007aff;
    --green: #28cd41;
    --orange: #ff9f0a;
  }}
  @media (prefers-color-scheme: dark) {{
    :root {{
      --bg: #0f1014;
      --card: rgba(255,255,255,0.08);
      --border: rgba(255,255,255,0.12);
      --text: #f5f5f7;
      --sub: rgba(235,235,245,0.62);
      --blue: #0a84ff;
      --green: #30d158;
    }}
  }}
  * {{ box-sizing: border-box; margin: 0; padding: 0; -webkit-tap-highlight-color: transparent; }}
  body {{
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", sans-serif;
    background: var(--bg);
    color: var(--text);
    padding: max(20px, env(safe-area-inset-top)) 16px max(28px, env(safe-area-inset-bottom));
    max-width: 520px;
    margin: 0 auto;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }}
  .header {{
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 4px 2px;
  }}
  .brand-row {{ display: flex; align-items: center; gap: 10px; }}
  .brand-logo {{
    width: 36px; height: 36px; border-radius: 9px; display: block; flex-shrink: 0;
    box-shadow: 0 3px 10px rgba(0, 92, 230, 0.24);
  }}
  .brand {{ font-size: 21px; font-weight: 700; letter-spacing: -0.02em; line-height: 1.15; }}
  .pill {{
    font-size: 12px; font-weight: 600; padding: 5px 11px; border-radius: 999px;
    background: rgba(48,209,88,0.18); color: var(--green); display: inline-flex; align-items: center; gap: 6px;
  }}
  .dot {{ width: 7px; height: 7px; border-radius: 50%; background: var(--green); }}
  .card {{
    background: var(--card);
    border: 1px solid var(--border);
    border-radius: 18px;
    padding: 15px;
    backdrop-filter: blur(20px);
    display: flex;
    flex-direction: column;
    gap: 10px;
  }}
  .card-title {{ font-size: 13px; font-weight: 600; color: var(--sub); }}
  textarea {{
    width: 100%; min-height: 92px; border-radius: 12px; border: 1px solid var(--border);
    background: rgba(128,128,136,0.12); color: var(--text); padding: 11px;
    font-size: 15px; font-family: inherit; resize: vertical; outline: none;
  }}
  textarea:focus {{ border-color: var(--blue); }}
  .btn-row {{ display: flex; gap: 8px; flex-wrap: wrap; }}
  .btn {{
    flex: 1; min-height: 44px; border: none; border-radius: 13px;
    font-size: 15px; font-weight: 600; cursor: pointer; font-family: inherit;
    display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  }}
  .btn-primary {{ background: var(--blue); color: #fff; }}
  .btn-secondary {{ background: rgba(128,128,136,0.18); color: var(--text); }}
  .btn:active {{ opacity: 0.78; transform: scale(0.98); }}
  .pc-box {{
    background: rgba(128,128,136,0.12); border-radius: 12px; padding: 12px;
    font-size: 14px; line-height: 1.5; word-break: break-word; max-height: 180px; overflow-y: auto;
  }}
  .pc-img {{ width: 100%; border-radius: 10px; margin-top: 6px; max-height: 240px; object-fit: contain; }}
  .drop-btn {{
    position: relative; overflow: hidden; border: 1.5px dashed var(--blue);
    background: rgba(10,132,255,0.12); color: var(--blue); min-height: 56px;
  }}
  .drop-btn input {{
    position: absolute; inset: 0; opacity: 0; width: 100%; height: 100%; cursor: pointer;
  }}
  .toast {{
    position: fixed; left: 50%; bottom: 26px; transform: translateX(-50%) translateY(20px);
    background: rgba(20,20,24,0.94); color: #fff; padding: 10px 16px; border-radius: 999px;
    font-size: 13.5px; font-weight: 600; opacity: 0; pointer-events: none; transition: all 0.2s ease;
    box-shadow: 0 10px 28px rgba(0,0,0,0.35); z-index: 99; white-space: nowrap;
  }}
  .toast.show {{ opacity: 1; transform: translateX(-50%) translateY(0); }}
  .meta {{ font-size: 12px; color: var(--sub); line-height: 1.45; }}
  .hdr-right {{ display: flex; align-items: center; gap: 6px; }}
  .lang-pill {{
    border: 1px solid var(--border); background: var(--card); color: var(--text);
    font-size: 12px; font-weight: 700; padding: 5px 10px; border-radius: 999px; cursor: pointer;
  }}
</style>
</head>
<body>
  <div class="header">
    <div class="brand-row">
      <img class="brand-logo" src="/apple-touch-icon.png" alt="CtrlMate" />
      <div>
        <div class="brand">CtrlMate</div>
        <div class="meta">{safe_device}</div>
      </div>
    </div>
    <div class="hdr-right">
      <button class="lang-pill" id="mLangBtn" type="button">EN</button>
      <span class="pill" id="connPill"><span class="dot"></span>已连接局域网</span>
    </div>
  </div>

  <div class="card">
    <div class="card-title" id="tUploadTitle">📸 传图 / 📎 传任意文件到电脑（自动进 Ctrl+V）</div>
    <div class="btn-row">
      <label class="btn drop-btn">
        <span id="tBtnPhoto">📸 传照片 / 拍照</span>
        <input type="file" id="photoInput" accept="image/*" multiple />
      </label>
      <label class="btn drop-btn" style="border-color: var(--green); background: rgba(48,209,88,0.12); color: var(--green);">
        <span id="tBtnFile">📎 传任意文件</span>
        <input type="file" id="fileInput" multiple />
      </label>
    </div>
    <div class="meta" id="uploadHint">支持 HEIC 原图、PDF、Word、ZIP、视频等；传完后电脑自动弹窗并写入 Ctrl+V。</div>
  </div>

  <div class="card">
    <div class="card-title" id="tTextTitle">✍️ 发文字到电脑剪贴板</div>
    <textarea id="textInput" placeholder="粘贴或输入文字、链接、验证码..."></textarea>
    <div class="btn-row">
      <button class="btn btn-secondary" id="pasteSendBtn">粘贴并发送</button>
      <button class="btn btn-primary" id="sendTextBtn">发送到电脑</button>
    </div>
  </div>

  <div class="card">
    <div class="card-title" id="tPcTitle">💻 电脑发来的内容（实时自动同步）</div>
    <div class="pc-box" id="pcClipBox">正在读取电脑剪贴板...</div>
    <div class="btn-row">
      <button class="btn btn-secondary" id="refreshPcBtn">刷新</button>
      <button class="btn btn-primary" id="copyPcBtn">复制到 iPhone</button>
    </div>
  </div>

  <div class="card">
    <div class="card-title" id="tScTitle">⚡ 快捷指令配置参数（零 App 日常无感同步）</div>
    <div class="meta" id="tLanMeta">局域网地址：{safe_lan}</div>
    <button class="btn btn-secondary" id="copyCfgBtn">复制快捷指令配置 JSON</button>
  </div>

  <div class="toast" id="toast"></div>

<script>
const TOKEN = "{safe_token}";
const CFG = {{ lanUrl: "{safe_lan}", token: TOKEN }};
let latestPcItem = null;
let lastSeenItemKey = "";
let isOnline = true;

const M_I18N = {{
  zh: {{
    toggle: "EN",
    connected: "已连接局域网",
    reconnecting: "等待重连...",
    uploadTitle: "📸 传图 / 📎 传任意文件到电脑（自动进 Ctrl+V）",
    btnPhoto: "📸 传照片 / 拍照",
    btnFile: "📎 传任意文件",
    uploadHint: "支持 HEIC 原图、PDF、Word、ZIP、视频等；传完后电脑自动弹窗并写入 Ctrl+V。",
    textTitle: "✍️ 发文字到电脑剪贴板",
    textPh: "粘贴或输入文字、链接、验证码...",
    pasteSend: "粘贴并发送",
    sendText: "发送到电脑",
    pcTitle: "💻 电脑发来的内容（实时自动同步）",
    pcEmpty: "电脑剪贴板暂无内容（在电脑拖入图片/文件或按 Ctrl+C 会自动显示在这里）",
    refresh: "刷新",
    copyToPhone: "复制到 iPhone",
    copyTextPhone: "复制文字到 iPhone",
    saveImg: "保存 / 分享图片",
    saveFile: "下载 / 保存文件",
    pcImgHint: "收到电脑图片（点下方按钮保存/分享，或长按图片存储）：",
    pcFileMeta: "电脑文件 · ",
    scTitle: "⚡ 快捷指令配置参数（零 App 日常无感同步）",
    lanMeta: "局域网地址：{safe_lan}",
    copyCfg: "复制快捷指令配置 JSON",
    toastNewText: "✨ 收到电脑新文本",
    toastNewImg: "✨ 收到电脑新图片！",
    toastNewFile: "✨ 收到电脑新文件！",
    readErr: "读取失败：",
    toastInputEmpty: "请先输入或粘贴文字",
    toastSentText: "✓ 已发送到电脑，直接 Ctrl+V",
    toastSendFail: "发送失败：",
    toastConnFail: "连接失败，请确认同局域网",
    toastClipEmpty: "iPhone 剪贴板为空",
    toastPasteManual: "请长按输入框手动粘贴后再发送",
    toastRefreshed: "已刷新",
    toastPcEmpty: "电脑端暂无内容",
    toastDlImg: "✓ 已开始下载图片",
    toastLongPressImg: "请直接长按上方图片选择「存储到照片」",
    toastDlFile: "✓ 已开始下载文件",
    toastNoText: "暂无文本可复制",
    toastCopiedPhone: "✓ 已复制到 iPhone 剪贴板",
    toastCopyManual: "复制受限，请长按上方文字选择拷贝",
    sending: (i, n, lbl) => `正在发送第 ${{i}} / ${{n}} 个${{lbl}}...`,
    sentHint: (ok, n, lbl) => `✓ 已发送 ${{ok}} / ${{n}} 个${{lbl}}到电脑剪贴板`,
    sentToast: (ok, lbl) => `✓ 已发送 ${{ok}} 个${{lbl}}到电脑`,
    lblPhoto: "图片",
    lblFile: "文件",
    toastCfgCopied: "✓ 配置 JSON 已复制",
    toastCopyFail: "复制失败"
  }},
  en: {{
    toggle: "中",
    connected: "LAN Connected",
    reconnecting: "Reconnecting...",
    uploadTitle: "📸 Send Photos / 📎 Any File to PC (Auto Ctrl+V)",
    btnPhoto: "📸 Photos / Camera",
    btnFile: "📎 Any File",
    uploadHint: "Supports HEIC photos, PDF, DOCX, ZIP, video, etc. Popups on PC and copies to Ctrl+V automatically.",
    textTitle: "✍️ Send Text to PC Clipboard",
    textPh: "Paste or type text, links, OTP codes...",
    pasteSend: "Paste & Send",
    sendText: "Send to PC",
    pcTitle: "💻 From Your PC (Live Sync)",
    pcEmpty: "PC clipboard is empty (copy with Ctrl+C or drop files in CtrlMate on PC to see them here)",
    refresh: "Refresh",
    copyToPhone: "Copy to iPhone",
    copyTextPhone: "Copy Text to iPhone",
    saveImg: "Save / Share Photo",
    saveFile: "Download / Save File",
    pcImgHint: "Photo from PC (tap button below to save/share, or long-press image):",
    pcFileMeta: "PC File · ",
    scTitle: "⚡ Apple Shortcuts Config (Zero-App Silent Sync)",
    lanMeta: "LAN URL: {safe_lan}",
    copyCfg: "Copy Shortcuts JSON",
    toastNewText: "✨ New text from PC",
    toastNewImg: "✨ New photo from PC!",
    toastNewFile: "✨ New file from PC!",
    readErr: "Failed to read: ",
    toastInputEmpty: "Please type or paste text first",
    toastSentText: "✓ Sent to PC — press Ctrl+V",
    toastSendFail: "Send failed: ",
    toastConnFail: "Connection failed — check Wi-Fi LAN",
    toastClipEmpty: "iPhone clipboard is empty",
    toastPasteManual: "Long-press the text box to paste manually",
    toastRefreshed: "Refreshed",
    toastPcEmpty: "Nothing on PC clipboard yet",
    toastDlImg: "✓ Downloading photo",
    toastLongPressImg: "Long-press the photo above to Save to Photos",
    toastDlFile: "✓ Downloading file",
    toastNoText: "No text to copy",
    toastCopiedPhone: "✓ Copied to iPhone clipboard",
    toastCopyManual: "Long-press the text above to copy",
    sending: (i, n, lbl) => `Sending ${{i}} / ${{n}} ${{lbl}}...`,
    sentHint: (ok, n, lbl) => `✓ Sent ${{ok}} / ${{n}} ${{lbl}} to PC clipboard`,
    sentToast: (ok, lbl) => `✓ Sent ${{ok}} ${{lbl}} to PC`,
    lblPhoto: "photo(s)",
    lblFile: "file(s)",
    toastCfgCopied: "✓ Shortcuts JSON copied",
    toastCopyFail: "Copy failed"
  }}
}};

let mLang = (() => {{
  try {{
    const saved = localStorage.getItem("ctrlmate_mobile_lang");
    if (saved === "zh" || saved === "en") return saved;
  }} catch {{}}
  return (navigator.language || "").toLowerCase().startsWith("zh") ? "zh" : "en";
}})();
const mt = (k) => (M_I18N[mLang] && M_I18N[mLang][k]) || M_I18N.zh[k];

function applyMobileLang() {{
  document.documentElement.lang = mLang === "en" ? "en" : "zh-CN";
  document.getElementById("mLangBtn").textContent = mt("toggle");
  document.getElementById("tUploadTitle").textContent = mt("uploadTitle");
  document.getElementById("tBtnPhoto").textContent = mt("btnPhoto");
  document.getElementById("tBtnFile").textContent = mt("btnFile");
  document.getElementById("uploadHint").textContent = mt("uploadHint");
  document.getElementById("tTextTitle").textContent = mt("textTitle");
  document.getElementById("textInput").placeholder = mt("textPh");
  document.getElementById("pasteSendBtn").textContent = mt("pasteSend");
  document.getElementById("sendTextBtn").textContent = mt("sendText");
  document.getElementById("tPcTitle").textContent = mt("pcTitle");
  document.getElementById("refreshPcBtn").textContent = mt("refresh");
  document.getElementById("tScTitle").textContent = mt("scTitle");
  document.getElementById("tLanMeta").textContent = mt("lanMeta");
  document.getElementById("copyCfgBtn").textContent = mt("copyCfg");
  const pill = document.getElementById("connPill");
  if (pill) {{
    pill.innerHTML = isOnline
      ? '<span class="dot"></span>' + mt("connected")
      : '<span class="dot" style="background:var(--orange)"></span>' + mt("reconnecting");
  }}
  renderPcItem(latestPcItem, false);
}}

document.getElementById("mLangBtn").onclick = () => {{
  mLang = mLang === "en" ? "zh" : "en";
  try {{ localStorage.setItem("ctrlmate_mobile_lang", mLang); }} catch {{}}
  applyMobileLang();
}};

function showToast(msg) {{
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 2400);
}}

function formatBytes(n) {{
  if (!n) return "";
  if (n < 1024) return n + " B";
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + " KB";
  return (n / (1024 * 1024)).toFixed(2) + " MB";
}}

function escapeHtml(s) {{
  return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}}

function renderPcItem(item, isLivePush) {{
  const box = document.getElementById("pcClipBox");
  const actionBtn = document.getElementById("copyPcBtn");
  latestPcItem = item || null;
  if (!item) {{
    box.textContent = mt("pcEmpty");
    actionBtn.textContent = mt("copyToPhone");
    return;
  }}
  if (item.kind === "text") {{
    box.textContent = item.text || "";
    actionBtn.textContent = mt("copyTextPhone");
    if (isLivePush) showToast(mt("toastNewText"));
  }} else if (item.kind === "image") {{
    const imgUrl = "/api/file/" + encodeURIComponent(item.id) + "?token=" + encodeURIComponent(TOKEN) + "&t=" + encodeURIComponent(item.ts || Date.now());
    box.innerHTML =
      '<div style="font-size:12.5px;color:var(--sub);margin-bottom:4px;">' + escapeHtml(mt("pcImgHint")) + '</div>' +
      '<img class="pc-img" src="' + imgUrl + '" alt="PC Image" />';
    actionBtn.textContent = mt("saveImg");
    if (isLivePush) showToast(mt("toastNewImg"));
  }} else if (item.kind === "file") {{
    const fname = escapeHtml(item.originalName || item.filename || "File");
    const ext = escapeHtml(item.ext || "FILE");
    const sz = formatBytes(item.sizeBytes);
    box.innerHTML =
      '<div style="display:flex;align-items:center;gap:12px;">' +
        '<div style="width:48px;height:48px;border-radius:12px;background:rgba(10,132,255,0.18);color:var(--blue);display:flex;align-items:center;justify-content:center;font-weight:700;font-size:12px;flex-shrink:0;">' + ext + '</div>' +
        '<div style="min-width:0;flex:1;">' +
          '<div style="font-weight:600;font-size:14px;word-break:break-all;">' + fname + '</div>' +
          '<div style="font-size:12px;color:var(--sub);margin-top:3px;">' + escapeHtml(mt("pcFileMeta")) + sz + '</div>' +
        '</div>' +
      '</div>';
    actionBtn.textContent = mt("saveFile");
    if (isLivePush) showToast(mt("toastNewFile"));
  }}
}}

async function refreshPcClipboard(silent = false) {{
  const pill = document.getElementById("connPill");
  try {{
    const res = await fetch("/api/pull?token=" + encodeURIComponent(TOKEN), {{ cache: "no-store" }});
    const data = await res.json();
    isOnline = true;
    if (pill) pill.innerHTML = '<span class="dot"></span>' + mt("connected");
    if (!data.ok) return;
    const item = data.item || null;
    const key = item ? `${{item.id || ""}}_${{item.hash || ""}}_${{item.ts || ""}}` : "empty";
    if (key !== lastSeenItemKey) {{
      const isLivePush = Boolean(lastSeenItemKey && item);
      lastSeenItemKey = key;
      renderPcItem(item, isLivePush);
    }}
  }} catch (err) {{
    isOnline = false;
    if (!silent) {{
      document.getElementById("pcClipBox").textContent = mt("readErr") + err.message;
    }}
    if (pill) pill.innerHTML = '<span class="dot" style="background:var(--orange)"></span>' + mt("reconnecting");
  }}
}}

async function sendText(val) {{
  const text = (val || "").trim();
  if (!text) {{ showToast(mt("toastInputEmpty")); return; }}
  try {{
    const res = await fetch("/api/push/text?token=" + encodeURIComponent(TOKEN), {{
      method: "POST",
      headers: {{ "Content-Type": "application/json", "X-CtrlMate-Token": TOKEN }},
      body: JSON.stringify({{ text }})
    }});
    const data = await res.json();
    if (data.ok) {{
      showToast(mt("toastSentText"));
      document.getElementById("textInput").value = "";
    }} else {{
      showToast(mt("toastSendFail") + (data.error || "Error"));
    }}
  }} catch (e) {{
    showToast(mt("toastConnFail"));
  }}
}}

document.getElementById("sendTextBtn").onclick = () => sendText(document.getElementById("textInput").value);
document.getElementById("pasteSendBtn").onclick = async () => {{
  try {{
    const t = await navigator.clipboard.readText();
    if (t) {{
      document.getElementById("textInput").value = t;
      await sendText(t);
    }} else {{
      showToast(mt("toastClipEmpty"));
    }}
  }} catch {{
    showToast(mt("toastPasteManual"));
  }}
}};

document.getElementById("refreshPcBtn").onclick = () => {{ lastSeenItemKey = ""; refreshPcClipboard(false); showToast(mt("toastRefreshed")); }};
document.getElementById("copyPcBtn").onclick = async () => {{
  if (!latestPcItem) {{ showToast(mt("toastPcEmpty")); return; }}
  if (latestPcItem.kind === "image") {{
    const imgUrl = "/api/file/" + encodeURIComponent(latestPcItem.id) + "?token=" + encodeURIComponent(TOKEN);
    try {{
      const resp = await fetch(imgUrl);
      const blob = await resp.blob();
      const file = new File([blob], latestPcItem.filename || "CtrlMate.png", {{ type: blob.type || "image/png" }});
      if (navigator.canShare && navigator.canShare({{ files: [file] }})) {{
        await navigator.share({{ files: [file], title: "CtrlMate" }});
        return;
      }}
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = latestPcItem.filename || "CtrlMate.png";
      a.click();
      showToast(mt("toastDlImg"));
    }} catch (err) {{
      if (err && err.name === "AbortError") return;
      showToast(mt("toastLongPressImg"));
    }}
    return;
  }}
  if (latestPcItem.kind === "file") {{
    const dlUrl = "/api/file/" + encodeURIComponent(latestPcItem.id) + "?download=1&token=" + encodeURIComponent(TOKEN);
    const fname = latestPcItem.originalName || latestPcItem.filename || "CtrlMate_File";
    try {{
      if ((latestPcItem.sizeBytes || 0) <= 25 * 1024 * 1024 && navigator.canShare) {{
        const resp = await fetch(dlUrl);
        const blob = await resp.blob();
        const file = new File([blob], fname, {{ type: latestPcItem.mimeType || blob.type || "application/octet-stream" }});
        if (navigator.canShare({{ files: [file] }})) {{
          await navigator.share({{ files: [file], title: fname }});
          return;
        }}
      }}
    }} catch (err) {{
      if (err && err.name === "AbortError") return;
    }}
    window.location.href = dlUrl;
    showToast(mt("toastDlFile"));
    return;
  }}
  const txt = latestPcItem.text || "";
  if (!txt) {{ showToast(mt("toastNoText")); return; }}
  try {{
    await navigator.clipboard.writeText(txt);
    showToast(mt("toastCopiedPhone"));
  }} catch {{
    showToast(mt("toastCopyManual"));
  }}
}};

async function uploadBatchFiles(files, kindKey) {{
  if (!files.length) return;
  const hint = document.getElementById("uploadHint");
  const label = mt(kindKey);
  const batchId = "web_" + Date.now();
  let okCount = 0;
  for (let i = 0; i < files.length; i++) {{
    hint.textContent = mt("sending")(i + 1, files.length, label);
    const fd = new FormData();
    fd.append("file", files[i], files[i].name || `upload_${{i + 1}}`);
    fd.append("batch_id", batchId);
    fd.append("index", String(i + 1));
    fd.append("total", String(files.length));
    try {{
      const res = await fetch("/api/push/file?token=" + encodeURIComponent(TOKEN), {{
        method: "POST",
        headers: {{ "X-CtrlMate-Token": TOKEN }},
        body: fd
      }});
      const data = await res.json();
      if (data.ok) okCount++;
    }} catch {{}}
  }}
  hint.textContent = mt("sentHint")(okCount, files.length, label);
  showToast(mt("sentToast")(okCount, label));
}}

document.getElementById("photoInput").onchange = async (e) => {{
  await uploadBatchFiles(Array.from(e.target.files || []), "lblPhoto");
  e.target.value = "";
}};

document.getElementById("fileInput").onchange = async (e) => {{
  await uploadBatchFiles(Array.from(e.target.files || []), "lblFile");
  e.target.value = "";
}};

document.getElementById("copyCfgBtn").onclick = async () => {{
  try {{
    await navigator.clipboard.writeText(JSON.stringify(CFG, null, 2));
    showToast(mt("toastCfgCopied"));
  }} catch {{
    showToast(mt("toastCopyFail"));
  }}
}};

applyMobileLang();
refreshPcClipboard(false);
setInterval(() => {{
  if (!document.hidden) refreshPcClipboard(true);
}}, 1500);
</script>
</body>
</html>
"##
    )
}
