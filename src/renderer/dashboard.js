let appSettings = {};
let bridgeState = null;
let historyItems = [];
let latestUpdateInfo = null;

const $ = (id) => document.getElementById(id);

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

function renderStatus(st) {
  if (!st) return;
  bridgeState = st;

  $('deviceName').textContent = st.deviceName || 'Windows PC';
  $('versionPill').textContent = `v${st.version || appSettings.appVersion || '0.1.0'}`;
  $('lanUrlText').textContent = st.lanUrl || '未启动';

  const dot = $('brandDot');
  const lanBadge = $('lanBadge');
  if (st.lanRunning) {
    dot.classList.remove('idle');
    lanBadge.className = 'status-pill online';
    lanBadge.textContent = '● 局域网就绪';
  } else {
    dot.classList.add('idle');
    lanBadge.className = 'status-pill warn';
    lanBadge.textContent = '局域网异常';
  }

  renderRelayBadges(st.relayStatus || { enabled: st.relayEnabled, connected: false });

  // Populate settings inputs
  const cfg = st.config || {};
  $('autoCopyToggle').checked = cfg.autoCopyIncoming !== false;
  $('autoSyncPcToggle').checked = cfg.autoSyncPcClipboard !== false;
  $('autoOcrToggle').checked = Boolean(cfg.autoOcrOnImage);
  $('portInput').value = cfg.port || 38421;

  $('relayEnabledToggle').checked = Boolean(cfg.relayEnabled);
  if (document.activeElement !== $('relayUrlInput')) {
    $('relayUrlInput').value = cfg.relayUrl || '';
  }
  if (document.activeElement !== $('relayTokenInput')) {
    $('relayTokenInput').value = cfg.relayToken || cfg.token || '';
  }

  // NIC list
  const sel = $('nicSelect');
  const candidates = st.candidates || [];
  sel.innerHTML = '';
  const autoOpt = document.createElement('option');
  autoOpt.value = '';
  autoOpt.textContent = `自动选择（当前：${st.lanIp || '未知'}）`;
  sel.appendChild(autoOpt);

  candidates.forEach((c) => {
    const opt = document.createElement('option');
    opt.value = c.ip;
    opt.textContent = `${c.ip} · ${c.name}${c.isVirtual ? ' [虚拟网卡]' : ''}`;
    sel.appendChild(opt);
  });
  sel.value = cfg.preferredIp || '';
}

function renderRelayBadges(rs) {
  const topBadge = $('relayBadge');
  const detailBadge = $('relayDetailBadge');
  if (!rs || !rs.enabled) {
    topBadge.className = 'status-pill';
    topBadge.textContent = '5G中继未开';
    detailBadge.className = 'status-pill';
    detailBadge.textContent = '未启用';
  } else if (rs.connected) {
    topBadge.className = 'status-pill relay';
    topBadge.textContent = '● 5G中继在线';
    detailBadge.className = 'status-pill online';
    detailBadge.textContent = '● 已连接';
  } else {
    topBadge.className = 'status-pill warn';
    topBadge.textContent = '5G中继重连中';
    detailBadge.className = 'status-pill warn';
    detailBadge.textContent = rs.lastError ? `异常: ${rs.lastError}` : '连接中...';
  }
}

