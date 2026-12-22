const $ = (id) => document.getElementById(id);
const I18N = window.CtrlMateI18n;
const t = (key, vars) => (I18N ? I18N.t(key, vars) : key);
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

function applyLanguage(pref, resolved) {
  if (!I18N) return;
  I18N.setLang(I18N.resolveLang(pref, resolved));
  document.title = t('wizDocTitle');
  I18N.applyDom(document);
  if (pairInfo) renderQr();
}

function renderQr() {
  if (!pairInfo) return;
  $('qrBox').innerHTML = pairInfo.lanQrSvg || t('wizQrFailed');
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
    showToast(t('wizToastCopiedUrl'));
  }
};

document.querySelectorAll('[data-copy-target]').forEach((btn) => {
  btn.addEventListener('click', async () => {
    const targetId = btn.getAttribute('data-copy-target');
    const txt = $(targetId).textContent;
    if (txt) {
      await window.ctrlmateAPI.copyText(txt);
      showToast(t('wizToastCopied'));
    }
  });
});

$('wizFirewallBtn').onclick = async () => {
  try {
    await window.ctrlmateAPI.addFirewallRule();
    showToast(t('wizToastFwReq'));
  } catch (err) {
    showToast(t('toastActionFailed', { msg: err.message }));
  }
};

$('copyFwBtn').onclick = async () => {
  const txt = $('fwCmdText').textContent;
  if (txt) {
    await window.ctrlmateAPI.copyText(txt);
    showToast(t('wizToastCopiedFw'));
  }
};

$('closeBtn').onclick = () => window.ctrlmateAPI.hideWindow();
window.ctrlmateAPI.onSettingsChanged((s) => {
  applyTheme(s.theme);
  applyLanguage(s.language || 'system', s.resolvedLanguage);
  if (s.isStoreBuild && $('wizFirewallBtn')) $('wizFirewallBtn').style.display = 'none';
});
window.ctrlmateAPI.onStatusSync(() => {
  window.ctrlmateAPI.getPairingInfo().then(renderPairInfo).catch(() => {});
});
if (window.__TAURI__ && window.__TAURI__.event && window.__TAURI__.event.listen) {
  window.__TAURI__.event.listen('ctrlmate:wizardRefresh', () => {
    window.ctrlmateAPI.getPairingInfo().then(renderPairInfo).catch(() => {});
  });
}

async function init() {
  applyLanguage('system');
  try {
    const s = await window.ctrlmateAPI.getSettings();
    applyTheme(s.theme);
    applyLanguage(s.language || 'system', s.resolvedLanguage);
    if (s.isStoreBuild && $('wizFirewallBtn')) $('wizFirewallBtn').style.display = 'none';
  } catch {}
  try {
    const info = await window.ctrlmateAPI.getPairingInfo();
    renderPairInfo(info);
  } catch {}
}

init();
