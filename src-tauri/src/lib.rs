mod image_pipeline;
mod lan_server;
mod mobile_web;
mod net_helper;
mod service;
mod state;
mod updater;
mod win_clipboard;
mod win_ocr;

use lan_server::LanServerHandle;
use serde_json::{json, Value};
use service::{make_initial_state, AppEventHooks, CtrlMateService};
use state::{is_msix_package, now_secs, resolve_lang, APP_VERSION};
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;
use tauri::image::Image as TauriImage;
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{
    AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, Position, Size, State,
    WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent,
};
use tauri_plugin_autostart::ManagerExt as AutostartExt;
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
use tauri_plugin_opener::OpenerExt;
use uuid::Uuid;

const TRAY_ONLINE_PNG: &[u8] = include_bytes!("../../src/assets/tray-online.png");
const TRAY_OFFLINE_PNG: &[u8] = include_bytes!("../../src/assets/tray-offline.png");
const APP_ICON_PNG: &[u8] = include_bytes!("../../src/assets/icon.png");

struct Runtime {
    svc: Arc<CtrlMateService>,
    lan: Arc<LanServerHandle>,
}

fn load_tray_icon(online: bool) -> Option<TauriImage<'static>> {
    let bytes = if online {
        TRAY_ONLINE_PNG
    } else {
        TRAY_OFFLINE_PNG
    };
    TauriImage::from_bytes(bytes).ok()
}

fn show_or_focus_dashboard(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("dashboard") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
    }
}

fn open_or_focus_wizard(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("wizard") {
        let _ = win.unminimize();
        let _ = win.center();
        let _ = win.show();
        let _ = win.set_focus();
        let _ = app.emit_to("wizard", "ctrlmate:wizardRefresh", json!({}));
        return;
    }
    let app_clone = app.clone();
    tauri::async_runtime::spawn(async move {
        if let Ok(win) = WebviewWindowBuilder::new(
            &app_clone,
            "wizard",
            WebviewUrl::App("renderer/wizard.html".into()),
        )
        .title("CtrlMate · 配对 iPhone")
        .inner_size(520.0, 670.0)
        .resizable(false)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .center()
        .build()
        {
            let _ = win.show();
            let _ = win.set_focus();
        }
    });
}

fn ensure_popup_window(app: &AppHandle) -> Option<WebviewWindow> {
    if let Some(win) = app.get_webview_window("popup") {
        return Some(win);
    }
    WebviewWindowBuilder::new(app, "popup", WebviewUrl::App("renderer/popup.html".into()))
        .title("CtrlMate 通知")
        .inner_size(372.0, 276.0)
        .resizable(false)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .visible(false)
        .build()
        .ok()
}

fn schedule_popup_hide(app: AppHandle, svc: Arc<CtrlMateService>) {
    let (seq, hide_sec, paused) = {
        let mut st = svc.state.lock().unwrap();
        st.popup_seq = st.popup_seq.wrapping_add(1);
        (st.popup_seq, st.settings.popup_auto_hide_sec.max(4), st.popup_paused)
    };
    if paused {
        return;
    }
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_secs(hide_sec)).await;
        let should_hide = {
            let st = svc.state.lock().unwrap();
            !st.popup_paused && st.popup_seq == seq
        };
        if should_hide {
            if let Some(win) = app.get_webview_window("popup") {
                let _ = win.hide();
            }
        }
    });
}

fn show_popup_with_item(app: &AppHandle, svc: &Arc<CtrlMateService>, item: Value) {
    let Some(win) = ensure_popup_window(app) else {
        return;
    };
    let is_image = item.get("kind").and_then(|v| v.as_str()) == Some("image");
    let width: f64 = 372.0;
    let height: f64 = if is_image { 304.0 } else { 210.0 };

    if let Ok(Some(mon)) = win.primary_monitor() {
        let scale = mon.scale_factor();
        let wa = mon.work_area();
        let wa_x = wa.position.x as f64 / scale;
        let wa_y = wa.position.y as f64 / scale;
        let wa_w = wa.size.width as f64 / scale;
        let wa_h = wa.size.height as f64 / scale;
        let x = (wa_x + wa_w - width - 20.0).round();
        let y = (wa_y + wa_h - height - 20.0).round();
        let _ = win.set_size(Size::Logical(LogicalSize::new(width, height)));
        let _ = win.set_position(Position::Logical(LogicalPosition::new(x, y)));
    }

    {
        let mut st = svc.state.lock().unwrap();
        st.popup_paused = false;
    }

    let _ = app.emit_to("popup", "popup:data", json!({ "item": item }));
    let _ = win.show();
    schedule_popup_hide(app.clone(), svc.clone());
}

