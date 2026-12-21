const $ = (id) => document.getElementById(id);
let pairInfo = null;

function showToast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove('show'), 2200);
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme === 'dark' ? 'dark' : 'light');
}

function renderQr() {
  if (!pairInfo) return;
  $('qrBox').innerHTML = pairInfo.lanQrSvg || '无法生成二维码';
  $('activeUrlText').textContent = pairInfo.mobileUrl || '';
}

function renderPairInfo(info) {
  pairInfo = info;
  if (!info) return;

  const tok = encodeURIComponent(info.token || '');
  $('cfgLanSync').textContent = `${info.lanUrl}/api/sync?raw=1&token=${tok}`;
  $('cfgLanImg').textContent = `${info.lanUrl}/api/push/file?token=${tok}`;
  $('cfgToken').textContent = info.token || '';
  $('fwCmdText').textContent = info.firewallCommand || '';

  renderQr();
}

document.querySelectorAll('.seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const tab = btn.getAttribute('data-tab');
    document.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === `tab-${tab}`));
  });
});

$('copyActiveUrlBtn').onclick = async () => {
  const txt = $('activeUrlText').textContent;
  if (txt && txt.startsWith('http')) {
    await window.ctrlmateAPI.copyText(txt);
    showToast('✓ 已复制扫码链接');
  }
};

document.querySelectorAll('[data-copy-target]').forEach((btn) => {
  btn.addEventListener('click', async () => {
    const targetId = btn.getAttribute('data-copy-target');
    const txt = $(targetId).textContent;
    if (txt) {
      await window.ctrlmateAPI.copyText(txt);
      showToast('✓ 已复制到剪贴板');
    }
  });
});

$('wizFirewallBtn').onclick = async () => {
  try {
    await window.ctrlmateAPI.addFirewallRule();
    showToast('已请求管理员权限放行防火墙端口');
  } catch (err) {
    showToast(`操作失败: ${err.message}`);
  }
};

$('copyFwBtn').onclick = async () => {
  const txt = $('fwCmdText').textContent;
  if (txt) {
    await window.ctrlmateAPI.copyText(txt);
    showToast('✓ 已复制防火墙命令');
  }
};

$('closeBtn').onclick = () => window.ctrlmateAPI.hideWindow();
window.ctrlmateAPI.onSettingsChanged((s) => applyTheme(s.theme));
window.ctrlmateAPI.onStatusSync(() => {
  window.ctrlmateAPI.getPairingInfo().then(renderPairInfo).catch(() => {});
});
if (window.__TAURI__ && window.__TAURI__.event && window.__TAURI__.event.listen) {
  window.__TAURI__.event.listen('ctrlmate:wizardRefresh', () => {
    window.ctrlmateAPI.getPairingInfo().then(renderPairInfo).catch(() => {});
  });
}

async function init() {
  const s = await window.ctrlmateAPI.getSettings();
  applyTheme(s.theme);
  const info = await window.ctrlmateAPI.getPairingInfo();
  renderPairInfo(info);
}

init();
