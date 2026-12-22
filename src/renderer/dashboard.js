let appSettings = {};
let bridgeState = null;
let historyItems = [];
let latestUpdateInfo = null;

const $ = (id) => document.getElementById(id);
const I18N = window.CtrlMateI18n;
const t = (key, vars) => (I18N ? I18N.t(key, vars) : key);

function showToast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove('show'), 2200);
}

function applyTheme(theme) {
  const isLight = theme !== 'dark';
  document.documentElement.setAttribute('data-theme', isLight ? 'light' : 'dark');
  $('themeBtn').textContent = isLight ? '☀️' : '🌙';
}

function applyLanguage(pref, resolvedFromBackend) {
  if (!I18N) return;
  const effective = I18N.resolveLang(pref, resolvedFromBackend);
  I18N.setLang(effective);
  I18N.applyDom(document);
  if ($('langBtn')) {
    $('langBtn').textContent = t('langToggleText');
  }
  if ($('languageSelect')) {
    $('languageSelect').value = pref || 'system';
  }
  applyVersionDisplay(appSettings.appVersion || (bridgeState && bridgeState.version), appSettings.author);
  if (bridgeState) renderStatus(bridgeState);
  renderHistory();
  if (latestUpdateInfo) renderUpdateInfo(latestUpdateInfo);
}

