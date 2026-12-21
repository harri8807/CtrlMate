const $ = (id) => document.getElementById(id);
let currentItem = null;

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme === 'light' ? 'light' : 'dark');
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderPopup(item) {
  currentItem = item;
  if (!item) return;

  const isRelay = item.channel === 'relay';
  $('popBadge').className = isRelay ? 'tag relay' : 'tag in';
  $('popBadge').textContent = isRelay ? '5G中继' : '局域网';

  const content = $('popContent');
  const actions = $('popActions');

  if (item.kind === 'image') {
    const fmt = item.originalFormat && item.originalFormat !== 'PNG'
      ? `${item.originalFormat} → PNG`
      : 'PNG';
    const countLabel = item.batchCount > 1 ? ` · 共 ${item.batchCount} 张` : '';
    $('popTitle').textContent = `收到 iPhone 图片 (${fmt}${countLabel})`;
    $('popStatus').textContent = item.copiedToClipboard !== false
      ? '✓ 已写入剪贴板 · 可直接 Ctrl+V'
      : '✓ 已保存到本地缓存';

    content.innerHTML = `
      <div class="pop-img-stage" id="popImgDrag" draggable="true" title="按住直接拖入微信 / PPT / Figma / 浏览器">
        <img src="${item.thumbDataUrl || ''}" alt="preview" />
        <span class="pop-drag-pill">🖐 按住直接拖出图片</span>
      </div>`;

    const dragEl = $('popImgDrag');
    if (dragEl && item.filePath) {
      dragEl.addEventListener('dragstart', (e) => {
        e.preventDefault();
        window.dropmateAPI.startDrag(item.filePath);
      });
    }

    actions.innerHTML = `
      <button class="btn-chip" id="popOcrBtn">提取文字</button>
      <button class="btn-chip" id="popFolderBtn" style="background: rgba(128,128,136,0.18); color: var(--text-primary);">打开目录</button>
    `;

    $('popOcrBtn').onclick = async () => {
      const btn = $('popOcrBtn');
      btn.textContent = '识别中...';
      btn.disabled = true;
      try {
        const res = await window.dropmateAPI.ocrItem({
          id: item.id,
          filePath: item.filePath,
          copyToClipboard: true,
        });
        if (res && res.ok && res.text) {
          $('popStatus').textContent = `✓ OCR 已复制 ${res.lineCount || 1} 行文字`;
          btn.textContent = '已复制文字 ✓';
        } else {
          $('popStatus').textContent = '未识别到文字';
          btn.textContent = '无文字';
        }
      } catch {
        btn.textContent = '识别失败';
      } finally {
        btn.disabled = false;
      }
    };

    $('popFolderBtn').onclick = () => {
      if (item.filePath) window.dropmateAPI.showInFolder(item.filePath);
    };
    return;
  }

  if (item.kind === 'file') {
    const extLabel = escapeHtml((item.ext || 'FILE').slice(0, 6));
    const countLabel = item.batchCount > 1 ? ` · 共 ${item.batchCount} 个` : '';
    const sizeText = item.sizeBytes
      ? item.sizeBytes < 1024 * 1024
        ? `${(item.sizeBytes / 1024).toFixed(1)} KB`
        : `${(item.sizeBytes / (1024 * 1024)).toFixed(2)} MB`
      : '';
    $('popTitle').textContent = `收到 iPhone 文件 (${extLabel}${countLabel})`;
    $('popStatus').textContent = item.copiedToClipboard !== false
      ? '✓ 已写入剪贴板 · 可直接 Ctrl+V'
      : '✓ 已保存到本地文件目录';

    content.innerHTML = `
      <div class="pop-body-text" id="popFileDrag" draggable="true" title="按住直接拖入微信 / 飞书 / 桌面 / 浏览器" style="display:flex;align-items:center;gap:12px;cursor:grab;padding:12px;">
        <div style="width:44px;height:44px;border-radius:11px;background:rgba(10,132,255,0.18);color:var(--apple-blue);display:flex;align-items:center;justify-content:center;font-weight:700;font-size:12px;flex-shrink:0;">${extLabel}</div>
        <div style="min-width:0;flex:1;">
          <div style="font-weight:600;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(item.originalName || item.filename || '文件')}</div>
          <div style="font-size:11px;color:var(--text-secondary);margin-top:3px;">${sizeText} · 🖐 按住可直接拖出文件</div>
        </div>
      </div>`;

    const dragEl = $('popFileDrag');
    if (dragEl && item.filePath) {
      dragEl.addEventListener('dragstart', (e) => {
        e.preventDefault();
        window.dropmateAPI.startDrag(item.filePath);
      });
    }

    actions.innerHTML = `
      <button class="btn-chip" id="popOpenFileBtn">打开文件</button>
      <button class="btn-chip" id="popFolderBtn" style="background: rgba(128,128,136,0.18); color: var(--text-primary);">打开目录</button>
    `;
    $('popOpenFileBtn').onclick = () => {
      if (item.filePath) window.dropmateAPI.openFile(item.filePath);
    };
    $('popFolderBtn').onclick = () => {
      if (item.filePath) window.dropmateAPI.showInFolder(item.filePath);
    };
    return;
  }

  // Text arrival
  $('popTitle').textContent = '收到 iPhone 剪贴板';
  $('popStatus').textContent = item.copiedToClipboard !== false
    ? '✓ 已写入剪贴板 · 直接 Ctrl+V'
    : '✓ 已同步到流转历史';

  content.innerHTML = `<div class="pop-body-text">${escapeHtml(item.text || '')}</div>`;

  const btns = [];
  if (item.otpCode) {
    btns.push(`<button class="btn-chip green" id="popOtpBtn">🔑 复制验证码 ${escapeHtml(item.otpCode)}</button>`);
  }
  if (item.firstUrl) {
    btns.push(`<button class="btn-chip" id="popUrlBtn">↗ 打开链接</button>`);
  }
  if (!btns.length) {
    btns.push(`<button class="btn-chip" id="popCopyBtn">重新复制</button>`);
  }
  actions.innerHTML = btns.join('');

  if ($('popOtpBtn')) {
    $('popOtpBtn').onclick = async () => {
      await window.dropmateAPI.copyText(item.otpCode);
      $('popStatus').textContent = `✓ 已单独复制验证码 ${item.otpCode}`;
    };
  }
  if ($('popUrlBtn')) {
    $('popUrlBtn').onclick = () => window.dropmateAPI.openExternal(item.firstUrl);
  }
  if ($('popCopyBtn')) {
    $('popCopyBtn').onclick = async () => {
      await window.dropmateAPI.copyText(item.text || '');
      $('popStatus').textContent = '✓ 已重新写入剪贴板';
    };
  }
}

$('closePopBtn').onclick = () => window.dropmateAPI.closePopup();

const shell = $('popupShell');
shell.addEventListener('mouseenter', () => window.dropmateAPI.pausePopupTimer(true));
shell.addEventListener('mouseleave', () => window.dropmateAPI.pausePopupTimer(false));

window.dropmateAPI.onPopupData(({ item }) => renderPopup(item));
window.dropmateAPI.onSettingsChanged((s) => applyTheme(s.theme));

window.dropmateAPI.getSettings().then((s) => applyTheme(s.theme));