fn refresh_tray(app: &AppHandle, svc: &CtrlMateService) {
    let Some(tray) = app.tray_by_id("main-tray") else {
        return;
    };
    let st = svc.get_connection_state(false);
    let lan_online = st.get("lanRunning").and_then(|v| v.as_bool()).unwrap_or(false);

    if let Some(icon) = load_tray_icon(lan_online) {
        let _ = tray.set_icon(Some(icon));
    }

    let (show_popup_checked, is_en) = {
        let st_guard = svc.state.lock().unwrap();
        (
            st_guard.settings.show_popup_on_receive,
            resolve_lang(&st_guard.settings.language) == "en",
        )
    };
    let lan_url = st
        .get("lanUrl")
        .and_then(|v| v.as_str())
        .unwrap_or(if is_en { "Not running" } else { "未启动" });
    let lan_line = if is_en {
        format!("LAN: {lan_url}")
    } else {
        format!("局域网：{lan_url}")
    };
    let _ = tray.set_tooltip(Some(format!("CtrlMate\n{lan_line}")));

    if let Ok(menu) = build_tray_menu(app, &lan_line, show_popup_checked, is_en) {
        let _ = tray.set_menu(Some(menu));
    }
}

fn build_tray_menu(
    app: &AppHandle,
    lan_line: &str,
    show_popup_checked: bool,
    is_en: bool,
) -> tauri::Result<Menu<tauri::Wry>> {
    let i_lan = MenuItem::with_id(app, "info_lan", lan_line, false, None::<&str>)?;
    let sep1 = PredefinedMenuItem::separator(app)?;
    let open_dash = MenuItem::with_id(
        app,
        "open_dash",
        if is_en { "Open CtrlMate Dashboard" } else { "打开 CtrlMate 控制中心" },
        true,
        None::<&str>,
    )?;
    let open_wiz = MenuItem::with_id(
        app,
        "open_wiz",
        if is_en { "Pair iPhone (QR / Shortcuts)" } else { "配对 iPhone（扫码 / 快捷指令）" },
        true,
        None::<&str>,
    )?;
    let preview_pop = MenuItem::with_id(
        app,
        "preview_pop",
        if is_en { "Preview Floating Popup" } else { "预览收到内容浮窗" },
        true,
        None::<&str>,
    )?;
    let sep2 = PredefinedMenuItem::separator(app)?;
    let chk_popup = CheckMenuItem::with_id(
        app,
        "toggle_popup",
        if is_en { "Auto Popup on Receive" } else { "收到内容自动弹出右下角浮窗" },
        true,
        show_popup_checked,
        None::<&str>,
    )?;
    let sep3 = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(
        app,
        "quit",
        if is_en { "Quit CtrlMate" } else { "退出 CtrlMate" },
        true,
        None::<&str>,
    )?;

    Menu::with_items(
        app,
        &[
            &i_lan,
            &sep1,
            &open_dash,
            &open_wiz,
            &preview_pop,
            &sep2,
            &chk_popup,
            &sep3,
            &quit,
        ],
    )
}

// ==================== TAURI COMMANDS (1:1 WITH window.ctrlmateAPI) ====================

#[tauri::command]
fn bridge_get_status(rt: State<'_, Runtime>) -> Value {
    rt.svc.get_connection_state(true)
}

#[tauri::command]
fn bridge_get_pairing_info(rt: State<'_, Runtime>) -> Value {
    rt.svc.get_pairing_info()
}

#[tauri::command]
async fn bridge_set_config(
    app: AppHandle,
    rt: State<'_, Runtime>,
    patch: Value,
) -> Result<Value, String> {
    let (old_port, new_port, lan_running) = {
        let mut st = rt.svc.state.lock().unwrap();
        let old_p = st.config.port;
        if let Some(obj) = patch.as_object() {
            if let Some(v) = obj.get("port").and_then(|v| v.as_u64()) {
                st.config.port = v.clamp(1024, 65535) as u16;
            }
            if let Some(v) = obj.get("preferredIp").and_then(|v| v.as_str()) {
                st.config.preferred_ip = v.to_string();
            }
            if let Some(v) = obj.get("autoCopyIncoming").and_then(|v| v.as_bool()) {
                st.config.auto_copy_incoming = v;
            }
            if let Some(v) = obj.get("autoSyncPcClipboard").and_then(|v| v.as_bool()) {
                st.config.auto_sync_pc_clipboard = v;
            }
            if let Some(v) = obj.get("autoOcrOnImage").and_then(|v| v.as_bool()) {
                st.config.auto_ocr_on_image = v;
            }
        }
        st.save_config();
        (old_p, st.config.port, st.lan_running)
    };

    if new_port != old_port || !lan_running {
        let _ = rt.lan.start(rt.svc.clone(), new_port).await;
    }

    let full = rt.svc.get_connection_state(true);
    refresh_tray(&app, &rt.svc);
    let _ = app.emit("ctrlmate:statusSync", &full);
    Ok(full)
}

#[tauri::command]
fn bridge_regenerate_token(app: AppHandle, rt: State<'_, Runtime>) -> Value {
    let st = rt.svc.regenerate_token();
    refresh_tray(&app, &rt.svc);
    st
}

#[cfg(windows)]
fn query_msix_startup_enabled() -> Option<bool> {
    use windows::ApplicationModel::{StartupTask, StartupTaskState};
    use windows::core::HSTRING;
    let task = StartupTask::GetAsync(&HSTRING::from("CtrlMateStartup"))
        .ok()?
        .get()
        .ok()?;
    let st = task.State().ok()?;
    Some(st == StartupTaskState::Enabled || st == StartupTaskState::EnabledByPolicy)
}

