const $ = (id) => document.getElementById(id);
const I18N = window.CtrlMateI18n;
const t = (key, vars) => (I18N ? I18N.t(key, vars) : key);
let currentItem = null;

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme === 'dark' ? 'dark' : 'light');
}

function applyLanguage(pref, resolved) {
  if (!I18N) return;
  I18N.setLang(I18N.resolveLang(pref, resolved));
  document.title = t('popupDocTitle');
  I18N.applyDom(document);
  if (currentItem) renderPopup(currentItem);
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

  $('popBadge').className = 'tag in';
  $('popBadge').textContent = t('chLan');

  const content = $('popContent');
  const actions = $('popActions');

  if (item.kind === 'image') {
    const fmt = item.originalFormat && item.originalFormat !== 'PNG'
      ? `${item.originalFormat} → PNG`
      : 'PNG';
    const countLabel = item.batchCount > 1 ? t('popBatchPhotos', { n: item.batchCount }) : '';
    $('popTitle').textContent = t('popImgTitle', { fmt, count: countLabel });
    $('popStatus').textContent = item.copiedToClipboard !== false
      ? t('popCopiedClip')
      : t('popSavedCache');

    content.innerHTML = `
      <div class="pop-img-stage" id="popImgDrag" draggable="true" title="${escapeHtml(t('dragImgTitle'))}">
        <img src="${item.thumbDataUrl || ''}" alt="preview" />
        <span class="pop-drag-pill">${escapeHtml(t('popDragImgPill'))}</span>
      </div>`;

    const dragEl = $('popImgDrag');
    if (dragEl && item.filePath) {
      dragEl.addEventListener('dragstart', (e) => {
        e.preventDefault();
        window.ctrlmateAPI.startDrag(item.filePath);
      });
    }

    actions.innerHTML = `
      <button class="btn-chip" id="popOcrBtn">${escapeHtml(t('btnOcr'))}</button>
      <button class="btn-chip" id="popFolderBtn" style="background: rgba(128,128,136,0.18); color: var(--text-primary);">${escapeHtml(t('popOpenFolder'))}</button>
    `;

    $('popOcrBtn').onclick = async () => {
      const btn = $('popOcrBtn');
      btn.textContent = t('btnOcrRunning');
      btn.disabled = true;
      try {
        const res = await window.ctrlmateAPI.ocrItem({
          id: item.id,
          filePath: item.filePath,
          copyToClipboard: true,
        });
        if (res && res.ok && res.text) {
          $('popStatus').textContent = t('popOcrDoneStatus', { n: res.lineCount || 1 });
          btn.textContent = t('popOcrDoneBtn');
        } else {
          $('popStatus').textContent = t('popOcrEmptyStatus');
          btn.textContent = t('popOcrEmptyBtn');
        }
      } catch {
        btn.textContent = t('popOcrFailBtn');
      } finally {
        btn.disabled = false;
      }
    };

    $('popFolderBtn').onclick = () => {
      if (item.filePath) window.ctrlmateAPI.showInFolder(item.filePath);
    };
    return;
  }

  if (item.kind === 'file') {
    const extLabel = escapeHtml((item.ext || 'FILE').slice(0, 6));
    const countLabel = item.batchCount > 1 ? t('popBatchFiles', { n: item.batchCount }) : '';
    const sizeText = item.sizeBytes
      ? item.sizeBytes < 1024 * 1024
        ? `${(item.sizeBytes / 1024).toFixed(1)} KB`
        : `${(item.sizeBytes / (1024 * 1024)).toFixed(2)} MB`
      : '';
    $('popTitle').textContent = t('popFileTitle', { ext: extLabel, count: countLabel });
    $('popStatus').textContent = item.copiedToClipboard !== false
      ? t('popCopiedClip')
      : t('popSavedFiles');

    content.innerHTML = `
      <div class="pop-body-text" id="popFileDrag" draggable="true" title="${escapeHtml(t('dragFileTitle'))}" style="display:flex;align-items:center;gap:12px;cursor:grab;padding:12px;">
        <div style="width:44px;height:44px;border-radius:11px;background:rgba(10,132,255,0.18);color:var(--apple-blue);display:flex;align-items:center;justify-content:center;font-weight:700;font-size:12px;flex-shrink:0;">${extLabel}</div>
        <div style="min-width:0;flex:1;">
          <div style="font-weight:600;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(item.originalName || item.filename || t('defaultFileName'))}</div>
          <div style="font-size:11px;color:var(--text-secondary);margin-top:3px;">${escapeHtml(t('popDragFileHint', { size: sizeText }))}</div>
        </div>
      </div>`;

    const dragEl = $('popFileDrag');
    if (dragEl && item.filePath) {
      dragEl.addEventListener('dragstart', (e) => {
        e.preventDefault();
        window.ctrlmateAPI.startDrag(item.filePath);
      });
    }

    actions.innerHTML = `
      <button class="btn-chip" id="popOpenFileBtn">${escapeHtml(t('popOpenFile'))}</button>
      <button class="btn-chip" id="popFolderBtn" style="background: rgba(128,128,136,0.18); color: var(--text-primary);">${escapeHtml(t('popOpenFolder'))}</button>
    `;
    $('popOpenFileBtn').onclick = () => {
      if (item.filePath) window.ctrlmateAPI.openFile(item.filePath);
    };
    $('popFolderBtn').onclick = () => {
      if (item.filePath) window.ctrlmateAPI.showInFolder(item.filePath);
    };
    return;
  }

  // Text arrival
  $('popTitle').textContent = t('popTextTitle');
  $('popStatus').textContent = item.copiedToClipboard !== false
    ? t('popCopiedClip')
    : t('popSyncedHistory');

  content.innerHTML = `<div class="pop-body-text">${escapeHtml(item.text || '')}</div>`;

  const btns = [];
  if (item.otpCode) {
    btns.push(`<button class="btn-chip green" id="popOtpBtn">${escapeHtml(t('btnCopyOtp', { code: item.otpCode }))}</button>`);
  }
  if (item.firstUrl) {
    btns.push(`<button class="btn-chip" id="popUrlBtn">${escapeHtml(t('btnOpenUrl'))}</button>`);
  }
  if (!btns.length) {
    btns.push(`<button class="btn-chip" id="popCopyBtn">${escapeHtml(t('popCopyAgain'))}</button>`);
  }
  actions.innerHTML = btns.join('');

  if ($('popOtpBtn')) {
    $('popOtpBtn').onclick = async () => {
      await window.ctrlmateAPI.copyText(item.otpCode);
      $('popStatus').textContent = t('popOtpCopiedStatus', { code: item.otpCode });
    };
  }
  if ($('popUrlBtn')) {
    $('popUrlBtn').onclick = () => window.ctrlmateAPI.openExternal(item.firstUrl);
  }
  if ($('popCopyBtn')) {
    $('popCopyBtn').onclick = async () => {
      await window.ctrlmateAPI.copyText(item.text || '');
      $('popStatus').textContent = t('popRecopiedStatus');
    };
  }
}

$('closePopBtn').onclick = () => window.ctrlmateAPI.closePopup();

const shell = $('popupShell');
shell.addEventListener('mouseenter', () => window.ctrlmateAPI.pausePopupTimer(true));
shell.addEventListener('mouseleave', () => window.ctrlmateAPI.pausePopupTimer(false));

window.ctrlmateAPI.onPopupData(({ item }) => renderPopup(item));
window.ctrlmateAPI.onSettingsChanged((s) => {
  applyTheme(s.theme);
  applyLanguage(s.language || 'system', s.resolvedLanguage);
});

applyLanguage('system');
window.ctrlmateAPI.getSettings().then((s) => {
  applyTheme(s.theme);
  applyLanguage(s.language || 'system', s.resolvedLanguage);
}).catch(() => {});