function formatTime(ts) {
  if (!ts) return '';
  const d = new Date(ts * 1000);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

function formatBytes(n) {
  if (!n) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function applyVersionDisplay(ver, author) {
  const v = ver || appSettings.appVersion || (bridgeState && bridgeState.version) || '0.2.0';
  const a = author || appSettings.author || 'o_mesut';
  $('versionPill').textContent = `v${v}`;
  $('aboutVersion').textContent = `v${v}`;
  $('footerVersion').textContent = t('footerTpl', { ver: v, author: a });
}

function renderStatus(st) {
  if (!st) return;
  bridgeState = st;

  $('deviceName').textContent = st.deviceName || 'Windows PC';
  applyVersionDisplay(st.version || appSettings.appVersion);
  $('lanUrlText').textContent = st.lanUrl || t('lanNotRunning');

  const dot = $('brandDot');
  const lanBadge = $('lanBadge');
  if (st.lanRunning) {
    dot.classList.remove('idle');
    lanBadge.className = 'status-pill online';
    lanBadge.textContent = t('lanReady');
  } else {
    dot.classList.add('idle');
    lanBadge.className = 'status-pill warn';
    lanBadge.textContent = t('lanOffline');
  }

  // Populate settings inputs
  const cfg = st.config || {};
  $('autoCopyToggle').checked = cfg.autoCopyIncoming !== false;
  $('autoSyncPcToggle').checked = cfg.autoSyncPcClipboard !== false;
  $('autoOcrToggle').checked = Boolean(cfg.autoOcrOnImage);
  $('portInput').value = cfg.port || 38421;

  // NIC list
  const sel = $('nicSelect');
  const candidates = st.candidates || [];
  sel.innerHTML = '';
  const autoOpt = document.createElement('option');
  autoOpt.value = '';
  autoOpt.textContent = t('nicAuto', { ip: st.lanIp || t('nicUnknown') });
  sel.appendChild(autoOpt);

  candidates.forEach((c) => {
    const opt = document.createElement('option');
    opt.value = c.ip;
    opt.textContent = `${c.ip} · ${c.name}${c.isVirtual ? t('nicVirtual') : ''}`;
    sel.appendChild(opt);
  });
  sel.value = cfg.preferredIp || '';
}

function renderHistory() {
  const list = $('historyList');
  if (!historyItems.length) {
    list.innerHTML = `<div class="empty-state">${t('emptyHistoryHtml')}</div>`;
    return;
  }

  list.innerHTML = historyItems
    .map((item) => {
      const isIn = item.direction === 'phone_to_pc';
      const dirBadge = isIn
        ? '<span class="tag in">iPhone → PC</span>'
        : '<span class="tag out">PC → iPhone</span>';
      const chBadge =
        item.channel === 'lan'
          ? `<span class="tag">${escapeHtml(t('chLan'))}</span>`
          : `<span class="tag">${escapeHtml(t('chLocal'))}</span>`;

      if (item.kind === 'image') {
        const formatBadge =
          item.originalFormat && item.originalFormat !== 'PNG'
            ? `<span class="tag heic">${escapeHtml(item.originalFormat)} → PNG</span>`
            : '<span class="tag">PNG</span>';
        const batchBadge =
          item.batchCount && item.batchCount > 1
            ? `<span class="tag in">${escapeHtml(t('batchPhotos', { n: item.batchCount }))}</span>`
            : '';

        const ocrBlock = item.ocrText
          ? `<div class="ocr-box">${escapeHtml(item.ocrText)}</div>`
          : '';

        return `
          <div class="hist-card" data-id="${escapeHtml(item.id)}">
            <div class="hist-head">
              <div class="hist-badges">${dirBadge}${chBadge}${formatBadge}${batchBadge}</div>
              <span class="hist-time">${formatTime(item.ts)}</span>
            </div>
            <div class="hist-img-row">
              <div class="thumb-wrap" draggable="true" data-drag-path="${escapeHtml(item.filePath || '')}" title="${escapeHtml(t('dragImgTitle'))}">
                <img src="${item.thumbDataUrl || ''}" alt="preview" />
                <div class="drag-hint">${escapeHtml(t('dragOutHint'))}</div>
              </div>
              <div class="hist-img-meta">
                <div class="hist-filename">${escapeHtml(item.originalName || item.filename || t('defaultImgName'))}</div>
                <div class="hist-sub">${item.width || 0} × ${item.height || 0} · ${formatBytes(item.sizeBytes)}</div>
                <div class="hist-actions">
                  <button class="btn-chip green" data-act="copy" data-id="${escapeHtml(item.id)}">${escapeHtml(t('btnCopyImg'))}</button>
                  <button class="btn-chip" data-act="push-phone" data-path="${escapeHtml(item.filePath || '')}" style="background: rgba(191,90,242,0.18); color: var(--apple-purple);">${escapeHtml(t('btnPushPhone'))}</button>
                  <button class="btn-chip" data-act="ocr" data-id="${escapeHtml(item.id)}" data-path="${escapeHtml(item.filePath || '')}">${escapeHtml(t('btnOcr'))}</button>
                  <button class="btn-chip" data-act="reveal" data-path="${escapeHtml(item.filePath || '')}" style="background: rgba(128,128,136,0.16); color: var(--text-secondary);">${escapeHtml(t('btnReveal'))}</button>
                </div>
              </div>
            </div>
            ${ocrBlock}
          </div>`;
      }

      if (item.kind === 'file') {
        const extLabel = escapeHtml((item.ext || 'FILE').slice(0, 5));
        const batchBadge =
          item.batchCount && item.batchCount > 1
            ? `<span class="tag in">${escapeHtml(t('batchFiles', { n: item.batchCount }))}</span>`
            : `<span class="tag heic">${extLabel}</span>`;

        return `
          <div class="hist-card" data-id="${escapeHtml(item.id)}">
            <div class="hist-head">
              <div class="hist-badges">${dirBadge}${chBadge}${batchBadge}</div>
              <span class="hist-time">${formatTime(item.ts)}</span>
            </div>
            <div class="hist-img-row">
              <div class="thumb-wrap" draggable="true" data-drag-path="${escapeHtml(item.filePath || '')}" title="${escapeHtml(t('dragFileTitle'))}" style="display:flex;align-items:center;justify-content:center;background:rgba(10,132,255,0.14);color:var(--apple-blue);font-weight:700;font-size:15px;">
                <span>${extLabel}</span>
                <div class="drag-hint">${escapeHtml(t('dragOutHint'))}</div>
              </div>
              <div class="hist-img-meta">
                <div class="hist-filename">${escapeHtml(item.originalName || item.filename || t('defaultFileName'))}</div>
                <div class="hist-sub">${formatBytes(item.sizeBytes)} · ${escapeHtml(item.mimeType || t('defaultMime'))}</div>
                <div class="hist-actions">
                  <button class="btn-chip green" data-act="copy" data-id="${escapeHtml(item.id)}">${escapeHtml(t('btnCopyFile'))}</button>
                  <button class="btn-chip" data-act="push-phone" data-path="${escapeHtml(item.filePath || '')}" style="background: rgba(191,90,242,0.18); color: var(--apple-purple);">${escapeHtml(t('btnPushPhone'))}</button>
                  <button class="btn-chip" data-act="open-file" data-path="${escapeHtml(item.filePath || '')}">${escapeHtml(t('btnOpen'))}</button>
                  <button class="btn-chip" data-act="reveal" data-path="${escapeHtml(item.filePath || '')}" style="background: rgba(128,128,136,0.16); color: var(--text-secondary);">${escapeHtml(t('btnReveal'))}</button>
                  <button class="btn-chip" data-act="delete" data-id="${escapeHtml(item.id)}" style="background: transparent; color: var(--text-tertiary);">${escapeHtml(t('btnDelete'))}</button>
                </div>
              </div>
            </div>
          </div>`;
      }

      // Text card
      const otpBtn = item.otpCode
        ? `<button class="btn-chip green" data-act="copy-raw" data-val="${escapeHtml(item.otpCode)}">${escapeHtml(t('btnCopyOtp', { code: item.otpCode }))}</button>`
        : '';
      const urlBtn = item.firstUrl
        ? `<button class="btn-chip" data-act="open-url" data-val="${escapeHtml(item.firstUrl)}">${escapeHtml(t('btnOpenUrl'))}</button>`
        : '';

      return `
        <div class="hist-card" data-id="${escapeHtml(item.id)}">
          <div class="hist-head">
            <div class="hist-badges">${dirBadge}${chBadge}</div>
            <span class="hist-time">${formatTime(item.ts)}</span>
          </div>
          <div class="hist-text">${escapeHtml(item.text || '')}</div>
          <div class="hist-actions">
            ${otpBtn}
            ${urlBtn}
            <button class="btn-chip" data-act="copy" data-id="${escapeHtml(item.id)}">${escapeHtml(t('btnCopyText'))}</button>
            <button class="btn-chip" data-act="delete" data-id="${escapeHtml(item.id)}" style="background: transparent; color: var(--text-tertiary);">${escapeHtml(t('btnDelete'))}</button>
          </div>
        </div>`;
    })
    .join('');

  // Bind native OS drag-out on image thumbnails
  list.querySelectorAll('[data-drag-path]').forEach((el) => {
    el.addEventListener('dragstart', (e) => {
      e.preventDefault();
      const fp = el.getAttribute('data-drag-path');
      if (fp) window.ctrlmateAPI.startDrag(fp);
    });
  });
}

// Delegated click handler for history cards
$('historyList').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;
  const act = btn.getAttribute('data-act');
  const id = btn.getAttribute('data-id');

  try {
    if (act === 'copy') {
      await window.ctrlmateAPI.copyItem(id);
      showToast(t('toastCopiedClip'));
    } else if (act === 'copy-raw') {
      await window.ctrlmateAPI.copyText(btn.getAttribute('data-val') || '');
      showToast(t('toastCopiedOtp'));
    } else if (act === 'open-url') {
      await window.ctrlmateAPI.openExternal(btn.getAttribute('data-val') || '');
    } else if (act === 'open-file') {
      await window.ctrlmateAPI.openFile(btn.getAttribute('data-path') || '');
    } else if (act === 'reveal') {
      await window.ctrlmateAPI.showInFolder(btn.getAttribute('data-path') || '');
    } else if (act === 'push-phone') {
      const fp = btn.getAttribute('data-path') || '';
      if (fp) {
        await window.ctrlmateAPI.stagePcFile(fp);
        showToast(t('toastPushedPhone'));
      }
    } else if (act === 'ocr') {
      const orig = btn.textContent;
      btn.textContent = t('btnOcrRunning');
      btn.disabled = true;
      const res = await window.ctrlmateAPI.ocrItem({
        id,
        filePath: btn.getAttribute('data-path') || '',
        copyToClipboard: true,
      });
      btn.disabled = false;
      btn.textContent = orig;
      if (res && res.ok && res.text) {
        const target = historyItems.find((x) => x.id === id);
        if (target) target.ocrText = res.text;
        renderHistory();
        showToast(t('toastOcrDone', { n: res.lineCount || 1 }));
      } else {
        showToast(res && res.text === '' ? t('toastOcrEmpty') : t('toastOcrFailed'));
      }
    } else if (act === 'delete') {
      const res = await window.ctrlmateAPI.deleteHistoryItem(id);
      historyItems = (res && res.history) || historyItems.filter((x) => x.id !== id);
      renderHistory();
    }
  } catch (err) {
    showToast(t('toastActionFailed', { msg: err.message }));
  }
});