#[cfg(windows)]
fn set_msix_startup_enabled(enable: bool) -> Option<bool> {
    use windows::ApplicationModel::{StartupTask, StartupTaskState};
    use windows::core::HSTRING;
    let task = StartupTask::GetAsync(&HSTRING::from("CtrlMateStartup"))
        .ok()?
        .get()
        .ok()?;
    if enable {
        let st = task.RequestEnableAsync().ok()?.get().ok()?;
        Some(st == StartupTaskState::Enabled || st == StartupTaskState::EnabledByPolicy)
    } else {
        let _ = task.Disable();
        Some(false)
    }
}

#[tauri::command]
fn bridge_add_firewall_rule(rt: State<'_, Runtime>) -> Value {
    if is_msix_package() {
        return json!({
            "ok": false,
            "storeManaged": true,
            "error": "Microsoft Store 版本已声明局域网通信权限，无需管理员提权；请在 Windows 安全提示中允许局域网访问。",
        });
    }
    let port = rt.svc.state.lock().unwrap().config.port;
    match net_helper::add_firewall_rule_elevated(port) {
        Ok(cmd) => json!({ "ok": true, "command": cmd }),
        Err(e) => json!({ "ok": false, "error": e }),
    }
}

#[tauri::command]
fn bridge_copy_item(rt: State<'_, Runtime>, id: String) -> Result<Value, String> {
    let target = {
        let st = rt.svc.state.lock().unwrap();
        st.history
            .iter()
            .find(|x| x.get("id").and_then(|v| v.as_str()) == Some(id.as_str()))
            .cloned()
    }
    .ok_or_else(|| "Item not found".to_string())?;

    let kind = target.get("kind").and_then(|v| v.as_str()).unwrap_or("");
    if kind == "text" {
        let txt = target.get("text").and_then(|v| v.as_str()).unwrap_or("");
        rt.svc.clipboard.set_text(txt)?;
    } else {
        let batch_paths: Vec<PathBuf> = target
            .get("batchFiles")
            .and_then(|v| v.as_array())
            .map(|arr| {
                arr.iter()
                    .filter_map(|x| x.get("filePath").and_then(|p| p.as_str()).map(PathBuf::from))
                    .collect()
            })
            .unwrap_or_default();
        if batch_paths.len() > 1 {
            rt.svc.clipboard.set_files(&batch_paths)?;
        } else {
            let fp = PathBuf::from(target.get("filePath").and_then(|v| v.as_str()).unwrap_or(""));
            if kind == "file" {
                rt.svc.clipboard.set_files(&[fp])?;
            } else {
                rt.svc.clipboard.set_image_file(&fp)?;
            }
        }
    }
    Ok(json!({ "ok": true }))
}

#[tauri::command]
fn bridge_copy_text(rt: State<'_, Runtime>, text: String) -> Result<Value, String> {
    rt.svc.clipboard.set_text(&text)?;
    Ok(json!({ "ok": true }))
}

#[tauri::command]
async fn bridge_ocr_item(rt: State<'_, Runtime>, params: Value) -> Result<Value, String> {
    let item_id = params.get("id").and_then(|v| v.as_str()).map(|s| s.to_string());
    let copy = params
        .get("copyToClipboard")
        .and_then(|v| v.as_bool())
        .unwrap_or(true);
    let mut fp = params
        .get("filePath")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    if fp.is_empty() {
        if let Some(ref id) = item_id {
            if let Some(p) = rt.svc.state.lock().unwrap().find_file_by_id(id) {
                fp = p.to_string_lossy().to_string();
            }
        }
    }
    let res = win_ocr::ocr_image_file(PathBuf::from(&fp)).await;
    if res.get("ok").and_then(|v| v.as_bool()).unwrap_or(false) {
        if let Some(text) = res.get("text").and_then(|v| v.as_str()) {
            if !text.is_empty() {
                if copy {
                    let _ = rt.svc.clipboard.set_text(text);
                }
                if let Some(ref id) = item_id {
                    let mut st = rt.svc.state.lock().unwrap();
                    for it in &mut st.history {
                        if it.get("id").and_then(|v| v.as_str()) == Some(id.as_str()) {
                            if let Some(m) = it.as_object_mut() {
                                m.insert("ocrText".into(), json!(text));
                            }
                            break;
                        }
                    }
                    st.save_history();
                }
            }
        }
    }
    Ok(res)
}

#[tauri::command]
async fn bridge_stage_pc_file(rt: State<'_, Runtime>, file_path: String) -> Result<Value, String> {
    rt.svc.stage_pc_file(PathBuf::from(file_path)).await
}

#[tauri::command]
fn bridge_delete_history_item(rt: State<'_, Runtime>, id: String) -> Value {
    let mut st = rt.svc.state.lock().unwrap();
    st.history
        .retain(|x| x.get("id").and_then(|v| v.as_str()) != Some(id.as_str()));
    st.save_history();
    json!({ "history": st.history })
}

