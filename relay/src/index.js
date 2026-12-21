/**
 * CtrlMate Ephemeral Relay (Cloudflare Workers + KV)
 * Solves Company Wi-Fi client isolation & 5G cellular sync with zero server cost.
 * All payloads expire automatically in 10 minutes (TTL = 600s) and burn-after-read on PC pickup.
 */

import { getAppleTouchIconBytes } from './iconData.js';

const TTL_SEC = 600;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-CtrlMate-Token, X-DropMate-Token, X-Filename, X-Content-Hash, X-Batch-Id, X-Batch-Index, X-Batch-Total',
      'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    },
  });
}

function timingSafeEqual(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function getProvidedToken(request, url) {
  const hdr = request.headers.get('X-CtrlMate-Token') || request.headers.get('X-DropMate-Token') || '';
  if (hdr.trim()) return hdr.trim();
  const auth = request.headers.get('Authorization') || '';
  if (auth.toLowerCase().startsWith('bearer ')) return auth.slice(7).trim();
  return (url.searchParams.get('token') || '').trim();
}

function checkAuth(request, url, env) {
  const expected = (env.CTRLMATE_TOKEN || env.DROPMATE_TOKEN || '').trim();
  if (!expected) return false;
  return timingSafeEqual(getProvidedToken(request, url), expected);
}

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function renderMobileRelayHtml(token) {
  const safeTok = token.replace(/"/g, '');
  const safeTokUrl = encodeURIComponent(safeTok);
  return `<!DOCTYPE html>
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
<link rel="manifest" href="/manifest.json?token=${safeTokUrl}" />
<title>CtrlMate 5G 中继</title>
<style>
  :root { --bg:#f2f2f7; --card:#fff; --border:rgba(0,0,0,0.08); --text:#1c1c1e; --sub:rgba(60,60,67,0.62); --blue:#007aff; --purple:#9b30d9; --green:#28cd41; }
  @media (prefers-color-scheme: dark) { :root { --bg:#0f1014; --card:rgba(255,255,255,0.08); --border:rgba(255,255,255,0.12); --text:#f5f5f7; --sub:rgba(235,235,245,0.62); --blue:#0a84ff; --purple:#bf5af2; --green:#30d158; } }
  * { box-sizing:border-box; margin:0; padding:0; }
  body { font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","PingFang SC",sans-serif; background:var(--bg); color:var(--text); padding:max(20px,env(safe-area-inset-top)) 16px 28px; max-width:520px; margin:0 auto; display:flex; flex-direction:column; gap:14px; }
  .head { display:flex; align-items:center; justify-content:space-between; }
  .brand-row { display:flex; align-items:center; gap:10px; }
  .brand-logo { width:34px; height:34px; border-radius:8.5px; display:block; box-shadow:0 3px 10px rgba(0,92,230,0.24); }
  .pill { font-size:12px; font-weight:600; padding:5px 11px; border-radius:999px; background:rgba(191,90,242,0.18); color:var(--purple); }
  .card { background:var(--card); border:1px solid var(--border); border-radius:18px; padding:15px; display:flex; flex-direction:column; gap:10px; }
  .title { font-size:13px; font-weight:600; color:var(--sub); }
  textarea { width:100%; min-height:88px; border-radius:12px; border:1px solid var(--border); background:rgba(128,128,136,0.12); color:var(--text); padding:10px; font-size:15px; font-family:inherit; }
  .btn-row { display:flex; gap:8px; }
  .btn { flex:1; min-height:44px; border:none; border-radius:13px; font-size:15px; font-weight:600; cursor:pointer; font-family:inherit; display:inline-flex; align-items:center; justify-content:center; }
  .btn-primary { background:var(--blue); color:#fff; }
  .btn-secondary { background:rgba(128,128,136,0.18); color:var(--text); }
  .drop-btn { position:relative; overflow:hidden; border:1.5px dashed var(--purple); background:rgba(191,90,242,0.12); color:var(--purple); min-height:56px; }
  .drop-btn input { position:absolute; inset:0; opacity:0; width:100%; height:100%; }
  .pc-box { background:rgba(128,128,136,0.12); border-radius:12px; padding:11px; font-size:14px; line-height:1.5; word-break:break-word; max-height:180px; overflow-y:auto; }
  .pc-img { width:100%; border-radius:10px; margin-top:6px; max-height:240px; object-fit:contain; }
  .toast { position:fixed; left:50%; bottom:24px; transform:translateX(-50%); background:rgba(20,20,24,0.94); color:#fff; padding:9px 16px; border-radius:999px; font-size:13px; font-weight:600; opacity:0; pointer-events:none; transition:opacity 0.2s; }
  .toast.show { opacity:1; }
</style>
</head>
<body>
  <div class="head">
    <div class="brand-row">
      <img class="brand-logo" src="/apple-touch-icon.png" alt="CtrlMate" />
      <div style="font-size:21px;font-weight:700;">CtrlMate</div>
    </div>
    <span class="pill">● 5G / 跨网中继</span>
  </div>
  <div class="card">
    <div class="title">📸 5G 传图 / 📎 传文件到电脑（10 分钟阅后即焚）</div>
    <div class="btn-row">
      <label class="btn drop-btn">📸 传照片<input type="file" id="photo" accept="image/*" multiple /></label>
      <label class="btn drop-btn" style="border-color:var(--green);background:rgba(48,209,88,0.12);color:var(--green);">📎 传任意文件<input type="file" id="anyFile" multiple /></label>
    </div>
    <div style="font-size:12px;color:var(--sub);" id="hint">支持图片与 ≤18MB 任意文件；电脑端 2 秒内自动接收并写入 Ctrl+V。</div>
  </div>
  <div class="card">
    <div class="title">✍️ 发文字到电脑剪贴板</div>
    <textarea id="txt" placeholder="粘贴文字、链接或验证码..."></textarea>
    <button class="btn btn-primary" id="sendBtn">发送到电脑</button>
  </div>
  <div class="card">
    <div class="title">💻 电脑发来的内容（实时自动同步）</div>
    <div class="pc-box" id="pcBox">正在拉取...</div>
    <div class="btn-row">
      <button class="btn btn-secondary" id="refBtn">刷新</button>
      <button class="btn btn-primary" id="copyBtn">复制到 iPhone</button>
    </div>
  </div>
  <div class="toast" id="toast"></div>
<script>
const TOKEN = "${safeTok}";
let latestItem = null;
let lastKey = "";
function toast(m){ const e=document.getElementById("toast"); e.textContent=m; e.classList.add("show"); setTimeout(()=>e.classList.remove("show"),2200); }
async function pull(silent){
  try {
    const box = document.getElementById("pcBox");
    const btn = document.getElementById("copyBtn");
    const r = await fetch("/api/pull?token="+encodeURIComponent(TOKEN), { cache:"no-store" });
    const d = await r.json();
    if(!d.ok) return;
    const item = d.item || null;
    const key = item ? (item.kind+"_"+(item.hash||"")+"_"+(item.ts||"")) : "empty";
    if(key === lastKey) return;
    const isLive = Boolean(lastKey && item);
    lastKey = key;
    latestItem = item;
    if(!item){ box.textContent="暂无最近 10 分钟内的电脑内容"; btn.textContent="复制到 iPhone"; return; }
    if(item.kind==="text"){ box.textContent=item.text||""; btn.textContent="复制文字到 iPhone"; if(isLive) toast("✨ 收到电脑新文本"); }
    else if(item.kind==="file"){
      const fn = (item.filename||"CtrlMate_File").replace(/</g,"&lt;");
      box.innerHTML='<div style="font-weight:600;">📎 '+fn+'</div><div style="font-size:12px;color:var(--sub);margin-top:4px;">电脑发来的文件，点击下方按钮下载或保存</div>';
      btn.textContent="下载 / 保存文件";
      if(isLive) toast("✨ 收到电脑新文件！");
    }
    else { box.innerHTML='<div>电脑图片（点下方保存/分享，或长按存储）：</div><img class="pc-img" src="/api/pull?raw=image&token='+encodeURIComponent(TOKEN)+'&t='+(item.ts||Date.now())+'" />'; btn.textContent="保存 / 分享图片"; if(isLive) toast("✨ 收到电脑新图片！"); }
  } catch(e) { if(!silent) toast("拉取失败"); }
}
document.getElementById("sendBtn").onclick = async () => {
  const text = document.getElementById("txt").value.trim();
  if(!text) return toast("请输入内容");
  const r = await fetch("/api/push/text?token="+encodeURIComponent(TOKEN), { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({text}) });
  if((await r.json()).ok){ document.getElementById("txt").value=""; toast("✓ 已发出，电脑 2 秒内自动接收"); }
};
async function uploadList(files, label){
  const bid = "r5g_"+Date.now();
  let ok = 0;
  for(let i=0;i<files.length;i++){
    document.getElementById("hint").textContent = "上传中 "+(i+1)+"/"+files.length+"...";
    const fd = new FormData();
    fd.append("file", files[i], files[i].name||"upload.bin");
    fd.append("batch_id", bid); fd.append("index", String(i+1)); fd.append("total", String(files.length));
    const r = await fetch("/api/push/file?token="+encodeURIComponent(TOKEN), { method:"POST", body:fd });
    if((await r.json()).ok) ok++;
  }
  document.getElementById("hint").textContent = "✓ 已上传 "+ok+"/"+files.length+" 个"+label;
  toast("✓ 已发送 "+ok+" 个"+label+"到电脑");
}
document.getElementById("photo").onchange = async (e) => { await uploadList(Array.from(e.target.files||[]), "图片"); e.target.value=""; };
document.getElementById("anyFile").onchange = async (e) => { await uploadList(Array.from(e.target.files||[]), "文件"); e.target.value=""; };
document.getElementById("refBtn").onclick = () => { lastKey=""; pull(false); toast("已刷新"); };
document.getElementById("copyBtn").onclick = async () => {
  if(!latestItem) return toast("电脑端暂无内容");
  if(latestItem.kind==="image" || latestItem.kind==="file"){
    const dlUrl = "/api/pull?raw="+(latestItem.kind==="file"?"file":"image")+"&token="+encodeURIComponent(TOKEN);
    try {
      const resp = await fetch(dlUrl);
      const blob = await resp.blob();
      const file = new File([blob], latestItem.filename||(latestItem.kind==="file"?"CtrlMate_File":"CtrlMate.png"), { type: latestItem.mimeType||blob.type||"application/octet-stream" });
      if(navigator.canShare && navigator.canShare({ files:[file] })){ await navigator.share({ files:[file], title: file.name }); return; }
      window.location.href = dlUrl;
    } catch(e){ if(!e || e.name!=="AbortError") window.location.href = dlUrl; }
    return;
  }
  try { await navigator.clipboard.writeText(latestItem.text||""); toast("✓ 已复制到 iPhone"); } catch { toast("请长按文字手动拷贝"); }
};
pull(false);
setInterval(() => { if(!document.hidden) pull(true); }, 2000);
</script>
</body>
</html>`;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === 'OPTIONS') {
      return json({ ok: true });
    }

    if (
      request.method === 'GET' &&
      (path === '/apple-touch-icon.png' ||
        path === '/apple-touch-icon-precomposed.png' ||
        path === '/favicon.png' ||
        path === '/favicon.ico')
    ) {
      return new Response(getAppleTouchIconBytes(), {
        headers: {
          'Content-Type': 'image/png',
          'Cache-Control': 'public, max-age=86400',
        },
      });
    }

    if (request.method === 'GET' && path === '/manifest.json') {
      const tok = (url.searchParams.get('token') || '').trim();
      const startUrl = tok ? `/m?token=${encodeURIComponent(tok)}` : '/m';
      return new Response(
        JSON.stringify({
          name: 'CtrlMate',
          short_name: 'CtrlMate',
          start_url: startUrl,
          display: 'standalone',
          background_color: '#f2f2f7',
          theme_color: '#007aff',
          icons: [
            {
              src: '/apple-touch-icon.png',
              sizes: '180x180',
              type: 'image/png',
              purpose: 'any maskable',
            },
          ],
        }),
        {
          headers: {
            'Content-Type': 'application/manifest+json; charset=utf-8',
            'Cache-Control': 'no-cache',
          },
        }
      );
    }

    if (path === '/api/ping') {
      return json({
        ok: true,
        app: 'CtrlMate-Relay',
        mode: 'cloudflare-worker',
        authConfigured: Boolean(env.CTRLMATE_TOKEN || env.DROPMATE_TOKEN),
      });
    }

    if (!checkAuth(request, url, env)) {
      if (path === '/m' || path === '/') {
        return new Response('Unauthorized: missing or invalid CtrlMate token.', { status: 401 });
      }
      return json({ ok: false, error: 'Unauthorized' }, 401);
    }

    const kv = env.CTRLMATE_KV || env.DROPMATE_KV;

    // Zero-app mobile web page over 5G / company Wi-Fi
    if ((path === '/m' || path === '/') && request.method === 'GET') {
      return new Response(renderMobileRelayHtml(getProvidedToken(request, url)), {
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      });
    }

    // 1. PC pushes latest Windows text clipboard to Relay
    if (path === '/api/pc/clipboard' && request.method === 'POST') {
      const body = await request.json();
      const item = {
        kind: 'text',
        text: String(body.text || ''),
        hash: String(body.hash || (await sha256Hex(String(body.text || '')))),
        ts: Date.now() / 1000,
      };
      await kv.put('pc:latest', JSON.stringify(item), { expirationTtl: TTL_SEC });
      return json({ ok: true });
    }

    // 2. PC pushes latest Windows image or generic file to Relay
    if ((path === '/api/pc/image' || path === '/api/pc/file') && request.method === 'POST') {
      const isGenericFile = path === '/api/pc/file';
      const buf = await request.arrayBuffer();
      let filename = request.headers.get('X-Filename') || (isGenericFile ? 'file.bin' : 'pc_clipboard.png');
      try {
        filename = decodeURIComponent(filename);
      } catch {}
      const mimeType = request.headers.get('Content-Type') || (isGenericFile ? 'application/octet-stream' : 'image/png');
      const hash = request.headers.get('X-Content-Hash') || String(Date.now());
      await kv.put('pc:blob', buf, { expirationTtl: TTL_SEC });
      await kv.put(
        'pc:latest',
        JSON.stringify({ kind: isGenericFile ? 'file' : 'image', filename, mimeType, hash, ts: Date.now() / 1000 }),
        { expirationTtl: TTL_SEC }
      );
      return json({ ok: true });
    }

    // 3. PC polls Relay inbox for incoming iPhone items
    if (path === '/api/pc/inbox' && request.method === 'GET') {
      const listed = await kv.list({ prefix: 'inbox:meta:' });
      const items = [];
      for (const key of listed.keys) {
        const raw = await kv.get(key.name);
        if (raw) {
          try {
            items.push(JSON.parse(raw));
          } catch {}
        }
      }
      items.sort((a, b) => (a.ts || 0) - (b.ts || 0));
      return json({ ok: true, items });
    }

    // 4. PC downloads binary image blob & deletes after pickup (burn-after-read)
    const blobMatch = path.match(/^\/api\/pc\/inbox\/([^/]+)\/blob$/);
    if (blobMatch && request.method === 'GET') {
      const id = blobMatch[1];
      const buf = await kv.get(`inbox:blob:${id}`, 'arrayBuffer');
      if (!buf) return new Response('Not found', { status: 404 });
      return new Response(buf, { headers: { 'Content-Type': 'application/octet-stream' } });
    }

    const delMatch = path.match(/^\/api\/pc\/inbox\/([^/]+)$/);
    if (delMatch && request.method === 'DELETE') {
      const id = delMatch[1];
      await Promise.all([kv.delete(`inbox:meta:${id}`), kv.delete(`inbox:blob:${id}`)]);
      return json({ ok: true });
    }

    // 5. iPhone pulls latest PC clipboard / image / file
    if (path === '/api/pull' && request.method === 'GET') {
      const rawMode = (url.searchParams.get('raw') || '').toLowerCase();
      const latestRaw = await kv.get('pc:latest');
      const item = latestRaw ? JSON.parse(latestRaw) : null;
      if (rawMode === 'image' || rawMode === 'file') {
        const buf = await kv.get('pc:blob', 'arrayBuffer');
        if (!buf) return new Response(null, { status: 204 });
        const headers = { 'Content-Type': (item && item.mimeType) || (rawMode === 'image' ? 'image/png' : 'application/octet-stream') };
        if (rawMode === 'file' && item && item.filename) {
          headers['Content-Disposition'] = `attachment; filename*=UTF-8''${encodeURIComponent(item.filename)}`;
        }
        return new Response(buf, { headers });
      }
      if (rawMode === '1' || rawMode === 'text') {
        return new Response(item && item.kind === 'text' ? item.text : '', {
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        });
      }
      return json({ ok: true, item });
    }

    // 6. iPhone pushes text -> PC inbox
    if (path === '/api/push/text' && request.method === 'POST') {
      const ctype = (request.headers.get('Content-Type') || '').toLowerCase();
      let text = '';
      if (ctype.includes('json')) {
        const b = await request.json();
        text = String(b.text || '');
      } else {
        text = await request.text();
      }
      if (!text.trim()) return json({ ok: false, error: 'Empty text' }, 400);
      const id = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
      const hash = await sha256Hex(text);
      await kv.put(
        `inbox:meta:${id}`,
        JSON.stringify({ id, kind: 'text', text, hash, ts: Date.now() / 1000 }),
        { expirationTtl: TTL_SEC }
      );
      await kv.put('sync:last_hash', hash, { expirationTtl: TTL_SEC });
      return json({ ok: true, action: 'pushed', id });
    }

    // 7. iPhone single-button smart bidirectional sync (identical contract to LAN server)
    if (path === '/api/sync' && request.method === 'POST') {
      const ctype = (request.headers.get('Content-Type') || '').toLowerCase();
      let phoneText = '';
      if (ctype.includes('json')) {
        const b = await request.json();
        phoneText = String(b.text || '');
      } else {
        phoneText = await request.text();
      }
      const clean = phoneText.replace(/\0/g, '').trim();
      const phoneHash = clean ? await sha256Hex(clean) : '';
      const lastHash = (await kv.get('sync:last_hash')) || '';
      const latestRaw = await kv.get('pc:latest');
      const pcItem = latestRaw ? JSON.parse(latestRaw) : null;
      const pcHash = pcItem ? pcItem.hash || '' : '';
      const rawOut = url.searchParams.get('raw') === '1';

      // Prioritize pulling a brand-new PC image or file to iPhone
      if (pcItem && (pcItem.kind === 'image' || pcItem.kind === 'file') && pcHash && pcHash !== lastHash) {
        await kv.put('sync:last_hash', pcHash, { expirationTtl: TTL_SEC });
        if (rawOut) {
          const buf = await kv.get('pc:blob', 'arrayBuffer');
          if (buf) {
            const headers = { 'Content-Type': pcItem.mimeType || 'application/octet-stream' };
            if (pcItem.kind === 'file' && pcItem.filename) {
              headers['Content-Disposition'] = `attachment; filename*=UTF-8''${encodeURIComponent(pcItem.filename)}`;
            }
            return new Response(buf, { headers });
          }
        }
        return json({ ok: true, action: 'pulled', kind: pcItem.kind, item: pcItem });
      }

      if (clean && phoneHash !== lastHash && phoneHash !== pcHash) {
        const id = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
        await kv.put(
          `inbox:meta:${id}`,
          JSON.stringify({ id, kind: 'text', text: clean, hash: phoneHash, ts: Date.now() / 1000 }),
          { expirationTtl: TTL_SEC }
        );
        await kv.put('sync:last_hash', phoneHash, { expirationTtl: TTL_SEC });
        return rawOut
          ? new Response('', { headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
          : json({ ok: true, action: 'pushed', message: '已通过 5G 中继发送到电脑' });
      }

      if (pcItem && pcItem.kind === 'text' && pcItem.text) {
        await kv.put('sync:last_hash', pcHash, { expirationTtl: TTL_SEC });
        return rawOut
          ? new Response(pcItem.text, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
          : json({ ok: true, action: 'pulled', text: pcItem.text });
      }

      if (pcItem && (pcItem.kind === 'image' || pcItem.kind === 'file')) {
        await kv.put('sync:last_hash', pcHash, { expirationTtl: TTL_SEC });
        if (rawOut) {
          const buf = await kv.get('pc:blob', 'arrayBuffer');
          if (buf) return new Response(buf, { headers: { 'Content-Type': pcItem.mimeType || 'application/octet-stream' } });
        }
        return json({ ok: true, action: 'pulled', kind: pcItem.kind, item: pcItem });
      }

      return rawOut
        ? new Response('', { headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
        : json({ ok: true, action: 'noop', text: '' });
    }

    // 8. iPhone pushes photo or generic file (multipart or raw binary) -> PC inbox
    if ((path === '/api/push/image' || path === '/api/push/file') && request.method === 'POST') {
      const ctype = (request.headers.get('Content-Type') || '').toLowerCase();
      let filename = request.headers.get('X-Filename') || (path === '/api/push/image' ? 'iphone_5g.heic' : 'iphone_5g.bin');
      let mimeType = request.headers.get('Content-Type') || 'application/octet-stream';
      let batchId = request.headers.get('X-Batch-Id') || null;
      let index = Number(request.headers.get('X-Batch-Index') || 1);
      let total = Number(request.headers.get('X-Batch-Total') || 1);
      let rawBuf;

      if (ctype.includes('multipart/form-data')) {
        const form = await request.formData();
        const file = form.get('file') || form.get('photo') || form.get('image');
        if (!file || typeof file === 'string') {
          return json({ ok: false, error: 'Missing file field' }, 400);
        }
        if (file.name) filename = file.name;
        if (file.type) mimeType = file.type;
        rawBuf = await file.arrayBuffer();
        if (form.get('batch_id')) batchId = String(form.get('batch_id'));
        if (form.get('index')) index = Number(form.get('index'));
        if (form.get('total')) total = Number(form.get('total'));
      } else {
        rawBuf = await request.arrayBuffer();
      }

      if (!rawBuf || rawBuf.byteLength === 0) {
        return json({ ok: false, error: 'Empty upload' }, 400);
      }

      const isImg = mimeType.startsWith('image/') || /\.(png|jpe?g|webp|bmp|heic|heif|gif)$/i.test(filename);
      const id = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
      await kv.put(`inbox:blob:${id}`, rawBuf, { expirationTtl: TTL_SEC });
      await kv.put(
        `inbox:meta:${id}`,
        JSON.stringify({ id, kind: isImg ? 'image' : 'file', filename, mimeType, batchId, index, total, ts: Date.now() / 1000 }),
        { expirationTtl: TTL_SEC }
      );
      return json({ ok: true, id, kind: isImg ? 'image' : 'file', channel: 'relay' });
    }

    return json({ ok: false, error: 'Not found' }, 404);
  },
};