// Segmented tab switching
document.querySelectorAll('.seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const tab = btn.getAttribute('data-tab');
    document.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === `tab-${tab}`));
  });
});

async function stageFilesToPhone(filePaths) {
  const valid = (filePaths || []).filter(Boolean);
  if (!valid.length) return;
  let staged = 0;
  let lastErr = '';
  for (const fp of valid) {
    try {
      await window.ctrlmateAPI.stagePcFile(fp);
      staged++;
    } catch (err) {
      lastErr = err.message || String(err);
    }
  }
  if (staged > 0) {
    showToast(t('toastStagedCount', { n: staged }));
  } else {
    showToast(t('toastStageFailed', { msg: lastErr || t('toastStageDefaultErr') }));
  }
}

// Drag & Drop or Click PC files into CtrlMate -> stage for iPhone
const dropzone = $('pcDropzone');
dropzone.addEventListener('click', async () => {
  try {
    const paths = await window.ctrlmateAPI.pickImageFiles();
    if (paths && paths.length) {
      await stageFilesToPhone(paths);
    }
  } catch (err) {
    showToast(t('toastPickFailed', { msg: err.message }));
  }
});
['dragenter', 'dragover'].forEach((evt) => {
  dropzone.addEventListener(evt, (e) => {
    e.preventDefault();
    dropzone.classList.add('dragover');
  });
});
['dragleave', 'drop'].forEach((evt) => {
  dropzone.addEventListener(evt, (e) => {
    e.preventDefault();
    dropzone.classList.remove('dragover');
  });
});
dropzone.addEventListener('drop', async (e) => {
  const files = Array.from((e.dataTransfer && e.dataTransfer.files) || []);
  if (!files.length) return;
  const paths = files.map((f) => window.ctrlmateAPI.getPathForFile(f)).filter(Boolean);
  if (!paths.length) {
    showToast(t('toastDropPathFailed'));
    return;
  }
  await stageFilesToPhone(paths);
});

