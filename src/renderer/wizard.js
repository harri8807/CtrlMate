const $ = (id) => document.getElementById(id);
let pairInfo = null;
let qrMode = 'lan';

function showToast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove('show'), 2200);
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme === 'light' ? 'light' : 'dark');
}

function renderQr() {
  if (!pairInfo) return;
  const qrBox = $('qrBox');
  const urlText = $('activeUrlText');

  if (qrMode === 'relay') {
    if (!pairInfo.relayMobileUrl || !pairInfo.relayQrSvg) {
      qrBox.innerHTML = '<div style="font-size:12px; color:#555; padding:12px;">尚未配置 5G 中继地址<br/>请先在主界面「跨网中继」中填写 Cloudflare Worker 地址</div>';
      urlText.textContent = '未配置 Cloudflare 中继';
      return;
    }
    qrBox.innerHTML = pairInfo.relayQrSvg;
    urlText.textContent = pairInfo.relayMobileUrl;
  } else {
    qrBox.innerHTML = pairInfo.lanQrSvg || '无法生成二维码';
    urlText.textContent = pairInfo.mobileUrl || '';
  }
}

function renderPairInfo(info) {
  pairInfo = info;
  if (!info) return;

  const tok = encodeURIComponent(info.token || '');
  $('cfgLanSync').textContent = `${info.lanUrl}/api/sync?raw=1&token=${tok}`;
  $('cfgLanImg').textContent = `${info.lanUrl}/api/push/image?token=${tok}`;
  $('cfgToken').textContent = info.token || '';
  $('fwCmdText').textContent = info.firewallCommand || '';

  if (info.relayUrl) {
    const rtok = encodeURIComponent(info.relayToken || info.token || '');
    $('cfgRelayRow').style.display = 'flex';
    $('cfgRelaySync').textContent = `${info.relayUrl}/api/sync?raw=1&token=${rtok}`;
  } else {
    $('cfgRelayRow').style.display = 'none';
  }

  renderQr();
}

document.querySelectorAll('.seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const tab = btn.getAttribute('data-tab');
    document.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === `tab-${tab}`));
  });
});

$('qrModeLanBtn').onclick = () => {
  qrMode = 'lan';
  renderQr();
};
$('qrModeRelayBtn').onclick = () => {
  qrMode = 'relay';
  renderQr();
};

$('copyActiveUrlBtn').onclick = async () => {
  const txt = $('activeUrlText').textContent;
  if (txt && txt.startsWith('http')) {
    await window.dropmateAPI.copyText(txt);
    showToast('✓ 已复制扫码链接');
  }
};

document.querySelectorAll('[data-copy-target]').forEach((btn) => {
  btn.addEventListener('click', async () => {
    const targetId = btn.getAttribute('data-copy-target');
    const txt = $(targetId).textContent;
    if (txt) {
      await window.dropmateAPI.copyText(txt);
      showToast('✓ 已复制到剪贴板');
    }
  });
});

$('wizFirewallBtn').onclick = async () => {
  try {
    await window.dropmateAPI.addFirewallRule();
    showToast('已请求管理员权限放行防火墙端口');
  } catch (err) {
    showToast(`操作失败: ${err.message}`);
  }
};

$('copyFwBtn').onclick = async () => {
  const txt = $('fwCmdText').textContent;
  if (txt) {
    await window.dropmateAPI.copyText(txt);
    showToast('✓ 已复制防火墙命令');
  }
};

$('closeBtn').onclick = () => window.dropmateAPI.hideWindow();
window.dropmateAPI.onSettingsChanged((s) => applyTheme(s.theme));

async function init() {
  const s = await window.dropmateAPI.getSettings();
  applyTheme(s.theme);
  const info = await window.dropmateAPI.getPairingInfo();
  renderPairInfo(info);
}

init();
