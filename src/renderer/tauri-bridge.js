// Tauri 2 adapter implementing the exact window.ctrlmateAPI contract
// so dashboard.js, popup.js, and wizard.js run unmodified without Electron.
(function () {
  if (window.ctrlmateAPI || !window.__TAURI__) return;

  const { invoke } = window.__TAURI__.core;
  const { listen } = window.__TAURI__.event;

  function makeListener(eventName) {
    return (cb) => {
      let unlistenFn = null;
      let cancelled = false;
      listen(eventName, (ev) => cb(ev.payload)).then((fn) => {
        if (cancelled) fn();
        else unlistenFn = fn;
      });
      return () => {
        cancelled = true;
        if (unlistenFn) unlistenFn();
      };
    };
  }

  window.ctrlmateAPI = {
    getPathForFile: (file) => (file && file.path) || '',
    pickImageFiles: () => invoke('app_pick_image_files'),
    getStatus: () => invoke('bridge_get_status'),
    getPairingInfo: () => invoke('bridge_get_pairing_info'),
    saveBridgeConfig: (patch) => invoke('bridge_set_config', { patch: patch || {} }),
    regenerateToken: () => invoke('bridge_regenerate_token'),
    addFirewallRule: () => invoke('bridge_add_firewall_rule'),
    copyItem: (id) => invoke('bridge_copy_item', { id }),
    copyText: (text) => invoke('bridge_copy_text', { text }),
    ocrItem: (params) => invoke('bridge_ocr_item', { params: params || {} }),
    stagePcFile: (filePath) => invoke('bridge_stage_pc_file', { filePath }),
    deleteHistoryItem: (id) => invoke('bridge_delete_history_item', { id }),
    clearHistory: () => invoke('bridge_clear_history'),
    simulateToast: (mode = 'text') => invoke('bridge_simulate_toast', { mode }),

    getSettings: () => invoke('app_get_settings'),
    saveSettings: (patch) => invoke('app_save_settings', { patch: patch || {} }),
    checkUpdate: (repoOverride) => invoke('app_check_update', { repoOverride: repoOverride || null }),
    installUpdate: (updateInfo) => invoke('app_install_update', { updateInfo: updateInfo || null }),
    openExternal: (url) => invoke('app_open_external', { url }),
    openFile: (filePath) => invoke('app_open_file', { filePath }),
    showInFolder: (filePath) => invoke('app_show_in_folder', { filePath }),
    openCacheFolder: (dirPath) => invoke('app_open_cache_folder', { dirPath }),
    openWizard: () => invoke('app_open_wizard'),
    openDashboard: () => invoke('app_open_dashboard'),
    closePopup: () => invoke('app_close_popup'),
    pausePopupTimer: (paused) => invoke('app_pause_popup_timer', { paused: Boolean(paused) }),
    hideWindow: () => invoke('app_hide_window'),
    minimizeWindow: () => invoke('app_minimize_window'),
    quitApp: () => invoke('app_quit'),

    // Native Windows OS file drag-out via Rust drag crate (Win32 DoDragDrop)
    startDrag: (filePath) => {
      invoke('app_start_drag', { filePath }).catch(() => {});
    },

    // Native Tauri 2 OS drag-drop into window (provides absolute file paths)
    onNativeFileDrop: (cb) => {
      const winApi = window.__TAURI__.webviewWindow && window.__TAURI__.webviewWindow.getCurrentWebviewWindow
        ? window.__TAURI__.webviewWindow.getCurrentWebviewWindow()
        : null;
      if (winApi && typeof winApi.onDragDropEvent === 'function') {
        let unlistenFn = null;
        let cancelled = false;
        winApi.onDragDropEvent((ev) => {
          const p = ev && ev.payload;
          if (!p) return;
          if (p.type === 'over' || p.type === 'enter') cb({ type: 'hover', paths: p.paths || [] });
          else if (p.type === 'drop') cb({ type: 'drop', paths: p.paths || [] });
          else cb({ type: 'leave', paths: [] });
        }).then((fn) => {
          if (cancelled) fn();
          else unlistenFn = fn;
        });
        return () => {
          cancelled = true;
          if (unlistenFn) unlistenFn();
        };
      }
      return () => {};
    },

    onClipboardItem: makeListener('ctrlmate:item'),
    onPopupData: makeListener('popup:data'),
    onSettingsChanged: makeListener('app:settingsChanged'),
    onStatusSync: makeListener('ctrlmate:statusSync'),
    onUpdateStatus: makeListener('app:updateStatus'),
    onUpdateProgress: makeListener('app:updateProgress'),
  };
})();