if (typeof window.ctrlmateAPI.onNativeFileDrop === 'function') {
  window.ctrlmateAPI.onNativeFileDrop(async (ev) => {
    if (ev.type === 'hover') {
      dropzone.classList.add('dragover');
    } else if (ev.type === 'leave') {
      dropzone.classList.remove('dragover');
    } else if (ev.type === 'drop') {
      dropzone.classList.remove('dragover');
      if (ev.paths && ev.paths.length) {
        await stageFilesToPhone(ev.paths);
      }
    }
  });
}

// Window & Hero buttons
$('langBtn').onclick = async () => {
  const next = I18N && I18N.getLang() === 'en' ? 'zh' : 'en';
  appSettings = await window.ctrlmateAPI.saveSettings({ language: next });
  applyAboutAndSettings(appSettings);
};
$('languageSelect').onchange = async (e) => {
  const next = e.target.value || 'system';
  appSettings = await window.ctrlmateAPI.saveSettings({ language: next });
  applyAboutAndSettings(appSettings);
};
$('themeBtn').onclick = async () => {
  const next = (appSettings.theme || 'light') === 'light' ? 'dark' : 'light';
  appSettings = await window.ctrlmateAPI.saveSettings({ theme: next });
  applyTheme(appSettings.theme);
};
$('minBtn').onclick = () => window.ctrlmateAPI.minimizeWindow();
$('closeBtn').onclick = () => window.ctrlmateAPI.hideWindow();
$('openWizardBtn').onclick = () => window.ctrlmateAPI.openWizard();
$('testToastBtn').onclick = () => window.ctrlmateAPI.simulateToast('text');
$('testImgBtn').onclick = () => window.ctrlmateAPI.simulateToast('image');

$('copyLanBtn').onclick = async () => {
  if (bridgeState && bridgeState.lanUrl) {
    await window.ctrlmateAPI.copyText(bridgeState.lanUrl);
    showToast(t('toastCopiedLan'));
  }
};

$('clearHistoryBtn').onclick = async () => {
  await window.ctrlmateAPI.clearHistory();
  historyItems = [];
  renderHistory();
  showToast(t('toastCleared'));
};