#[tauri::command]
fn bridge_clear_history(rt: State<'_, Runtime>) -> Value {
    let mut st = rt.svc.state.lock().unwrap();
    st.history.clear();
    st.save_history();
    json!({ "history": [] })
}

#[tauri::command]
async fn bridge_simulate_toast(
    app: AppHandle,
    rt: State<'_, Runtime>,
    mode: Option<String>,
) -> Result<Value, String> {
    let mode = mode.unwrap_or_else(|| "text".to_string());
    if mode == "text" {
        let demo = json!({
            "id": format!("demo_{}", &Uuid::new_v4().simple().to_string()[..6]),
            "kind": "text",
            "text": "【CtrlMate】您的登录验证码是 849201，5 分钟内有效。https://github.com",
            "hash": "demo",
            "direction": "phone_to_pc",
            "channel": "lan",
            "copiedToClipboard": true,
            "ts": now_secs(),
            "otpCode": "849201",
            "firstUrl": "https://github.com",
            "charCount": 42,
            "simulated": true,
        });
        show_popup_with_item(&app, &rt.svc, demo.clone());
        return Ok(demo);
    }

    // Generate crisp demo PNG image
    let mut img = image::RgbImage::from_pixel(640, 400, image::Rgb([24, 30, 46]));
    for y in 32..368 {
        for x in 32..608 {
            img.put_pixel(x, y, image::Rgb([40, 52, 82]));
        }
    }
    let mut png_buf = Vec::new();
    image::DynamicImage::ImageRgb8(img)
        .write_to(&mut std::io::Cursor::new(&mut png_buf), image::ImageFormat::Png)
        .map_err(|e| e.to_string())?;
    rt.svc
        .handle_incoming_file(
            png_buf,
            "IMG_DEMO.PNG".to_string(),
            "image/png".to_string(),
            "lan",
            None,
            1,
            1,
        )
        .await
}

#[tauri::command]
fn app_get_settings(rt: State<'_, Runtime>) -> Value {
    rt.svc.state.lock().unwrap().enriched_settings()
}

#[tauri::command]
fn app_save_settings(app: AppHandle, rt: State<'_, Runtime>, patch: Value) -> Value {
    let mut startup_changed = None;
    {
        let mut st = rt.svc.state.lock().unwrap();
        if let Some(obj) = patch.as_object() {
            if let Some(v) = obj.get("theme").and_then(|v| v.as_str()) {
                st.settings.theme = v.to_string();
            }
            if let Some(v) = obj.get("showPopupOnReceive").and_then(|v| v.as_bool()) {
                st.settings.show_popup_on_receive = v;
            }
            if let Some(v) = obj.get("popupAutoHideSec").and_then(|v| v.as_u64()) {
                st.settings.popup_auto_hide_sec = v;
            }
            if let Some(v) = obj.get("launchAtStartup").and_then(|v| v.as_bool()) {
                st.settings.launch_at_startup = v;
                startup_changed = Some(v);
            }
            if let Some(v) = obj.get("autoCheckUpdate").and_then(|v| v.as_bool()) {
                st.settings.auto_check_update = v;
            }
            if let Some(v) = obj.get("language").and_then(|v| v.as_str()) {
                if matches!(v, "system" | "zh" | "en") {
                    st.settings.language = v.to_string();
                }
            }
        }
        st.save_settings();
    }

    if let Some(enable) = startup_changed {
        if is_msix_package() {
            #[cfg(windows)]
            {
                if let Some(actual) = set_msix_startup_enabled(enable) {
                    let mut st = rt.svc.state.lock().unwrap();
                    st.settings.launch_at_startup = actual;
                    st.save_settings();
                }
            }
        } else {
            let autolaunch = app.autolaunch();
            let _ = if enable {
                autolaunch.enable()
            } else {
                autolaunch.disable()
            };
        }
    }

    let final_enriched = rt.svc.state.lock().unwrap().enriched_settings();
    let _ = app.emit("app:settingsChanged", &final_enriched);
    refresh_tray(&app, &rt.svc);
    final_enriched
}

#[tauri::command]
async fn app_check_update(
    app: AppHandle,
    rt: State<'_, Runtime>,
    repo_override: Option<String>,
) -> Result<Value, String> {
    if is_msix_package() {
        return Ok(json!({
            "ok": false,
            "storeManaged": true,
            "error": "Microsoft Store 版本由应用商店自动更新",
        }));
    }
    let repo = repo_override
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| rt.svc.state.lock().unwrap().settings.github_repo.clone());
    let res = updater::check_for_updates(&repo, APP_VERSION).await;
    if res.get("ok").and_then(|v| v.as_bool()).unwrap_or(false) {
        rt.svc.state.lock().unwrap().latest_update = Some(res.clone());
        let _ = app.emit("app:updateStatus", &res);
    }
    Ok(res)
}

