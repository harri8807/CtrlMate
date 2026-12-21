const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('ctrlmateAPI', {
  getPathForFile: (file) => {
    try {
      return webUtils.getPathForFile(file);
    } catch {
      return (file && file.path) || '';
    }
  },
  pickImageFiles: () => ipcRenderer.invoke('app:pickImageFiles'),
  getStatus: () => ipcRenderer.invoke('bridge:getStatus'),
  getPairingInfo: () => ipcRenderer.invoke('bridge:getPairingInfo'),
  saveBridgeConfig: (patch) => ipcRenderer.invoke('bridge:setConfig', patch),
  regenerateToken: (opts) => ipcRenderer.invoke('bridge:regenerateToken', opts),
  testRelay: (opts) => ipcRenderer.invoke('bridge:testRelay', opts),
  addFirewallRule: () => ipcRenderer.invoke('bridge:addFirewallRule'),
  copyItem: (id) => ipcRenderer.invoke('bridge:copyItem', id),
  copyText: (text) => ipcRenderer.invoke('bridge:copyText', text),
  ocrItem: (params) => ipcRenderer.invoke('bridge:ocrItem', params),
  stagePcFile: (filePath) => ipcRenderer.invoke('bridge:stagePcFile', filePath),
  deleteHistoryItem: (id) => ipcRenderer.invoke('bridge:deleteHistoryItem', id),
  clearHistory: () => ipcRenderer.invoke('bridge:clearHistory'),
  simulateToast: (mode) => ipcRenderer.invoke('bridge:simulateToast', mode),

  getSettings: () => ipcRenderer.invoke('app:getSettings'),
  saveSettings: (patch) => ipcRenderer.invoke('app:saveSettings', patch),
  checkUpdate: (repo) => ipcRenderer.invoke('app:checkUpdate', repo),
  installUpdate: (info) => ipcRenderer.invoke('app:installUpdate', info),
  openExternal: (url) => ipcRenderer.invoke('app:openExternal', url),
  openFile: (filePath) => ipcRenderer.invoke('app:openFile', filePath),
  showInFolder: (filePath) => ipcRenderer.invoke('app:showInFolder', filePath),
  openCacheFolder: (dirPath) => ipcRenderer.invoke('app:openCacheFolder', dirPath),
  openWizard: () => ipcRenderer.invoke('app:openWizard'),
  openDashboard: () => ipcRenderer.invoke('app:openDashboard'),
  closePopup: () => ipcRenderer.invoke('app:closePopup'),
  pausePopupTimer: (paused) => ipcRenderer.invoke('app:pausePopupTimer', paused),
  hideWindow: () => ipcRenderer.invoke('app:hideWindow'),
  minimizeWindow: () => ipcRenderer.invoke('app:minimizeWindow'),
  quitApp: () => ipcRenderer.invoke('app:quit'),

  // Native Windows file drag-out from frosted toast card or history thumbnail
  startDrag: (filePath) => ipcRenderer.send('app:startDrag', filePath),

  onClipboardItem: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on('ctrlmate:item', handler);
    return () => ipcRenderer.removeListener('ctrlmate:item', handler);
  },
  onPopupData: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on('popup:data', handler);
    return () => ipcRenderer.removeListener('popup:data', handler);
  },
  onRelayStatus: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on('ctrlmate:relayStatus', handler);
    return () => ipcRenderer.removeListener('ctrlmate:relayStatus', handler);
  },
  onSettingsChanged: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on('app:settingsChanged', handler);
    return () => ipcRenderer.removeListener('app:settingsChanged', handler);
  },
  onStatusSync: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on('ctrlmate:statusSync', handler);
    return () => ipcRenderer.removeListener('ctrlmate:statusSync', handler);
  },
  onUpdateStatus: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on('app:updateStatus', handler);
    return () => ipcRenderer.removeListener('app:updateStatus', handler);
  },
  onUpdateProgress: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on('app:updateProgress', handler);
    return () => ipcRenderer.removeListener('app:updateProgress', handler);
  },
});