function renderHistory() {
  const list = $('historyList');
  if (!historyItems.length) {
    list.innerHTML = `
      <div class="empty-state">
        还没有流转记录。<br />
        点击上方「配对 iPhone」，用手机扫码即可开始零 App 传图与剪贴板同步！
      </div>`;
    return;
  }

  list.innerHTML = historyItems
    .map((item) => {
      const isIn = item.direction === 'phone_to_pc';
      const dirBadge = isIn
        ? '<span class="tag in">iPhone → PC</span>'
        : '<span class="tag out">PC → iPhone</span>';
      const chBadge =
        item.channel === 'relay'
          ? '<span class="tag relay">5G中继</span>'
          : item.channel === 'lan'
            ? '<span class="tag">局域网</span>'
            : '<span class="tag">本机剪贴板</span>';

      if (item.kind === 'image') {
        const formatBadge =
          item.originalFormat && item.originalFormat !== 'PNG'
            ? `<span class="tag heic">${escapeHtml(item.originalFormat)} → PNG</span>`
            : '<span class="tag">PNG</span>';
        const batchBadge =
          item.batchCount && item.batchCount > 1
            ? `<span class="tag in">${item.batchCount} 张照片</span>`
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
              <div class="thumb-wrap" draggable="true" data-drag-path="${escapeHtml(item.filePath || '')}" title="按住鼠标直接拖入微信 / PPT / Figma / 文件夹">
                <img src="${item.thumbDataUrl || ''}" alt="preview" />
                <div class="drag-hint">按住拖出</div>
              </div>
              <div class="hist-img-meta">
                <div class="hist-filename">${escapeHtml(item.originalName || item.filename || '图片')}</div>
                <div class="hist-sub">${item.width || 0} × ${item.height || 0} · ${formatBytes(item.sizeBytes)}</div>
                <div class="hist-actions">
                  <button class="btn-chip green" data-act="copy" data-id="${escapeHtml(item.id)}">复制图片</button>
                  <button class="btn-chip" data-act="push-phone" data-path="${escapeHtml(item.filePath || '')}" style="background: rgba(191,90,242,0.18); color: var(--apple-purple);">发给手机</button>
                  <button class="btn-chip" data-act="ocr" data-id="${escapeHtml(item.id)}" data-path="${escapeHtml(item.filePath || '')}">提取文字</button>
                  <button class="btn-chip" data-act="reveal" data-path="${escapeHtml(item.filePath || '')}" style="background: rgba(128,128,136,0.16); color: var(--text-secondary);">目录</button>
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
            ? `<span class="tag in">${item.batchCount} 个文件</span>`
            : `<span class="tag heic">${extLabel}</span>`;

        return `
          <div class="hist-card" data-id="${escapeHtml(item.id)}">
            <div class="hist-head">
              <div class="hist-badges">${dirBadge}${chBadge}${batchBadge}</div>
              <span class="hist-time">${formatTime(item.ts)}</span>
            </div>
            <div class="hist-img-row">
              <div class="thumb-wrap" draggable="true" data-drag-path="${escapeHtml(item.filePath || '')}" title="按住鼠标直接拖入微信 / 飞书 / 桌面 / 文件夹" style="display:flex;align-items:center;justify-content:center;background:rgba(10,132,255,0.14);color:var(--apple-blue);font-weight:700;font-size:15px;">
                <span>${extLabel}</span>
                <div class="drag-hint">按住拖出</div>
              </div>
              <div class="hist-img-meta">
                <div class="hist-filename">${escapeHtml(item.originalName || item.filename || '文件')}</div>
                <div class="hist-sub">${formatBytes(item.sizeBytes)} · ${escapeHtml(item.mimeType || '通用文件')}</div>
                <div class="hist-actions">
                  <button class="btn-chip green" data-act="copy" data-id="${escapeHtml(item.id)}">复制文件</button>
                  <button class="btn-chip" data-act="push-phone" data-path="${escapeHtml(item.filePath || '')}" style="background: rgba(191,90,242,0.18); color: var(--apple-purple);">发给手机</button>
                  <button class="btn-chip" data-act="open-file" data-path="${escapeHtml(item.filePath || '')}">打开</button>
                  <button class="btn-chip" data-act="reveal" data-path="${escapeHtml(item.filePath || '')}" style="background: rgba(128,128,136,0.16); color: var(--text-secondary);">目录</button>
                  <button class="btn-chip" data-act="delete" data-id="${escapeHtml(item.id)}" style="background: transparent; color: var(--text-tertiary);">删除</button>
                </div>
              </div>
            </div>
          </div>`;
      }

      // Text card
      const otpBtn = item.otpCode
        ? `<button class="btn-chip green" data-act="copy-raw" data-val="${escapeHtml(item.otpCode)}">🔑 复制验证码 ${escapeHtml(item.otpCode)}</button>`
        : '';
      const urlBtn = item.firstUrl
        ? `<button class="btn-chip" data-act="open-url" data-val="${escapeHtml(item.firstUrl)}">↗ 打开链接</button>`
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
            <button class="btn-chip" data-act="copy" data-id="${escapeHtml(item.id)}">复制文本</button>
            <button class="btn-chip" data-act="delete" data-id="${escapeHtml(item.id)}" style="background: transparent; color: var(--text-tertiary);">删除</button>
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
      showToast('✓ 已写入 Windows 剪贴板，直接 Ctrl+V');
    } else if (act === 'copy-raw') {
      await window.ctrlmateAPI.copyText(btn.getAttribute('data-val') || '');
      showToast('✓ 已复制验证码');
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
        showToast('✓ 已推给手机！扫码页将自动弹出，或点快捷指令直接粘贴');
      }
    } else if (act === 'ocr') {
      const orig = btn.textContent;
      btn.textContent = '识别中...';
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
        showToast(`✓ 已识别 ${res.lineCount || 1} 行文字并自动复制`);
      } else {
        showToast(res && res.text === '' ? '图片中未检测到文字' : 'OCR 识别失败');
      }
    } else if (act === 'delete') {
      const res = await window.ctrlmateAPI.deleteHistoryItem(id);
      historyItems = (res && res.history) || historyItems.filter((x) => x.id !== id);
      renderHistory();
    }
  } catch (err) {
    showToast(`操作失败: ${err.message}`);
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
    showToast(`✓ 已发送 ${staged} 项到手机！扫码页会自动弹出，或点快捷指令拉取`);
  } else {
    showToast(`发送失败：${lastErr || '文件无法读取或超过 150 MB 限制'}`);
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
    showToast(`选择图片失败: ${err.message}`);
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
    showToast('未能读取拖入文件路径，请尝试点击此区域选择图片');
    return;
  }
  await stageFilesToPhone(paths);
});