// Settings toggles
$('autoCopyToggle').onchange = (e) => window.ctrlmateAPI.saveBridgeConfig({ autoCopyIncoming: e.target.checked });
$('autoSyncPcToggle').onchange = (e) => window.ctrlmateAPI.saveBridgeConfig({ autoSyncPcClipboard: e.target.checked });
$('autoOcrToggle').onchange = (e) => window.ctrlmateAPI.saveBridgeConfig({ autoOcrOnImage: e.target.checked });
$('showPopupToggle').onchange = (e) => window.ctrlmateAPI.saveSettings({ showPopupOnReceive: e.target.checked });
$('launchAtStartupToggle').onchange = (e) => window.ctrlmateAPI.saveSettings({ launchAtStartup: e.target.checked });
$('autoCheckUpdateToggle').onchange = (e) => window.ctrlmateAPI.saveSettings({ autoCheckUpdate: e.target.checked });

function renderUpdateInfo(info) {
  if (!info) return;
  latestUpdateInfo = info;
  const banner = $('updateBanner');
  if (!info.ok || !info.hasUpdate) {
    banner.classList.remove('show');
    return;
  }
  $('updateBannerTitle').textContent = t('updateFoundVer', { ver: info.latestVersion });
  $('updateBannerSub').textContent = info.asset
    ? t('updateDownloadSub', { name: info.asset.name })
    : t('updateFallbackSub');
  if (info.notes) {
    $('updateNotes').textContent = info.notes;
    $('updateNotes').style.display = 'block';
  } else {
    $('updateNotes').style.display = 'none';
  }
  banner.classList.add('show');
}

function applyAboutAndSettings(s) {
  if (!s) return;
  appSettings = s;
  applyTheme(s.theme);
  applyLanguage(s.language || 'system', s.resolvedLanguage);
  $('showPopupToggle').checked = s.showPopupOnReceive !== false;
  $('launchAtStartupToggle').checked = Boolean(s.launchAtStartup);
  $('autoCheckUpdateToggle').checked = s.autoCheckUpdate !== false;

  const ver = s.appVersion || (bridgeState && bridgeState.version) || '0.2.0';
  const author = s.author || 'o_mesut';
  const authorUrl = s.authorUrl || 'https://x.com/o_mesut_';

  applyVersionDisplay(ver, author);
  $('aboutAuthor').textContent = author;
  $('aboutAuthor').setAttribute('href', authorUrl);
  $('aboutAuthor').setAttribute('title', authorUrl);

  if (s.isStoreBuild) {
    if ($('settingAutoUpdateRow')) $('settingAutoUpdateRow').style.display = 'none';
    if ($('btnCheckUpdate')) $('btnCheckUpdate').style.display = 'none';
    if ($('updateBanner')) $('updateBanner').style.display = 'none';
    if ($('firewallBtn')) $('firewallBtn').style.display = 'none';
  } else if (s.latestUpdate) {
    renderUpdateInfo(s.latestUpdate);
  }
}

$('btnCheckUpdate').onclick = async () => {
  const btn = $('btnCheckUpdate');
  btn.disabled = true;
  btn.textContent = t('btnCheckingUpdate');
  try {
    const repo = (appSettings && appSettings.githubRepo) || 'harri8807/CtrlMate';
    const res = await window.ctrlmateAPI.checkUpdate(repo);
    renderUpdateInfo(res);
    if (!res.ok) {
      showToast(res.error || t('toastCheckFailed'));
    } else if (res.hasUpdate) {
      showToast(t('toastFoundUpdate', { ver: res.latestVersion }));
    } else {
      showToast(res.message || t('toastUpToDate'));
    }
  } catch (err) {
    showToast(t('toastCheckFailedMsg', { msg: err.message }));
  } finally {
    btn.disabled = false;
    btn.textContent = t('btnCheckUpdate');
  }
};

$('btnBannerBrowser').onclick = () => {
  const repo = (appSettings && appSettings.githubRepo) || 'harri8807/CtrlMate';
  const url =
    (latestUpdateInfo && latestUpdateInfo.asset && latestUpdateInfo.asset.downloadUrl) ||
    (latestUpdateInfo && latestUpdateInfo.htmlUrl) ||
    `https://github.com/${repo}/releases`;
  window.ctrlmateAPI.openExternal(url);
};

