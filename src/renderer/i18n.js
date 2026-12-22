(function () {
  const STRINGS = {
    zh: {
      // Titlebar & common
      switchLangTooltip: '切换语言 / Switch Language',
      switchThemeTooltip: '切换深色/浅色主题',
      minimizeTooltip: '最小化',
      hideTrayTooltip: '隐藏到系统托盘',
      closeTooltip: '关闭',
      langToggleText: 'EN',

      // Update banner
      updateFoundTitle: '发现新版本',
      updateFoundVer: '发现新版本 v{ver}',
      updateClickSub: '点击立即在线更新',
      updateDownloadSub: '将自动下载 {name} 并覆盖安装',
      updateFallbackSub: '点击立即更新或打开 GitHub Releases 下载',
      btnUpdateNow: '立即更新',
      btnUpdating: '更新中…',
      btnDownloading: '下载 {pct}%',
      btnBrowser: '浏览器',
      btnCheckUpdate: '检查更新',
      btnCheckingUpdate: '检查中…',
      toastCheckFailed: '检查更新失败',
      toastCheckFailedMsg: '检查更新失败：{msg}',
      toastFoundUpdate: '发现新版本 v{ver}',
      toastUpToDate: '当前已是最新版本',
      toastUpdateDone: '更新完成',
      toastUpdateFailed: '更新失败',
      toastUpdateFailedMsg: '更新失败：{msg}',

      // Hero card
      heroSub: 'iPhone 零 App 无感剪贴板 & 传图伴侣',
      lanReady: '● 局域网就绪',
      lanOffline: '局域网异常',
      lanFetching: '正在获取局域网地址...',
      lanNotRunning: '未启动',
      btnCopyAddr: '复制地址',
      btnPairIphone: '📱 配对 iPhone（扫码 / 快捷指令）',
      btnTestPopup: '测试弹窗',
      btnTestPopupTitle: '预览右下角磨砂接收弹窗',

      // Tabs
      tabHistory: '流转历史',
      tabSettings: '偏好设置',

      // Dropzone & History
      dropzoneTitle: '点击选择图片或任意文件，或直接拖到这里',
      dropzoneHtml: '📤 <b>点击选择</b> 或 <b>拖入图片 / 任意文件</b> 发给 iPhone（也可直接 <span class="code-chip">Ctrl+C</span> 复制）',
      recentTransfers: '最近跨设备流转',
      btnSimImage: '模拟收图',
      btnClear: '清空',
      emptyHistoryHtml: '还没有流转记录。<br />点击上方「配对 iPhone」，用手机扫码即可开始零 App 传图与剪贴板同步！',
      chLan: '局域网',
      chLocal: '本机剪贴板',
      batchPhotos: '{n} 张照片',
      batchFiles: '{n} 个文件',
      dragOutHint: '按住拖出',
      dragImgTitle: '按住鼠标直接拖入微信 / PPT / Figma / 文件夹',
      dragFileTitle: '按住鼠标直接拖入微信 / 飞书 / 桌面 / 文件夹',
      defaultImgName: '图片',
      defaultFileName: '文件',
      defaultMime: '通用文件',
      btnCopyImg: '复制图片',
      btnCopyFile: '复制文件',
      btnCopyText: '复制文本',
      btnPushPhone: '发给手机',
      btnOcr: '提取文字',
      btnOcrRunning: '识别中...',
      btnOpen: '打开',
      btnReveal: '目录',
      btnDelete: '删除',
      btnCopyOtp: '🔑 复制验证码 {code}',
      btnOpenUrl: '↗ 打开链接',

      // Toasts
      toastCopiedClip: '✓ 已写入 Windows 剪贴板，直接 Ctrl+V',
      toastCopiedOtp: '✓ 已复制验证码',
      toastPushedPhone: '✓ 已推给手机！扫码页将自动弹出，或点快捷指令直接粘贴',
      toastOcrDone: '✓ 已识别 {n} 行文字并自动复制',
      toastOcrEmpty: '图片中未检测到文字',
      toastOcrFailed: 'OCR 识别失败',
      toastActionFailed: '操作失败: {msg}',
      toastStagedCount: '✓ 已发送 {n} 项到手机！扫码页会自动弹出，或点快捷指令拉取',
      toastStageFailed: '发送失败：{msg}',
      toastStageDefaultErr: '文件无法读取或超过 150 MB 限制',
      toastPickFailed: '选择图片失败: {msg}',
      toastDropPathFailed: '未能读取拖入文件路径，请尝试点击此区域选择图片',
      toastCopiedLan: '✓ 已复制局域网地址',
      toastCleared: '已清空流转历史',
      toastNetSwitched: '✓ 已切换到 {url}',
      toastNetFailed: '切换失败: {msg}',
      toastFirewallReq: '已弹出管理员授权，同意后即可放行局域网端口',
      toastTokenRegen: '✓ 已重置安全 Token，请重新扫码配对',

      // Settings tab
      cardCore: '核心行为',
      setLangLabel: '界面语言',
      setLangDesc: '默认自动跟随 Windows 系统语言，也可手动切换中英文',
      langSystem: '跟随系统',
      langZh: '简体中文',
      langEn: 'English',
      setAutoCopyLabel: '收到内容自动写入剪贴板',
      setAutoCopyDesc: '手机发来文字或图片后，直接按 Ctrl+V 即可粘贴',
      setAutoSyncPcLabel: '自动监听电脑剪贴板（PC → iPhone）',
      setAutoSyncPcDesc: '电脑按 Ctrl+C 复制文字或截图后，手机一键即可拉取',
      setShowPopupLabel: '收到内容弹出右下角苹果风卡片',
      setShowPopupDesc: '支持预览、鼠标直接拖出原图与离线 OCR 提取文字',
      setAutoOcrLabel: '收到图片自动运行离线 OCR',
      setAutoOcrDesc: '调用 Windows 原生中英识别引擎自动提取图中文字',
      setStartupLabel: '开机自启动',
      setStartupDesc: '随 Windows 启动静默驻留系统托盘',
      setAutoUpdateLabel: '启动时自动检查更新',
      setAutoUpdateDesc: '自动检测 GitHub Releases 新版本（支持国内镜像加速）',

      cardLan: '局域网与安全',
      nicLabel: '优先使用的本机局域网网卡（自动过滤虚拟机/代理网卡）',
      nicAuto: '自动选择（当前：{ip}）',
      nicUnknown: '未知',
      nicVirtual: ' [虚拟网卡]',
      portLabel: '局域网监听端口',
      btnApplyNet: '应用网络',
      btnFirewall: '🛡️ 一键放行防火墙端口',
      btnOpenCache: '📂 打开缓存目录',
      btnRegenToken: '重置配对安全 Token',

      // About
      cardAbout: '关于',
      aboutAuthorKey: '作者',
      aboutVersionKey: '当前版本',
      aboutSisterKey: '姊妹应用',
      footerTpl: 'CtrlMate · v{ver} · Author: {author} · 快捷键 Ctrl+Alt+D',

      // Popup window
      popupDocTitle: 'CtrlMate 通知',
      popFromIphone: '来自 iPhone',
      popImgTitle: '收到 iPhone 图片 ({fmt}{count})',
      popFileTitle: '收到 iPhone 文件 ({ext}{count})',
      popTextTitle: '收到 iPhone 剪贴板',
      popBatchPhotos: ' · 共 {n} 张',
      popBatchFiles: ' · 共 {n} 个',
      popCopiedClip: '✓ 已写入剪贴板 · 可直接 Ctrl+V',
      popSavedCache: '✓ 已保存到本地缓存',
      popSavedFiles: '✓ 已保存到本地文件目录',
      popSyncedHistory: '✓ 已同步到流转历史',
      popDragImgPill: '🖐 按住直接拖出图片',
      popDragFileHint: '{size} · 🖐 按住可直接拖出文件',
      popOpenFile: '打开文件',
      popOpenFolder: '打开目录',
      popOcrDoneStatus: '✓ OCR 已复制 {n} 行文字',
      popOcrDoneBtn: '已复制文字 ✓',
      popOcrEmptyStatus: '未识别到文字',
      popOcrEmptyBtn: '无文字',
      popOcrFailBtn: '识别失败',
      popCopyAgain: '重新复制',
      popOtpCopiedStatus: '✓ 已单独复制验证码 {code}',
      popRecopiedStatus: '✓ 已重新写入剪贴板',

      // Wizard window
      wizDocTitle: 'CtrlMate · 配对 iPhone',
      wizHeader: '配对 iPhone（零 App 安装）',
      wizTabQr: '1. 扫码即用',
      wizTabShortcuts: '2. 快捷指令无感',
      wizTabTroubleshoot: '3. 防火墙与排障',
      wizQrTitle: '用 iPhone 相机扫码，无需装任何 App',
      wizQrDesc: '扫码打开内置苹果风页面：可立即测试局域网连通性、多图原画直传，或一键复制电脑剪贴板。',
      wizQrLoading: '加载二维码中...',
      wizQrFailed: '无法生成二维码',
      wizCopyUrl: '复制链接',
      wizQrTip: '💡 提示：在 iPhone Safari 打开后点击「分享 → 添加到主屏幕」，即可像原生 App 一样一秒启动。',
      wizCfgTitle: '📋 你的专属连接参数（点击一键复制）',
      wizCopy: '复制',
      wizCopyToken: '复制 Token',
      wizSc1Title: '<span class="step-num">1</span>快捷指令 A：「同步剪贴板」（单键双向无感）',
      wizSc1Desc: '在 iPhone「快捷指令」新建指令，仅需 <b>3 步动作</b>，再添加到 <b>控制中心 / 操作按钮（Action Button）</b>：<br />① 添加动作：<span class="code-chip">获取剪贴板</span><br />② 添加动作：<span class="code-chip">获取 URL 内容</span> → 粘贴上方 <b>LAN 同步接口</b>，方法选 <span class="code-chip">POST</span>，请求体选 <span class="code-chip">文件</span> 并填入上一步的「剪贴板」（Header 可留空，URL 已带 Token）<br />③ 添加动作：<span class="code-chip">如果 [URL 内容] 有任何值</span> → <span class="code-chip">拷贝到剪贴板</span><br />✨ <b>智能判定</b>：手机刚复制了内容 → 自动发到电脑 Ctrl+V；电脑刚复制了内容 → 自动拉回 iPhone 剪贴板！',
      wizSc2Title: '<span class="step-num">2</span>快捷指令 B：「传图 / 传文件到电脑」（系统分享菜单）',
      wizSc2Desc: '新建指令，点底部 <span class="code-chip">ⓘ</span> 打开「在共享表单中显示」，接收类型勾选「图像、媒体、文件」：<br />① 添加动作：<span class="code-chip">重复每一位 [快捷指令输入]</span><br />② 循环内添加：<span class="code-chip">获取 URL 内容</span> → 粘贴上方 <b>LAN 传图/传文件接口</b>，方法选 <span class="code-chip">POST</span>，请求体选 <span class="code-chip">表单</span> → 添加字段名 <span class="code-chip">file</span>，类型选「文件」，值选 <span class="code-chip">重复项目</span><br />③ 完成后，在 iPhone 截屏、相册多选或「文件」App 里选 PDF/ZIP/视频 → 点「分享 → 传到电脑」，自动写入 Windows Ctrl+V！',
      wizFwTitle: '<span class="step-num">1</span>Windows 防火墙放行局域网端口',
      wizFwDesc: '如果手机扫码一直转圈打不开，90% 是 Windows Defender 防火墙拦截了入站连接。点击下方按钮自动添加放行规则：',
      wizFwBtn: '🛡️ 一键放行 CtrlMate 局域网端口',
      wizCopyCmd: '复制命令',
      wizIosTitle: '<span class="step-num">2</span>iPhone 首次运行快捷指令的「无弹窗」设置',
      wizIosDesc: '• 首次运行快捷指令弹出「允许访问本地网络 / 允许粘贴」时，请选择 <b>始终允许</b>，之后永久静默无弹窗。<br />• 确保 iPhone <span class="code-chip">设置 → 隐私与安全性 → 本地网络 → 快捷指令</span> 已开启。<br />• 确保 iPhone 与电脑连接在同一局域网（同一 Wi-Fi / 路由器）下。',
      wizToastCopiedUrl: '✓ 已复制扫码链接',
      wizToastCopied: '✓ 已复制到剪贴板',
      wizToastFwReq: '已请求管理员权限放行防火墙端口',
      wizToastCopiedFw: '✓ 已复制防火墙命令',
    },

    en: {
      // Titlebar & common
      switchLangTooltip: 'Switch Language / 切换语言',
      switchThemeTooltip: 'Toggle Light / Dark Theme',
      minimizeTooltip: 'Minimize',
      hideTrayTooltip: 'Hide to System Tray',
      closeTooltip: 'Close',
      langToggleText: '中',

      // Update banner
      updateFoundTitle: 'Update Available',
      updateFoundVer: 'New Version v{ver} Available',
      updateClickSub: 'Click to update online now',
      updateDownloadSub: 'Will download {name} and install automatically',
      updateFallbackSub: 'Click Update Now or open GitHub Releases',
      btnUpdateNow: 'Update Now',
      btnUpdating: 'Updating…',
      btnDownloading: 'Downloading {pct}%',
      btnBrowser: 'Browser',
      btnCheckUpdate: 'Check Updates',
      btnCheckingUpdate: 'Checking…',
      toastCheckFailed: 'Update check failed',
      toastCheckFailedMsg: 'Update check failed: {msg}',
      toastFoundUpdate: 'Found new version v{ver}',
      toastUpToDate: 'You are on the latest version',
      toastUpdateDone: 'Update completed',
      toastUpdateFailed: 'Update failed',
      toastUpdateFailedMsg: 'Update failed: {msg}',

      // Hero card
      heroSub: 'Zero-App iPhone × Windows Clipboard & Photo Companion',
      lanReady: '● LAN Ready',
      lanOffline: 'LAN Offline',
      lanFetching: 'Detecting local LAN address...',
      lanNotRunning: 'Not running',
      btnCopyAddr: 'Copy URL',
      btnPairIphone: '📱 Pair iPhone (QR / Shortcuts)',
      btnTestPopup: 'Test Popup',
      btnTestPopupTitle: 'Preview floating frosted popup card',

      // Tabs
      tabHistory: 'History',
      tabSettings: 'Preferences',

      // Dropzone & History
      dropzoneTitle: 'Click to pick photos or any files, or drop them here',
      dropzoneHtml: '📤 <b>Click</b> or <b>Drop photos / any files</b> to send to iPhone (or press <span class="code-chip">Ctrl+C</span>)',
      recentTransfers: 'Recent Transfers',
      btnSimImage: 'Test Photo',
      btnClear: 'Clear',
      emptyHistoryHtml: 'No transfers yet.<br />Click "Pair iPhone" above and scan the QR code to start zero-app photo & clipboard sync!',
      chLan: 'LAN',
      chLocal: 'PC Clipboard',
      batchPhotos: '{n} Photos',
      batchFiles: '{n} Files',
      dragOutHint: 'Drag Out',
      dragImgTitle: 'Hold and drag directly into WeChat / PPT / Figma / Folder',
      dragFileTitle: 'Hold and drag directly into chat apps / Desktop / Folder',
      defaultImgName: 'Image',
      defaultFileName: 'File',
      defaultMime: 'File',
      btnCopyImg: 'Copy Image',
      btnCopyFile: 'Copy File',
      btnCopyText: 'Copy Text',
      btnPushPhone: 'Send to Phone',
      btnOcr: 'OCR Text',
      btnOcrRunning: 'Scanning...',
      btnOpen: 'Open',
      btnReveal: 'Folder',
      btnDelete: 'Delete',
      btnCopyOtp: '🔑 Copy Code {code}',
      btnOpenUrl: '↗ Open Link',

      // Toasts
      toastCopiedClip: '✓ Copied to Windows clipboard — press Ctrl+V',
      toastCopiedOtp: '✓ Verification code copied',
      toastPushedPhone: '✓ Sent to phone! Open the QR page or run Shortcuts to pull',
      toastOcrDone: '✓ Extracted {n} line(s) and copied to clipboard',
      toastOcrEmpty: 'No text detected in image',
      toastOcrFailed: 'OCR failed',
      toastActionFailed: 'Action failed: {msg}',
      toastStagedCount: '✓ Sent {n} item(s) to phone! Pull from mobile page or Shortcuts',
      toastStageFailed: 'Send failed: {msg}',
      toastStageDefaultErr: 'File unreadable or exceeds 150 MB limit',
      toastPickFailed: 'Failed to pick files: {msg}',
      toastDropPathFailed: 'Could not read dropped path — try clicking to pick files',
      toastCopiedLan: '✓ Copied LAN URL',
      toastCleared: 'Transfer history cleared',
      toastNetSwitched: '✓ Switched to {url}',
      toastNetFailed: 'Switch failed: {msg}',
      toastFirewallReq: 'Admin prompt shown — approve to allow LAN port through Firewall',
      toastTokenRegen: '✓ Security token reset — please scan QR to pair again',

      // Settings tab
      cardCore: 'General',
      setLangLabel: 'Language',
      setLangDesc: 'Follows Windows system language by default, or switch manually',
      langSystem: 'Follow System',
      langZh: '简体中文',
      langEn: 'English',
      setAutoCopyLabel: 'Auto-copy incoming items to clipboard',
      setAutoCopyDesc: 'Press Ctrl+V right away after receiving text or photos from iPhone',
      setAutoSyncPcLabel: 'Watch PC clipboard (PC → iPhone)',
      setAutoSyncPcDesc: 'Copy text or screenshots with Ctrl+C and pull them on iPhone',
      setShowPopupLabel: 'Show floating frosted popup on receive',
      setShowPopupDesc: 'Preview incoming items, drag files out directly, or run offline OCR',
      setAutoOcrLabel: 'Auto-run offline OCR on incoming photos',
      setAutoOcrDesc: 'Extract English & Chinese text locally via Windows WinRT OCR',
      setStartupLabel: 'Launch at Windows startup',
      setStartupDesc: 'Start silently in the system tray when Windows boots',
      setAutoUpdateLabel: 'Check for updates on startup',
      setAutoUpdateDesc: 'Automatically check GitHub Releases for new versions',

      cardLan: 'LAN & Security',
      nicLabel: 'Preferred LAN adapter (virtual & proxy adapters auto-filtered)',
      nicAuto: 'Auto Select (Current: {ip})',
      nicUnknown: 'Unknown',
      nicVirtual: ' [Virtual]',
      portLabel: 'LAN Listening Port',
      btnApplyNet: 'Apply',
      btnFirewall: '🛡️ Allow Firewall Port',
      btnOpenCache: '📂 Cache Folder',
      btnRegenToken: 'Reset Pairing Security Token',

      // About
      cardAbout: 'About',
      aboutAuthorKey: 'Author',
      aboutVersionKey: 'Version',
      aboutSisterKey: 'Sister App',
      footerTpl: 'CtrlMate · v{ver} · Author: {author} · Hotkey Ctrl+Alt+D',

      // Popup window
      popupDocTitle: 'CtrlMate Notification',
      popFromIphone: 'From iPhone',
      popImgTitle: 'Photo from iPhone ({fmt}{count})',
      popFileTitle: 'File from iPhone ({ext}{count})',
      popTextTitle: 'Clipboard from iPhone',
      popBatchPhotos: ' · {n} photos',
      popBatchFiles: ' · {n} files',
      popCopiedClip: '✓ Copied to clipboard · Press Ctrl+V',
      popSavedCache: '✓ Saved to local cache',
      popSavedFiles: '✓ Saved to local files folder',
      popSyncedHistory: '✓ Synced to transfer history',
      popDragImgPill: '🖐 Drag image out',
      popDragFileHint: '{size} · 🖐 Hold to drag file out',
      popOpenFile: 'Open File',
      popOpenFolder: 'Show in Folder',
      popOcrDoneStatus: '✓ OCR copied {n} line(s)',
      popOcrDoneBtn: 'Copied Text ✓',
      popOcrEmptyStatus: 'No text detected',
      popOcrEmptyBtn: 'No Text',
      popOcrFailBtn: 'OCR Failed',
      popCopyAgain: 'Copy Again',
      popOtpCopiedStatus: '✓ Copied verification code {code}',
      popRecopiedStatus: '✓ Copied to clipboard again',

      // Wizard window
      wizDocTitle: 'CtrlMate · Pair iPhone',
      wizHeader: 'Pair iPhone (Zero App Needed)',
      wizTabQr: '1. Scan QR',
      wizTabShortcuts: '2. Apple Shortcuts',
      wizTabTroubleshoot: '3. Firewall & Tips',
      wizQrTitle: 'Scan with iPhone Camera — No App Required',
      wizQrDesc: 'Opens the built-in Apple-style web companion to test LAN connectivity, upload full-res photos, or copy PC clipboard.',
      wizQrLoading: 'Generating QR code...',
      wizQrFailed: 'Failed to generate QR code',
      wizCopyUrl: 'Copy Link',
      wizQrTip: '💡 Tip: In iPhone Safari, tap Share → Add to Home Screen to launch like a native app in one tap.',
      wizCfgTitle: '📋 Your Connection Endpoints (Click to Copy)',
      wizCopy: 'Copy',
      wizCopyToken: 'Copy Token',
      wizSc1Title: '<span class="step-num">1</span>Shortcut A: "Sync Clipboard" (One-Tap Two-Way)',
      wizSc1Desc: 'Create a <b>3-action</b> shortcut in Apple Shortcuts and pin it to <b>Control Center / Action Button</b>:<br />① Add action: <span class="code-chip">Get Clipboard</span><br />② Add action: <span class="code-chip">Get Contents of URL</span> → Paste the <b>LAN Sync URL</b> above, set Method to <span class="code-chip">POST</span>, Request Body to <span class="code-chip">File</span> with Clipboard from step 1 (Token is already in URL)<br />③ Add action: <span class="code-chip">If [Contents of URL] has any value</span> → <span class="code-chip">Copy to Clipboard</span><br />✨ <b>Smart Direction</b>: Copied on iPhone → pushes to PC Ctrl+V; copied on PC → pulls to iPhone!',
      wizSc2Title: '<span class="step-num">2</span>Shortcut B: "Send Photo / File to PC" (Share Sheet)',
      wizSc2Desc: 'Create a shortcut, tap <span class="code-chip">ⓘ</span> and enable "Show in Share Sheet" for Images, Media, and Files:<br />① Add action: <span class="code-chip">Repeat with Each [Shortcut Input]</span><br />② Inside loop, add: <span class="code-chip">Get Contents of URL</span> → Paste the <b>LAN Upload URL</b> above, Method <span class="code-chip">POST</span>, Body <span class="code-chip">Form</span> → add field <span class="code-chip">file</span> of type File = <span class="code-chip">Repeat Item</span><br />③ Now share screenshots, photos, PDFs, ZIPs, or videos straight into Windows Ctrl+V!',
      wizFwTitle: '<span class="step-num">1</span>Allow LAN Port in Windows Firewall',
      wizFwDesc: 'If scanning the QR code keeps loading on iPhone, Windows Defender Firewall is usually blocking inbound LAN traffic. Click below to add an allow rule:',
      wizFwBtn: '🛡️ Allow CtrlMate LAN Port',
      wizCopyCmd: 'Copy Command',
      wizIosTitle: '<span class="step-num">2</span>Silent First-Run Tips on iPhone',
      wizIosDesc: '• When iOS asks to allow Local Network or Paste on first run, choose <b>Always Allow</b> for silent future runs.<br />• Verify <span class="code-chip">Settings → Privacy & Security → Local Network → Shortcuts</span> is enabled.<br />• Make sure your iPhone and Windows PC are on the same Wi-Fi / hotspot network.',
      wizToastCopiedUrl: '✓ Copied pairing link',
      wizToastCopied: '✓ Copied to clipboard',
      wizToastFwReq: 'Admin prompt shown to allow firewall port',
      wizToastCopiedFw: '✓ Copied firewall command',
    },
  };

  let currentLang = (navigator.language || '').toLowerCase().startsWith('zh') ? 'zh' : 'en';

  function resolveLang(pref, resolvedFromBackend) {
    if (pref === 'zh' || pref === 'en') return pref;
    if (resolvedFromBackend === 'zh' || resolvedFromBackend === 'en') return resolvedFromBackend;
    return (navigator.language || '').toLowerCase().startsWith('zh') ? 'zh' : 'en';
  }

  function setLang(lang) {
    currentLang = lang === 'en' ? 'en' : 'zh';
    document.documentElement.setAttribute('lang', currentLang === 'en' ? 'en' : 'zh-CN');
    return currentLang;
  }

  function getLang() {
    return currentLang;
  }

  function t(key, vars) {
    const dict = STRINGS[currentLang] || STRINGS.zh;
    let str = dict[key] !== undefined ? dict[key] : (STRINGS.zh[key] || key);
    if (vars) {
      Object.keys(vars).forEach((k) => {
        str = str.replace(new RegExp(`\\{${k}\\}`, 'g'), String(vars[k]));
      });
    }
    return str;
  }

  function applyDom(root) {
    const scope = root || document;
    scope.querySelectorAll('[data-i18n]').forEach((el) => {
      el.textContent = t(el.getAttribute('data-i18n'));
    });
    scope.querySelectorAll('[data-i18n-html]').forEach((el) => {
      el.innerHTML = t(el.getAttribute('data-i18n-html'));
    });
    scope.querySelectorAll('[data-i18n-title]').forEach((el) => {
      el.setAttribute('title', t(el.getAttribute('data-i18n-title')));
    });
    scope.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
      el.setAttribute('placeholder', t(el.getAttribute('data-i18n-placeholder')));
    });
  }

  window.CtrlMateI18n = {
    resolveLang,
    setLang,
    getLang,
    t,
    applyDom,
  };
})();
