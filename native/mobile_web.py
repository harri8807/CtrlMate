def render_mobile_html(device_name: str, token: str, lan_url: str, relay_url: str = "") -> str:
    """Zero-app Apple-style mobile companion page for iPhone Safari (connectivity test + quick transfer)."""
    safe_device = (
        (device_name or "Windows PC")
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
    )
    safe_token = token.replace('"', "")
    safe_lan = lan_url.replace('"', "")
    safe_relay = (relay_url or "").replace('"', "")
    return f"""<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<meta name="apple-mobile-web-app-capable" content="yes" />
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
<title>DropMate · {safe_device}</title>
<style>
  :root {{
    --bg: #0f1014;
    --card: rgba(255,255,255,0.08);
    --border: rgba(255,255,255,0.12);
    --text: #f5f5f7;
    --sub: rgba(235,235,245,0.62);
    --blue: #0a84ff;
    --green: #30d158;
    --orange: #ff9f0a;
  }}
  @media (prefers-color-scheme: light) {{
    :root {{
      --bg: #f2f2f7;
      --card: rgba(255,255,255,0.88);
      --border: rgba(0,0,0,0.08);
      --text: #1c1c1e;
      --sub: rgba(60,60,67,0.62);
      --blue: #007aff;
      --green: #28cd41;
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
  .brand {{ font-size: 22px; font-weight: 700; letter-spacing: -0.02em; }}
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
</style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">DropMate</div>
      <div class="meta">{safe_device}</div>
    </div>
    <span class="pill" id="connPill"><span class="dot"></span>已连接局域网</span>
  </div>

  <div class="card">
    <div class="card-title">📸 传图到电脑（自动转 PNG 并写入 Ctrl+V）</div>
    <label class="btn drop-btn">
      选择照片 / 拍照直传（支持多选 HEIC）
      <input type="file" id="photoInput" accept="image/*" multiple />
    </label>
    <div class="meta" id="uploadHint">传完后电脑右下角自动弹窗，直接按 Ctrl+V 即可粘贴。</div>
  </div>

  <div class="card">
    <div class="card-title">✍️ 发文字到电脑剪贴板</div>
    <textarea id="textInput" placeholder="粘贴或输入文字、链接、验证码..."></textarea>
    <div class="btn-row">
      <button class="btn btn-secondary" id="pasteSendBtn">粘贴并发送</button>
      <button class="btn btn-primary" id="sendTextBtn">发送到电脑</button>
    </div>
  </div>

  <div class="card">
    <div class="card-title">💻 电脑最新剪贴板</div>
    <div class="pc-box" id="pcClipBox">正在读取电脑剪贴板...</div>
    <div class="btn-row">
      <button class="btn btn-secondary" id="refreshPcBtn">刷新</button>
      <button class="btn btn-primary" id="copyPcBtn">复制到 iPhone</button>
    </div>
  </div>

  <div class="card">
    <div class="card-title">⚡ 快捷指令配置参数（零 App 日常无感同步）</div>
    <div class="meta">局域网地址：{safe_lan}</div>
    <button class="btn btn-secondary" id="copyCfgBtn">复制快捷指令配置 JSON</button>
  </div>

  <div class="toast" id="toast"></div>

<script>
const TOKEN = "{safe_token}";
const CFG = {{ lanUrl: "{safe_lan}", relayUrl: "{safe_relay}", token: TOKEN }};
let latestPcText = "";

function showToast(msg) {{
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 2200);
}}

async function refreshPcClipboard() {{
  const box = document.getElementById("pcClipBox");
  try {{
    const res = await fetch("/api/pull?token=" + encodeURIComponent(TOKEN));
    const data = await res.json();
    if (!data.ok || !data.item) {{
      latestPcText = "";
      box.textContent = "电脑剪贴板暂无内容";
      return;
    }}
    const item = data.item;
    if (item.kind === "text") {{
      latestPcText = item.text || "";
      box.textContent = latestPcText;
    }} else if (item.kind === "image") {{
      latestPcText = "";
      box.innerHTML = '<div>电脑最新截图 / 图片（长按图片可存储到相册）：</div><img class="pc-img" src="/api/file/' + encodeURIComponent(item.id) + '?token=' + encodeURIComponent(TOKEN) + '" />';
    }}
  }} catch (err) {{
    box.textContent = "读取失败：" + err.message;
  }}
}}

async function sendText(val) {{
  const text = (val || "").trim();
  if (!text) {{ showToast("请先输入或粘贴文字"); return; }}
  try {{
    const res = await fetch("/api/push/text?token=" + encodeURIComponent(TOKEN), {{
      method: "POST",
      headers: {{ "Content-Type": "application/json", "X-DropMate-Token": TOKEN }},
      body: JSON.stringify({{ text }})
    }});
    const data = await res.json();
    if (data.ok) {{
      showToast("✓ 已发送到电脑，直接 Ctrl+V");
      document.getElementById("textInput").value = "";
    }} else {{
      showToast("发送失败：" + (data.error || "未知错误"));
    }}
  }} catch (e) {{
    showToast("连接失败，请确认同局域网");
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
      showToast("iPhone 剪贴板为空");
    }}
  }} catch {{
    showToast("请长按输入框手动粘贴后再发送");
  }}
}};

document.getElementById("refreshPcBtn").onclick = () => {{ refreshPcClipboard(); showToast("已刷新"); }};
document.getElementById("copyPcBtn").onclick = async () => {{
  if (!latestPcText) {{ showToast("请长按上方图片存储，或先在电脑复制文字"); return; }}
  try {{
    await navigator.clipboard.writeText(latestPcText);
    showToast("✓ 已复制到 iPhone 剪贴板");
  }} catch {{
    showToast("复制受限，请长按上方文字选择拷贝");
  }}
}};

document.getElementById("photoInput").onchange = async (e) => {{
  const files = Array.from(e.target.files || []);
  if (!files.length) return;
  const hint = document.getElementById("uploadHint");
  const batchId = "web_" + Date.now();
  let okCount = 0;
  for (let i = 0; i < files.length; i++) {{
    hint.textContent = `正在发送第 ${{i + 1}} / ${{files.length}} 张...`;
    const fd = new FormData();
    fd.append("file", files[i], files[i].name || `photo_${{i + 1}}.jpg`);
    fd.append("batch_id", batchId);
    fd.append("index", String(i + 1));
    fd.append("total", String(files.length));
    try {{
      const res = await fetch("/api/push/image?token=" + encodeURIComponent(TOKEN), {{
        method: "POST",
        headers: {{ "X-DropMate-Token": TOKEN }},
        body: fd
      }});
      const data = await res.json();
      if (data.ok) okCount++;
    }} catch {{}}
  }}
  hint.textContent = `✓ 已发送 ${{okCount}} / ${{files.length}} 张到电脑剪贴板`;
  showToast(`✓ 已发送 ${{okCount}} 张图片到电脑`);
  e.target.value = "";
}};

document.getElementById("copyCfgBtn").onclick = async () => {{
  try {{
    await navigator.clipboard.writeText(JSON.stringify(CFG, null, 2));
    showToast("✓ 配置 JSON 已复制");
  }} catch {{
    showToast("复制失败");
  }}
}};

refreshPcClipboard();
</script>
</body>
</html>
"""