// Window & Hero buttons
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
    showToast('✓ 已复制局域网地址');
  }
};

$('clearHistoryBtn').onclick = async () => {
  await window.ctrlmateAPI.clearHistory();
  historyItems = [];
  renderHistory();
  showToast('已清空流转历史');
};

// Relay actions
$('relayEnabledToggle').onchange = async (e) => {
  const enabled = Boolean(e.target.checked);
  const relayUrl = $('relayUrlInput').value.trim();
  const relayToken = $('relayTokenInput').value.trim();

  if (enabled && !relayUrl) {
    e.target.checked = false;
    showToast('请先填写 Cloudflare Worker 中继地址');
    return;
  }

  // Optimistically reflect disabled state immediately so UI never lingers on "重连中"
  if (!enabled) {
    renderRelayBadges({ enabled: false, connected: false, lastError: null });
  }

  try {
    const st = await window.ctrlmateAPI.saveBridgeConfig({
      relayEnabled: enabled,
      relayUrl,
      relayToken,
    });
    renderStatus(st);
    showToast(enabled ? '✓ 已开启跨网中继' : '已关闭跨网中继');
  } catch (err) {
    e.target.checked = !enabled;
    showToast(`操作失败: ${err.message}`);
  }
};

$('saveRelayBtn').onclick = async () => {
  try {
    const st = await window.ctrlmateAPI.saveBridgeConfig({
      relayEnabled: $('relayEnabledToggle').checked,
      relayUrl: $('relayUrlInput').value.trim(),
      relayToken: $('relayTokenInput').value.trim(),
    });
    renderStatus(st);
    showToast('✓ 跨网中继配置已保存');
  } catch (err) {
    showToast(`保存失败: ${err.message}`);
  }
};