$('btnBannerInstall').onclick = async () => {
  const btn = $('btnBannerInstall');
  btn.disabled = true;
  btn.textContent = t('btnUpdating');
  $('updateProgressTrack').classList.add('show');
  $('updateProgressFill').style.width = '4%';
  $('updateSpeedLine').style.display = 'block';
  $('updateSpeedLine').textContent = '';
  try {
    const res = await window.ctrlmateAPI.installUpdate(latestUpdateInfo);
    if (res && res.ok) {
      $('updateProgressFill').style.width = '100%';
      showToast(res.message || t('toastUpdateDone'));
    } else {
      showToast((res && res.error) || t('toastUpdateFailed'));
    }
  } catch (err) {
    const cleanMsg = String(err.message || err).replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/i, '');
    showToast(t('toastUpdateFailedMsg', { msg: cleanMsg }));
  } finally {
    btn.disabled = false;
    btn.textContent = t('btnUpdateNow');
  }
};

['aboutAuthor', 'aboutPodmateLink'].forEach((id) => {
  const el = $(id);
  if (el) {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      const href = el.getAttribute('href');
      if (href) window.ctrlmateAPI.openExternal(href);
    });
  }
});

$('saveNetBtn').onclick = async () => {
  try {
    const port = parseInt($('portInput').value, 10) || 38421;
    const preferredIp = $('nicSelect').value || '';
    const st = await window.ctrlmateAPI.saveBridgeConfig({ port, preferredIp });
    renderStatus(st);
    showToast(t('toastNetSwitched', { url: st.lanUrl }));
  } catch (err) {
    showToast(t('toastNetFailed', { msg: err.message }));
  }
};

$('firewallBtn').onclick = async () => {
  try {
    await window.ctrlmateAPI.addFirewallRule();
    showToast(t('toastFirewallReq'));
  } catch (err) {
    showToast(t('toastActionFailed', { msg: err.message }));
  }
};

$('openCacheBtn').onclick = () => {
  if (bridgeState && bridgeState.cacheDir) {
    window.ctrlmateAPI.openCacheFolder(bridgeState.cacheDir);
  }
};

$('regenTokenBtn').onclick = async () => {
  const st = await window.ctrlmateAPI.regenerateToken({});
  renderStatus(st);
  showToast(t('toastTokenRegen'));
};

// Live events from main process
window.ctrlmateAPI.onSettingsChanged((s) => {
  applyAboutAndSettings(s);
});

window.ctrlmateAPI.onUpdateStatus((info) => {
  renderUpdateInfo(info);
});

window.ctrlmateAPI.onUpdateProgress((p) => {
  if (p && typeof p.percent === 'number') {
    $('updateProgressTrack').classList.add('show');
    $('updateProgressFill').style.width = `${p.percent}%`;
    $('btnBannerInstall').textContent = t('btnDownloading', { pct: p.percent });
    const speedLine = $('updateSpeedLine');
    speedLine.style.display = 'block';
    const src = p.sourceLabel ? ` · ${p.sourceLabel}` : '';
    speedLine.textContent = `${p.receivedMB || '0.0'} / ${p.totalMB || '?'} MB · ${p.speedText || ''}${src}`;
  }
});

window.ctrlmateAPI.onStatusSync((st) => {
  renderStatus(st);
  if (Array.isArray(st.history)) {
    historyItems = st.history;
    renderHistory();
  }
});

window.ctrlmateAPI.onClipboardItem(({ item }) => {
  if (!item || item.simulated) return;
  historyItems = [item, ...historyItems.filter((x) => x.id !== item.id)].slice(0, 60);
  renderHistory();
});

async function init() {
  // Apply browser/system default immediately before IPC returns
  applyLanguage('system');

  try {
    const s = await window.ctrlmateAPI.getSettings();
    applyAboutAndSettings(s);
  } catch {
    setTimeout(async () => {
      try {
        const s = await window.ctrlmateAPI.getSettings();
        applyAboutAndSettings(s);
      } catch {
        // onSettingsChanged event will still sync when ready
      }
    }, 350);
  }

  try {
    const st = await window.ctrlmateAPI.getStatus();
    renderStatus(st);
    historyItems = st.history || [];
    renderHistory();
  } catch {
    // Bridge might still be booting; onStatusSync will populate automatically
  }
}

init();
