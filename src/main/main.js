const { app, BrowserWindow, Tray, Menu, ipcMain, screen, shell, nativeImage, globalShortcut, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const { NativeBridge } = require('./bridge');
const { getAppIconPath, createTrayIcon, createDragBadgeIcon } = require('./trayIcon');
const { checkForUpdates, downloadAndInstallUpdate } = require('./updater');
const pkg = require('../../package.json');

const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const SETTINGS_PATH = path.join(app.getPath('userData'), 'ctrlmate-settings.json');

function isMsixPackage() {
  if (process.windowsStore) return true;
  const exePath = String(process.execPath || '').toLowerCase();
  if (exePath.includes('\\windowsapps\\')) return true;
  return false;
}

const IS_STORE_BUILD = isMsixPackage();

const DEFAULT_SETTINGS = {
  theme: 'light',
  showPopupOnReceive: true,
  popupAutoHideSec: 9,
  launchAtStartup: false,
  autoCheckUpdate: true,
  githubRepo: 'harri8807/CtrlMate',
  globalHotkey: 'CommandOrControl+Alt+D',
};

let latestUpdateInfo = null;

let settings = { ...DEFAULT_SETTINGS };
let tray = null;
let dashboardWin = null;
let popupWin = null;
let wizardWin = null;
let bridge = null;
let isQuitting = false;
let latestState = null;
let popupHideTimer = null;
let popupPaused = false;

function loadSettings() {
  try {
    if (fs.existsSync(SETTINGS_PATH)) {
      settings = { ...DEFAULT_SETTINGS, ...JSON.parse(fs.readFileSync(SETTINGS_PATH, 'utf-8')) };
    }
  } catch {
    settings = { ...DEFAULT_SETTINGS };
  }
}

function getEnrichedSettings() {
  return {
    ...settings,
    appVersion: pkg.version || app.getVersion(),
    author: (pkg.author && pkg.author.name) || 'o_mesut',
    authorUrl: (pkg.author && pkg.author.url) || 'https://x.com/o_mesut_',
    latestUpdate: latestUpdateInfo,
    isStoreBuild: IS_STORE_BUILD,
  };
}

function saveSettings(patch = {}) {
  settings = { ...settings, ...patch };
  try {
    fs.writeFileSync(SETTINGS_PATH, JSON.stringify(settings, null, 2), 'utf-8');
  } catch {}

  if ('launchAtStartup' in patch && app.isPackaged) {
    try {
      app.setLoginItemSettings({ openAtLogin: Boolean(settings.launchAtStartup) });
    } catch {}
  }

  broadcast('app:settingsChanged', getEnrichedSettings());
  updateTrayMenu();
  return getEnrichedSettings();
}

function broadcast(channel, payload) {
  [dashboardWin, popupWin, wizardWin].forEach((win) => {
    if (win && !win.isDestroyed()) {
      win.webContents.send(channel, payload);
    }
  });
}

function createDashboardWindow() {
  if (dashboardWin && !dashboardWin.isDestroyed()) {
    dashboardWin.show();
    dashboardWin.focus();
    return;
  }

  dashboardWin = new BrowserWindow({
    width: 460,
    height: 700,
    minWidth: 420,
    minHeight: 580,
    icon: getAppIconPath(),
    frame: false,
    transparent: true,
    resizable: true,
    show: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  dashboardWin.loadFile(path.join(PROJECT_ROOT, 'src', 'renderer', 'dashboard.html'));
  dashboardWin.once('ready-to-show', () => dashboardWin.show());
  dashboardWin.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      dashboardWin.hide();
    }
  });
}