$('testRelayBtn').onclick = async () => {
  const url = $('relayUrlInput').value.trim();
  const tok = $('relayTokenInput').value.trim();
  if (!url) {
    showToast('请先填写 Cloudflare Worker 地址');
    return;
  }
  $('testRelayBtn').disabled = true;
  $('testRelayBtn').textContent = '检测中...';
  try {
    const res = await window.ctrlmateAPI.testRelay({ relayUrl: url, relayToken: tok });
    showToast(res && res.ok ? '✓ 中继连接成功（5G/公司网可用）' : '连接失败，请检查地址与密钥');
  } catch (err) {
    showToast(`连接失败: ${err.message}`);
  } finally {
    $('testRelayBtn').disabled = false;
    $('testRelayBtn').textContent = '测试连通性';
  }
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
  $('updateBannerTitle').textContent = `发现新版本 v${info.latestVersion}`;
  $('updateBannerSub').textContent = info.asset
    ? `将自动下载 ${info.asset.name} 并覆盖安装`
    : '点击立即更新或打开 GitHub Releases 下载';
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
  $('showPopupToggle').checked = s.showPopupOnReceive !== false;
  $('launchAtStartupToggle').checked = Boolean(s.launchAtStartup);
  $('autoCheckUpdateToggle').checked = s.autoCheckUpdate !== false;

  const ver = s.appVersion || '0.1.0';
  const author = s.author || 'o_mesut';
  const authorUrl = s.authorUrl || 'https://x.com/o_mesut_';

  $('versionPill').textContent = `v${ver}`;
  $('aboutVersion').textContent = `v${ver}`;
  $('aboutAuthor').textContent = author;
  $('aboutAuthor').setAttribute('href', authorUrl);
  $('aboutAuthor').setAttribute('title', authorUrl);
  $('footerVersion').textContent = `CtrlMate · v${ver} · Author: ${author} · 快捷键 Ctrl+Alt+D`;

  if (s.isStoreBuild) {
    if ($('settingAutoUpdateRow')) $('settingAutoUpdateRow').style.display = 'none';
    if ($('btnCheckUpdate')) $('btnCheckUpdate').style.display = 'none';
    if ($('updateBanner')) $('updateBanner').style.display = 'none';
  } else if (s.latestUpdate) {
    renderUpdateInfo(s.latestUpdate);
  }
}

$('btnCheckUpdate').onclick = async () => {
  const btn = $('btnCheckUpdate');
  btn.disabled = true;
  btn.textContent = '检查中…';
  try {
    const repo = (appSettings && appSettings.githubRepo) || 'harri8807/CtrlMate';
    const res = await window.ctrlmateAPI.checkUpdate(repo);
    renderUpdateInfo(res);
    if (!res.ok) {
      showToast(res.error || '检查更新失败');
    } else if (res.hasUpdate) {
      showToast(`发现新版本 v${res.latestVersion}`);
    } else {
      showToast(res.message || '当前已是最新版本');
    }
  } catch (err) {
    showToast(`检查更新失败：${err.message}`);
  } finally {
    btn.disabled = false;
    btn.textContent = '检查更新';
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
  btn.textContent = '更新中…';
  $('updateProgressTrack').classList.add('show');
  $('updateProgressFill').style.width = '4%';
  $('updateSpeedLine').style.display = 'block';
  $('updateSpeedLine').textContent = '';
  try {
    const res = await window.ctrlmateAPI.installUpdate(latestUpdateInfo);
    if (res && res.ok) {
      $('updateProgressFill').style.width = '100%';
      showToast(res.message || '更新完成');
    } else {
      showToast((res && res.error) || '更新失败');
    }
  } catch (err) {
    const cleanMsg = String(err.message || err).replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/i, '');
    showToast(`更新失败：${cleanMsg}`);
  } finally {
    btn.disabled = false;
    btn.textContent = '立即更新';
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
    showToast(`✓ 已切换到 ${st.lanUrl}`);
  } catch (err) {
    showToast(`切换失败: ${err.message}`);
  }
};

$('firewallBtn').onclick = async () => {
  try {
    await window.ctrlmateAPI.addFirewallRule();
    showToast('已弹出管理员授权，同意后即可放行局域网端口');
  } catch (err) {
    showToast(`操作失败: ${err.message}`);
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
  showToast('✓ 已重置安全 Token，请重新扫码配对');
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
    $('btnBannerInstall').textContent = `下载 ${p.percent}%`;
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

window.ctrlmateAPI.onRelayStatus((rs) => renderRelayBadges(rs));

window.ctrlmateAPI.onClipboardItem(({ item }) => {
  if (!item || item.simulated) return;
  historyItems = [item, ...historyItems.filter((x) => x.id !== item.id)].slice(0, 60);
  renderHistory();
});

async function init() {
  const s = await window.ctrlmateAPI.getSettings();
  applyAboutAndSettings(s);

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