#[tauri::command]
async fn app_install_update(
    app: AppHandle,
    rt: State<'_, Runtime>,
    update_info: Option<Value>,
) -> Result<Value, String> {
    if is_msix_package() {
        return Ok(json!({
            "ok": false,
            "storeManaged": true,
            "error": "Microsoft Store 版本由应用商店自动更新",
        }));
    }
    let info = update_info
        .or_else(|| rt.svc.state.lock().unwrap().latest_update.clone())
        .unwrap_or_else(|| json!({}));

    let app_prog = app.clone();
    let res = updater::download_and_install_update(&info, move |p| {
        let _ = app_prog.emit("app:updateProgress", &p);
    })
    .await;

    if res.get("ok").and_then(|v| v.as_bool()).unwrap_or(false)
        && res.get("shouldQuit").and_then(|v| v.as_bool()).unwrap_or(false)
    {
        let app_exit = app.clone();
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(Duration::from_millis(600)).await;
            app_exit.exit(0);
        });
    }
    Ok(res)
}

#[tauri::command]
fn app_open_external(app: AppHandle, url: String) {
    if url.starts_with("http://") || url.starts_with("https://") {
        let _ = app.opener().open_url(url, None::<&str>);
    }
}

#[tauri::command]
fn app_show_in_folder(file_path: String) {
    let p = PathBuf::from(&file_path);
    if p.exists() {
        let _ = std::process::Command::new("explorer")
            .args(["/select,", &file_path])
            .spawn();
    }
}

#[tauri::command]
fn app_open_cache_folder(app: AppHandle, dir_path: String) {
    let p = PathBuf::from(&dir_path);
    if p.exists() {
        let _ = app.opener().open_path(dir_path, None::<&str>);
    }
}

#[tauri::command]
fn app_open_file(app: AppHandle, file_path: String) {
    let p = PathBuf::from(&file_path);
    if p.exists() {
        let _ = app.opener().open_path(file_path, None::<&str>);
    }
}