function createPopupWindow() {
  if (popupWin && !popupWin.isDestroyed()) return popupWin;

  const { workArea } = screen.getPrimaryDisplay();
  const width = 372;
  const height = 276;
  const x = Math.round(workArea.x + workArea.width - width - 20);
  const y = Math.round(workArea.y + workArea.height - height - 20);

  popupWin = new BrowserWindow({
    width,
    height,
    x,
    y,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    show: false,
    focusable: true,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  popupWin.setAlwaysOnTop(true, 'floating');
  popupWin.loadFile(path.join(PROJECT_ROOT, 'src', 'renderer', 'popup.html'));
  return popupWin;
}

function schedulePopupHide() {
  if (popupHideTimer) clearTimeout(popupHideTimer);
  if (popupPaused) return;
  const hideMs = Math.max(4, settings.popupAutoHideSec || 9) * 1000;
  popupHideTimer = setTimeout(() => {
    if (!popupPaused && popupWin && !popupWin.isDestroyed()) {
      popupWin.hide();
    }
  }, hideMs);
}

function showPopupWithItem(item) {
  const win = createPopupWindow();
  const { workArea } = screen.getPrimaryDisplay();
  const width = 372;
  const height = item && item.kind === 'image' ? 304 : 210;
  win.setBounds({
    x: Math.round(workArea.x + workArea.width - width - 20),
    y: Math.round(workArea.y + workArea.height - height - 20),
    width,
    height,
  });

  popupPaused = false;
  const sendData = () => {
    if (!win.isDestroyed()) {
      win.webContents.send('popup:data', { item });
      win.setAlwaysOnTop(true, 'screen-saver');
      win.showInactive();
      win.moveTop();
    }
  };

  if (win.webContents.isLoading()) {
    win.webContents.once('did-finish-load', sendData);
  } else {
    sendData();
  }
  schedulePopupHide();
}

function createWizardWindow() {
  if (wizardWin && !wizardWin.isDestroyed()) {
    wizardWin.show();
    wizardWin.focus();
    return;
  }

  wizardWin = new BrowserWindow({
    width: 520,
    height: 670,
    icon: getAppIconPath(),
    frame: false,
    transparent: true,
    resizable: false,
    show: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  wizardWin.loadFile(path.join(PROJECT_ROOT, 'src', 'renderer', 'wizard.html'));
  wizardWin.once('ready-to-show', () => wizardWin.show());
  wizardWin.on('closed', () => {
    wizardWin = null;
  });
}

function updateTrayMenu() {
  if (!tray) return;
  const lanOnline = Boolean(latestState && latestState.lanRunning);
  const relayOnline = Boolean(latestState && latestState.relayStatus && latestState.relayStatus.connected);
  tray.setImage(createTrayIcon(lanOnline, relayOnline));

  const lanLine = latestState
    ? `局域网：${latestState.lanUrl || '未启动'}`
    : 'CtrlMate 正在启动...';
  const relayLine = relayOnline
    ? '跨网中继：已连接（公司 Wi-Fi / 5G 可用）'
    : latestState && latestState.relayEnabled
      ? '跨网中继：连接中...'
      : '跨网中继：未启用';

  tray.setToolTip(`CtrlMate\n${lanLine}\n${relayLine}`);

  const template = [
    { label: lanLine, enabled: false },
    { label: relayLine, enabled: false },
    { type: 'separator' },
    { label: '打开 CtrlMate 控制中心', click: () => createDashboardWindow() },
    { label: '配对 iPhone（扫码 / 快捷指令）', click: () => createWizardWindow() },
    {
      label: '预览收到内容浮窗',
      click: async () => {
        try {
          await bridge.call('simulate_toast', { mode: 'text' });
        } catch {}
      },
    },
    { type: 'separator' },
    {
      label: '收到内容自动弹出右下角浮窗',
      type: 'checkbox',
      checked: settings.showPopupOnReceive,
      click: (item) => saveSettings({ showPopupOnReceive: item.checked }),
    },
    { type: 'separator' },
    {
      label: '退出 CtrlMate',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ];
  tray.setContextMenu(Menu.buildFromTemplate(template));
}

function setupTray() {
  tray = new Tray(createTrayIcon(true, false));
  tray.setToolTip('CtrlMate');
  tray.on('click', () => {
    if (dashboardWin && !dashboardWin.isDestroyed() && dashboardWin.isVisible()) {
      dashboardWin.hide();
    } else {
      createDashboardWindow();
    }
  });
  updateTrayMenu();
}

function setupBridge() {
  bridge = new NativeBridge(PROJECT_ROOT);

  bridge.on('ready', async (payload) => {
    if (payload && payload.state) {
      latestState = payload.state;
      updateTrayMenu();
      broadcast('ctrlmate:statusSync', latestState);
    }
    try {
      const full = await bridge.call('get_status');
      latestState = full;
      updateTrayMenu();
      broadcast('ctrlmate:statusSync', full);
    } catch {}
  });

  bridge.on('clipboard_item', (payload) => {
    if (!payload || !payload.item) return;
    broadcast('ctrlmate:item', payload);
    if (payload.showPopup && settings.showPopupOnReceive) {
      showPopupWithItem(payload.item);
    }
  });

  bridge.on('relay_status', (st) => {
    if (latestState) {
      latestState.relayStatus = st;
      latestState.relayEnabled = Boolean(st && st.enabled);
    }
    updateTrayMenu();
    broadcast('ctrlmate:relayStatus', st);
  });

  bridge.start();
}

function setupIPC() {
  ipcMain.handle('bridge:getStatus', async () => {
    const st = await bridge.call('get_status');
    latestState = st;
    updateTrayMenu();
    return st;
  });

  ipcMain.handle('bridge:getPairingInfo', async () => {
    return bridge.call('get_pairing_info');
  });

  ipcMain.handle('bridge:setConfig', async (_e, patch) => {
    const st = await bridge.call('set_config', patch || {});
    latestState = { ...(latestState || {}), ...st };
    updateTrayMenu();
    broadcast('ctrlmate:statusSync', latestState);
    return st;
  });

  ipcMain.handle('bridge:regenerateToken', async (_e, opts) => {
    const st = await bridge.call('regenerate_token', opts || {});
    latestState = { ...(latestState || {}), ...st };
    updateTrayMenu();
    broadcast('ctrlmate:statusSync', latestState);
    return st;
  });

  ipcMain.handle('bridge:testRelay', async (_e, opts) => {
    return bridge.call('test_relay', opts || {}, 15000);
  });

  ipcMain.handle('bridge:addFirewallRule', async () => {
    return bridge.call('add_firewall_rule', {});
  });

  ipcMain.handle('bridge:copyItem', async (_e, id) => {
    return bridge.call('copy_item', { id });
  });

  ipcMain.handle('bridge:copyText', async (_e, text) => {
    return bridge.call('copy_text', { text });
  });

  ipcMain.handle('bridge:ocrItem', async (_e, params) => {
    return bridge.call('ocr_item', params || {}, 25000);
  });

  ipcMain.handle('bridge:stagePcFile', async (_e, filePath) => {
    return bridge.call('stage_pc_file', { filePath }, 20000);
  });

  ipcMain.handle('bridge:deleteHistoryItem', async (_e, id) => {
    return bridge.call('delete_history_item', { id });
  });

  ipcMain.handle('bridge:clearHistory', async () => {
    return bridge.call('clear_history', {});
  });

  ipcMain.handle('bridge:simulateToast', async (_e, mode = 'text') => {
    return bridge.call('simulate_toast', { mode });
  });

  ipcMain.handle('app:getSettings', () => getEnrichedSettings());
  ipcMain.handle('app:saveSettings', (_e, patch) => saveSettings(patch));
  ipcMain.handle('app:checkUpdate', async (_e, repoOverride) => {
    if (IS_STORE_BUILD) {
      return {
        ok: false,
        storeManaged: true,
        error: 'Microsoft Store 版本由应用商店自动更新',
      };
    }
    const repo = repoOverride || settings.githubRepo || 'harri8807/CtrlMate';
    const res = await checkForUpdates({
      repo,
      currentVersion: pkg.version || app.getVersion(),
    });
    if (res.ok) {
      latestUpdateInfo = res;
      broadcast('app:updateStatus', res);
    }
    return res;
  });
  ipcMain.handle('app:installUpdate', async (_e, updateInfo) => {
    if (IS_STORE_BUILD) {
      return {
        ok: false,
        storeManaged: true,
        error: 'Microsoft Store 版本由应用商店自动更新',
      };
    }
    const info = updateInfo || latestUpdateInfo;
    const res = await downloadAndInstallUpdate(info, PROJECT_ROOT, (progress) => {
      broadcast('app:updateProgress', progress);
    });
    if (res && res.ok && res.shouldQuit) {
      setTimeout(() => {
        isQuitting = true;
        if (bridge) bridge.stop();
        app.quit();
      }, 600);
    }
    return res;
  });
  ipcMain.handle('app:openExternal', (_e, url) => {
    if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
      return shell.openExternal(url);
    }
    return null;
  });
  ipcMain.handle('app:showInFolder', (_e, filePath) => {
    if (filePath && fs.existsSync(filePath)) {
      shell.showItemInFolder(filePath);
    }
  });
  ipcMain.handle('app:openCacheFolder', (_e, dirPath) => {
    if (dirPath && fs.existsSync(dirPath)) {
      shell.openPath(dirPath);
    }
  });
  ipcMain.handle('app:openFile', (_e, filePath) => {
    if (filePath && fs.existsSync(filePath)) {
      return shell.openPath(filePath);
    }
    return null;
  });
  ipcMain.handle('app:pickImageFiles', async () => {
    const res = await dialog.showOpenDialog(dashboardWin || undefined, {
      title: '选择要发送到 iPhone 的图片或文件',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: '所有文件', extensions: ['*'] },
        { name: '图片文件', extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'heic', 'heif', 'gif'] },
        { name: '文档与压缩包', extensions: ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'zip', 'rar', '7z', 'txt', 'md'] },
      ],
    });
    if (res.canceled) return [];
    return res.filePaths || [];
  });
  ipcMain.handle('app:openWizard', () => createWizardWindow());
  ipcMain.handle('app:openDashboard', () => createDashboardWindow());
  ipcMain.handle('app:closePopup', () => {
    if (popupHideTimer) clearTimeout(popupHideTimer);
    if (popupWin && !popupWin.isDestroyed()) popupWin.hide();
  });
  ipcMain.handle('app:pausePopupTimer', (_e, paused) => {
    popupPaused = Boolean(paused);
    if (popupPaused) {
      if (popupHideTimer) clearTimeout(popupHideTimer);
    } else {
      schedulePopupHide();
    }
  });
  ipcMain.handle('app:hideWindow', (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    if (win && !win.isDestroyed()) win.hide();
  });
  ipcMain.handle('app:minimizeWindow', (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    if (win && !win.isDestroyed()) win.minimize();
  });
  ipcMain.handle('app:quit', () => {
    isQuitting = true;
    app.quit();
  });

  // Native OS file drag-out from any image card or toast popup!
  ipcMain.on('app:startDrag', (event, filePath) => {
    if (!filePath || !fs.existsSync(filePath)) return;
    let icon = createDragBadgeIcon();
    try {
      const thumb = nativeImage.createFromPath(filePath);
      if (!thumb.isEmpty()) {
        icon = thumb.resize({ width: 72 });
      }
    } catch {}
    try {
      event.sender.startDrag({
        file: filePath,
        icon,
      });
    } catch {}
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => createDashboardWindow());

  app.whenReady().then(() => {
    loadSettings();
    setupIPC();
    setupBridge();
    setupTray();
    createDashboardWindow();
    createPopupWindow();

    try {
      globalShortcut.register(settings.globalHotkey || 'CommandOrControl+Alt+D', () => {
        if (dashboardWin && !dashboardWin.isDestroyed() && dashboardWin.isVisible()) {
          dashboardWin.hide();
        } else {
          createDashboardWindow();
        }
      });
    } catch {}

    // Silent auto-check for GitHub Releases 8s after launch (disabled in Microsoft Store / MSIX builds)
    if (!IS_STORE_BUILD && settings.autoCheckUpdate) {
      setTimeout(async () => {
        try {
          const res = await checkForUpdates({
            repo: settings.githubRepo || 'harri8807/CtrlMate',
            currentVersion: pkg.version || app.getVersion(),
          });
          if (res.ok) {
            latestUpdateInfo = res;
            broadcast('app:updateStatus', res);
          }
        } catch {}
      }, 8000);
    }
  });

  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
  });

  app.on('before-quit', () => {
    isQuitting = true;
    if (bridge) bridge.stop();
  });

  app.on('window-all-closed', (e) => {
    e.preventDefault();
  });
}