#[tauri::command]
async fn app_pick_image_files(app: AppHandle) -> Vec<String> {
    let (tx, rx) = tokio::sync::oneshot::channel();
    app.dialog()
        .file()
        .set_title("选择要发送到 iPhone 的图片或文件")
        .add_filter("所有文件", &["*"])
        .add_filter("图片文件", &["png", "jpg", "jpeg", "webp", "bmp", "heic", "heif", "gif"])
        .add_filter(
            "文档与压缩包",
            &["pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "zip", "rar", "7z", "txt", "md"],
        )
        .pick_files(move |files| {
            let paths = files
                .unwrap_or_default()
                .into_iter()
                .filter_map(|f| f.into_path().ok())
                .map(|p| p.to_string_lossy().to_string())
                .collect();
            let _ = tx.send(paths);
        });
    rx.await.unwrap_or_default()
}

#[tauri::command]
async fn app_open_wizard(app: AppHandle) -> Result<(), String> {
    open_or_focus_wizard(&app);
    Ok(())
}

#[tauri::command]
fn app_open_dashboard(app: AppHandle) {
    show_or_focus_dashboard(&app);
}

#[tauri::command]
fn app_close_popup(app: AppHandle, rt: State<'_, Runtime>) {
    {
        let mut st = rt.svc.state.lock().unwrap();
        st.popup_seq = st.popup_seq.wrapping_add(1);
    }
    if let Some(win) = app.get_webview_window("popup") {
        let _ = win.hide();
    }
}

#[tauri::command]
fn app_pause_popup_timer(app: AppHandle, rt: State<'_, Runtime>, paused: bool) {
    {
        let mut st = rt.svc.state.lock().unwrap();
        st.popup_paused = paused;
        if paused {
            st.popup_seq = st.popup_seq.wrapping_add(1);
        }
    }
    if !paused {
        schedule_popup_hide(app, rt.svc.clone());
    }
}

#[tauri::command]
fn app_hide_window(win: WebviewWindow) {
    let _ = win.hide();
}

#[tauri::command]
fn app_minimize_window(win: WebviewWindow) {
    let _ = win.minimize();
}

#[tauri::command]
fn app_quit(app: AppHandle) {
    app.exit(0);
}

#[tauri::command]
fn app_start_drag(win: WebviewWindow, file_path: String) {
    let p = PathBuf::from(&file_path);
    if !p.exists() {
        return;
    }
    let abs = std::fs::canonicalize(&p).unwrap_or(p);
    let item = drag::DragItem::Files(vec![abs.clone()]);
    let preview = if image_pipeline::is_image_file(&file_path, "") {
        drag::Image::File(abs)
    } else {
        drag::Image::Raw(APP_ICON_PNG.to_vec())
    };
    let _ = drag::start_drag(&win, item, preview, |_, _| {}, drag::Options::default());
}

// ==================== ENTRYPOINT ====================

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_or_focus_dashboard(app);
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _shortcut, event| {
                    if event.state == ShortcutState::Pressed {
                        if let Some(win) = app.get_webview_window("dashboard") {
                            if win.is_visible().unwrap_or(false) {
                                let _ = win.hide();
                            } else {
                                show_or_focus_dashboard(app);
                            }
                        }
                    }
                })
                .build(),
        )
        .setup(|app| {
            let app_handle = app.handle().clone();
            let state = make_initial_state();
            #[cfg(windows)]
            if is_msix_package() {
                if let Some(enabled) = query_msix_startup_enabled() {
                    state.lock().unwrap().settings.launch_at_startup = enabled;
                }
            }
            let cache_dir = state.lock().unwrap().cache_dir.clone();
            image_pipeline::prune_cache(&cache_dir, 7, 200);

            let lan = Arc::new(LanServerHandle::new());

            // Late-bound holder so hooks can call show_popup_with_item & refresh_tray
            let svc_slot: Arc<std::sync::Mutex<Option<Arc<CtrlMateService>>>> =
                Arc::new(std::sync::Mutex::new(None));

            let ah1 = app_handle.clone();
            let slot1 = svc_slot.clone();
            let ah3 = app_handle.clone();

            let hooks = Arc::new(AppEventHooks {
                on_clipboard_item: Arc::new(move |item, show_popup| {
                    let _ = ah1.emit("ctrlmate:item", json!({ "item": item, "showPopup": show_popup }));
                    if show_popup {
                        if let Some(svc) = slot1.lock().ok().and_then(|g| g.clone()) {
                            let enabled = svc.state.lock().unwrap().settings.show_popup_on_receive;
                            if enabled {
                                show_popup_with_item(&ah1, &svc, item);
                            }
                        }
                    }
                }),
                on_status_sync: Arc::new(move |full| {
                    let _ = ah3.emit("ctrlmate:statusSync", &full);
                }),
            });

            let svc = CtrlMateService::new(state.clone(), hooks);
            if let Ok(mut g) = svc_slot.lock() {
                *g = Some(svc.clone());
            }

            // Manage runtime state BEFORE showing any window so early IPC calls
            // from dashboard/wizard/popup never hit "state not managed".
            app.manage(Runtime {
                svc: svc.clone(),
                lan: lan.clone(),
            });

            // Build system tray
            let (init_show_popup, init_is_en) = {
                let st_g = state.lock().unwrap();
                (
                    st_g.settings.show_popup_on_receive,
                    resolve_lang(&st_g.settings.language) == "en",
                )
            };
            let init_menu = build_tray_menu(
                &app_handle,
                if init_is_en { "CtrlMate starting..." } else { "CtrlMate 正在启动..." },
                init_show_popup,
                init_is_en,
            )?;
            let tray_icon = load_tray_icon(true)
                .or_else(|| app.default_window_icon().cloned())
                .expect("tray icon");

            let svc_menu = svc.clone();
            TrayIconBuilder::with_id("main-tray")
                .icon(tray_icon)
                .tooltip("CtrlMate")
                .menu(&init_menu)
                .show_menu_on_left_click(false)
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        let app = tray.app_handle();
                        if let Some(win) = app.get_webview_window("dashboard") {
                            if win.is_visible().unwrap_or(false) {
                                let _ = win.hide();
                            } else {
                                show_or_focus_dashboard(app);
                            }
                        }
                    }
                })
                .on_menu_event(move |app, event| match event.id().as_ref() {
                    "open_dash" => show_or_focus_dashboard(app),
                    "open_wiz" => open_or_focus_wizard(app),
                    "preview_pop" => {
                        let demo = json!({
                            "id": format!("demo_{}", &Uuid::new_v4().simple().to_string()[..6]),
                            "kind": "text",
                            "text": "【CtrlMate】您的登录验证码是 849201，5 分钟内有效。https://github.com",
                            "direction": "phone_to_pc",
                            "channel": "lan",
                            "copiedToClipboard": true,
                            "ts": now_secs(),
                            "otpCode": "849201",
                            "firstUrl": "https://github.com",
                            "simulated": true,
                        });
                        show_popup_with_item(app, &svc_menu, demo);
                    }
                    "toggle_popup" => {
                        let enriched = {
                            let mut st = svc_menu.state.lock().unwrap();
                            st.settings.show_popup_on_receive = !st.settings.show_popup_on_receive;
                            st.save_settings();
                            st.enriched_settings()
                        };
                        let _ = app.emit("app:settingsChanged", &enriched);
                        refresh_tray(app, &svc_menu);
                    }
                    "quit" => app.exit(0),
                    _ => {}
                })
                .build(app)?;

            // Intercept dashboard & wizard close -> hide instead of destroying WebView2
            if let Some(dash) = app.get_webview_window("dashboard") {
                let dash_clone = dash.clone();
                dash.on_window_event(move |ev| {
                    if let WindowEvent::CloseRequested { api, .. } = ev {
                        api.prevent_close();
                        let _ = dash_clone.hide();
                    }
                });
                let _ = dash.show();
            }
            if let Some(wiz) = app.get_webview_window("wizard") {
                let wiz_clone = wiz.clone();
                wiz.on_window_event(move |ev| {
                    if let WindowEvent::CloseRequested { api, .. } = ev {
                        api.prevent_close();
                        let _ = wiz_clone.hide();
                    }
                });
            }

            // Ensure hidden popup window exists
            let _ = ensure_popup_window(&app_handle);

            // Register global hotkey (default Ctrl+Alt+D)
            let hotkey = state.lock().unwrap().settings.global_hotkey.clone();
            let _ = app.global_shortcut().register(hotkey.as_str());

            // Start native Win32 clipboard watcher
            let svc_clip = svc.clone();
            win_clipboard::start_clipboard_watcher(svc.clipboard.clone(), move |snap| {
                svc_clip.on_pc_clipboard_change(snap);
            });

            // Start LAN axum server + silent update check
            let svc_boot = svc.clone();
            let lan_boot = lan.clone();
            let app_boot = app_handle.clone();
            tauri::async_runtime::spawn(async move {
                let port = svc_boot.state.lock().unwrap().config.port;
                let _ = lan_boot.start(svc_boot.clone(), port).await;
                let full = svc_boot.get_connection_state(true);
                let enriched = svc_boot.state.lock().unwrap().enriched_settings();
                refresh_tray(&app_boot, &svc_boot);
                let _ = app_boot.emit("app:settingsChanged", &enriched);
                let _ = app_boot.emit("ctrlmate:statusSync", &full);

                // Silent update check 8s after launch
                let (auto_upd, repo) = {
                    let st = svc_boot.state.lock().unwrap();
                    (st.settings.auto_check_update, st.settings.github_repo.clone())
                };
                if !is_msix_package() && auto_upd {
                    tokio::time::sleep(Duration::from_secs(8)).await;
                    let res = updater::check_for_updates(&repo, APP_VERSION).await;
                    if res.get("ok").and_then(|v| v.as_bool()).unwrap_or(false) {
                        svc_boot.state.lock().unwrap().latest_update = Some(res.clone());
                        let _ = app_boot.emit("app:updateStatus", &res);
                    }
                }
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            bridge_get_status,
            bridge_get_pairing_info,
            bridge_set_config,
            bridge_regenerate_token,
            bridge_add_firewall_rule,
            bridge_copy_item,
            bridge_copy_text,
            bridge_ocr_item,
            bridge_stage_pc_file,
            bridge_delete_history_item,
            bridge_clear_history,
            bridge_simulate_toast,
            app_get_settings,
            app_save_settings,
            app_check_update,
            app_install_update,
            app_open_external,
            app_show_in_folder,
            app_open_cache_folder,
            app_open_file,
            app_pick_image_files,
            app_open_wizard,
            app_open_dashboard,
            app_close_popup,
            app_pause_popup_timer,
            app_hide_window,
            app_minimize_window,
            app_quit,
            app_start_drag,
        ])
        .run(tauri::generate_context!())
        .expect("error while running CtrlMate");
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::Path;

    #[test]
    fn test_net_discovery_and_qr() {
        let ip = net_helper::get_best_lan_ip("");
        assert!(!ip.is_empty());
        let qr = net_helper::make_qr_svg(&format!("http://{ip}:38421/m?token=abc"));
        assert!(qr.contains("<svg") && qr.contains("</svg>"));
        println!("NET OK: ip={ip}, qr_len={}", qr.len());
    }

    #[test]
    fn test_image_pipeline_png_and_heic() {
        let tmp = std::env::temp_dir().join(format!("ctrlmate_test_{}", Uuid::new_v4().simple()));
        let _ = std::fs::create_dir_all(&tmp);

        // 1. Test JPEG -> PNG + thumbnail + CF_DIB
        let im = image::RgbImage::from_pixel(320, 200, image::Rgb([10, 132, 255]));
        let mut jbuf = Vec::new();
        image::DynamicImage::ImageRgb8(im)
            .write_to(&mut std::io::Cursor::new(&mut jbuf), image::ImageFormat::Jpeg)
            .unwrap();
        let info = image_pipeline::process_image_bytes(&jbuf, "IMG_TEST.JPG", &tmp).unwrap();
        assert_eq!(info["originalFormat"], "JPEG");
        assert_eq!(info["convertedToPng"], true);
        assert_eq!(info["width"], 320);
        assert_eq!(info["height"], 200);
        let dib = image_pipeline::make_dib_bytes(Path::new(info["filePath"].as_str().unwrap())).unwrap();
        assert!(dib.len() > 100);
        println!("JPEG->PNG->DIB OK: dib={} bytes", dib.len());

        // 2. Test real HEIC file if available in scratch
        let heic_sample = Path::new(r"C:\Users\shanhua.huang\.gemini\antigravity\brain\74bf6680-f0e5-43f5-8bb0-e2e8da6a8401\scratch\sample.heic");
        if heic_sample.exists() {
            let raw = std::fs::read(heic_sample).unwrap();
            let hinfo = image_pipeline::process_image_bytes(&raw, "IMG_IPHONE.HEIC", &tmp).unwrap();
            assert_eq!(hinfo["originalFormat"], "HEIC");
            assert_eq!(hinfo["convertedToPng"], true);
            assert_eq!(hinfo["width"], 320);
            assert_eq!(hinfo["height"], 200);
            println!("PURE-RUST HEIC->PNG OK: {}x{}", hinfo["width"], hinfo["height"]);
        }

        let _ = std::fs::remove_dir_all(&tmp);
    }

    #[tokio::test]
    async fn test_winrt_offline_ocr() {
        // Use our real sample photo with Chinese + English text if present
        let sample = Path::new(r"C:\Users\shanhua.huang\.gemini\antigravity\brain\74bf6680-f0e5-43f5-8bb0-e2e8da6a8401\scratch\real_sample_photo.png");
        if sample.exists() {
            let res = win_ocr::ocr_image_file(sample.to_path_buf()).await;
            println!("WINRT OCR RES: {res}");
            assert_eq!(res["ok"], true);
            let txt = res["text"].as_str().unwrap_or("");
            assert!(txt.contains("Ctrl") || txt.contains("Mate") || txt.contains("0.1.0"));
        }
    }

    #[tokio::test]
    async fn test_axum_lan_server_end_to_end() {
        let tmp = std::env::temp_dir().join(format!("ctrlmate_lan_{}", Uuid::new_v4().simple()));
        let mut core = state::CoreState::load();
        core.data_dir = tmp.clone();
        core.cache_dir = tmp.join("cache");
        core.files_dir = tmp.join("files");
        core.config.auto_copy_incoming = false;
        core.config.token = "rust_test_tok_999".to_string();
        core.history.clear();

        let shared = Arc::new(std::sync::Mutex::new(core));
        let hooks = Arc::new(AppEventHooks {
            on_clipboard_item: Arc::new(|_, _| {}),
            on_status_sync: Arc::new(|_| {}),
        });
        let svc = CtrlMateService::new(shared, hooks);
        let lan = LanServerHandle::new();
        let port = 48929u16;
        lan.start(svc.clone(), port).await.unwrap();

        let client = reqwest::Client::new();
        let base = format!("http://127.0.0.1:{port}");

        // 1. Unauthenticated Apple Touch Icon (iOS Home Screen)
        let r_ico = client.get(format!("{base}/apple-touch-icon.png")).send().await.unwrap();
        assert_eq!(r_ico.status(), 200);
        let ico_bytes = r_ico.bytes().await.unwrap();
        assert!(ico_bytes.starts_with(b"\x89PNG"));

        // 2. Ping
        let ping: Value = client.get(format!("{base}/api/ping")).send().await.unwrap().json().await.unwrap();
        assert_eq!(ping["app"], "CtrlMate");

        // 3. Unauthorized 401
        let r_unauth = client.get(format!("{base}/api/pull?token=bad")).send().await.unwrap();
        assert_eq!(r_unauth.status(), 401);

        // 4. Mobile page
        let html = client.get(format!("{base}/m?token=rust_test_tok_999")).send().await.unwrap().text().await.unwrap();
        assert!(html.contains("CtrlMate") && html.contains("/apple-touch-icon.png"));

        // 5. Push text with OTP & URL
        let r_push: Value = client
            .post(format!("{base}/api/push/text?token=rust_test_tok_999"))
            .json(&json!({ "text": "验证码 654321，https://ctrlmate.app" }))
            .send()
            .await
            .unwrap()
            .json()
            .await
            .unwrap();
        assert_eq!(r_push["ok"], true);
        assert_eq!(r_push["item"]["otpCode"], "654321");
        assert_eq!(r_push["item"]["firstUrl"], "https://ctrlmate.app");

        // 6. Smart sync pull
        let pulled = client
            .post(format!("{base}/api/sync?raw=1&token=rust_test_tok_999"))
            .body("验证码 654321，https://ctrlmate.app")
            .send()
            .await
            .unwrap()
            .text()
            .await
            .unwrap();
        assert!(!pulled.contains("error"));

        // 7. Multipart generic file upload with Chinese filename & download verification
        let pdf_bytes = b"%PDF-1.4 CtrlMate LAN file test".to_vec();
        let part = reqwest::multipart::Part::bytes(pdf_bytes.clone())
            .file_name("项目方案.pdf")
            .mime_str("application/pdf")
            .unwrap();
        let form = reqwest::multipart::Form::new().part("file", part);
        let r_pdf: Value = client
            .post(format!("{base}/api/push/file?token=rust_test_tok_999"))
            .multipart(form)
            .send()
            .await
            .unwrap()
            .json()
            .await
            .unwrap();
        assert_eq!(r_pdf["ok"], true);
        assert_eq!(r_pdf["item"]["kind"], "file");
        assert_eq!(r_pdf["item"]["ext"], "PDF");
        let pdf_id = r_pdf["item"]["id"].as_str().unwrap();

        let r_dl = client
            .get(format!("{base}/api/file/{pdf_id}?download=1&token=rust_test_tok_999"))
            .send()
            .await
            .unwrap();
        assert_eq!(r_dl.status(), 200);
        assert_eq!(r_dl.bytes().await.unwrap().as_ref(), pdf_bytes.as_slice());

        lan.stop();
        let _ = std::fs::remove_dir_all(&tmp);
        println!("ALL RUST END-TO-END TESTS PASSED!");
    }
}
