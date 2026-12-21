use crate::image_pipeline;
use crate::net_helper;
use crate::state::{
    extract_smart_meta, generate_token, now_secs, BatchBuffer, CoreState, SharedState, APP_VERSION,
    MAX_HISTORY,
};
use crate::win_clipboard::{sha256_hex, ClipboardController, ClipboardSnapshot};
use crate::win_ocr;
use serde_json::{json, Value};
use std::fs;
use std::path::PathBuf;
use std::sync::Arc;
use uuid::Uuid;

pub struct AppEventHooks {
    pub on_clipboard_item: Arc<dyn Fn(Value, bool) + Send + Sync>,
    pub on_status_sync: Arc<dyn Fn(Value) + Send + Sync>,
}

#[derive(Clone)]
pub struct CtrlMateService {
    pub state: SharedState,
    pub clipboard: Arc<ClipboardController>,
    pub hooks: Arc<AppEventHooks>,
}

impl CtrlMateService {
    pub fn new(state: SharedState, hooks: Arc<AppEventHooks>) -> Arc<Self> {
        Arc::new(Self {
            state,
            clipboard: Arc::new(ClipboardController::new()),
            hooks,
        })
    }

    pub fn get_connection_state(&self, include_history: bool) -> Value {
        let candidates = net_helper::list_lan_candidates(false);
        let st = self.state.lock().unwrap();
        let lan_ip = net_helper::get_best_lan_ip(&st.config.preferred_ip);
        let port = st.config.port;
        let token = st.config.token.clone();
        let lan_url = format!("http://{lan_ip}:{port}");
        let mobile_url = format!("{lan_url}/m?token={}", net_helper::url_encode(&token));

        let mut obj = json!({
            "version": APP_VERSION,
            "deviceName": net_helper::get_device_name(),
            "lanIp": lan_ip,
            "port": port,
            "lanUrl": lan_url,
            "mobileUrl": mobile_url,
            "lanRunning": st.lan_running,
            "lanError": st.lan_error,
            "token": token,
            "candidates": candidates,
            "firewallCommand": net_helper::get_firewall_command(port),
            "heifSupported": true,
            "cacheDir": st.cache_dir.to_string_lossy().to_string(),
            "filesDir": st.files_dir.to_string_lossy().to_string(),
            "config": st.config,
        });

        if include_history {
            if let Some(map) = obj.as_object_mut() {
                map.insert(
                    "history".into(),
                    json!(st.history.iter().take(MAX_HISTORY).cloned().collect::<Vec<_>>()),
                );
                map.insert(
                    "latestPcItem".into(),
                    st.latest_pc_item.clone().unwrap_or(Value::Null),
                );
            }
        }
        obj
    }

    pub fn get_pairing_info(&self) -> Value {
        let mut st = self.get_connection_state(false);
        let mobile_url = st
            .get("mobileUrl")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let lan_qr = net_helper::make_qr_svg(&mobile_url);
        if let Some(map) = st.as_object_mut() {
            map.insert("lanQrSvg".into(), json!(lan_qr));
        }
        st
    }

    pub fn on_pc_clipboard_change(&self, snap: ClipboardSnapshot) {
        let (auto_sync, cache_dir, files_dir) = {
            let st = self.state.lock().unwrap();
            (
                st.config.auto_sync_pc_clipboard,
                st.cache_dir.clone(),
                st.files_dir.clone(),
            )
        };
        if !auto_sync {
            return;
        }

        match snap {
            ClipboardSnapshot::Text { text, hash } => {
                let meta = extract_smart_meta(&text);
                let item = json!({
                    "id": &Uuid::new_v4().simple().to_string()[..10],
                    "kind": "text",
                    "text": text,
                    "hash": hash,
                    "direction": "pc_to_phone",
                    "channel": "local",
                    "ts": now_secs(),
                    "otpCode": meta.otp_code,
                    "firstUrl": meta.first_url,
                    "charCount": meta.char_count,
                });
                {
                    let mut st = self.state.lock().unwrap();
                    st.latest_pc_item = Some(item.clone());
                    st.prepend_history(item.clone());
                }
                (self.hooks.on_clipboard_item)(item, false);
            }
            ClipboardSnapshot::Image {
                raw_bytes,
                filename,
                ..
            } => {
                if let Ok(mut info) =
                    image_pipeline::process_image_bytes(&raw_bytes, &filename, &cache_dir)
                {
                    let digest = info
                        .get("sha256")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .to_string();
                    if let Some(map) = info.as_object_mut() {
                        map.insert("direction".into(), json!("pc_to_phone"));
                        map.insert("channel".into(), json!("local"));
                        map.insert("kind".into(), json!("image"));
                        map.insert("ts".into(), json!(now_secs()));
                        map.insert("hash".into(), json!(digest));
                    }
                    {
                        let mut st = self.state.lock().unwrap();
                        st.latest_pc_item = Some(info.clone());
                        st.prepend_history(info.clone());
                    }
                    (self.hooks.on_clipboard_item)(info, false);
                }
            }
            ClipboardSnapshot::File {
                raw_bytes,
                filename,
                ..
            } => {
                if let Ok(mut info) =
                    image_pipeline::process_generic_file_bytes(&raw_bytes, &filename, &files_dir)
                {
                    let digest = info
                        .get("sha256")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .to_string();
                    if let Some(map) = info.as_object_mut() {
                        map.insert("direction".into(), json!("pc_to_phone"));
                        map.insert("channel".into(), json!("local"));
                        map.insert("kind".into(), json!("file"));
                        map.insert("ts".into(), json!(now_secs()));
                        map.insert("hash".into(), json!(digest));
                    }
                    {
                        let mut st = self.state.lock().unwrap();
                        st.latest_pc_item = Some(info.clone());
                        st.prepend_history(info.clone());
                    }
                    (self.hooks.on_clipboard_item)(info, false);
                }
            }
        }
    }

    pub async fn handle_incoming_text(&self, text: String, channel: &str) -> Value {
        let digest = sha256_hex(text.as_bytes());
        let auto_copy = self.state.lock().unwrap().config.auto_copy_incoming;
        let copied = if auto_copy {
            self.clipboard.set_text(&text).is_ok()
        } else {
            false
        };

        let meta = extract_smart_meta(&text);
        let item = json!({
            "id": &Uuid::new_v4().simple().to_string()[..10],
            "kind": "text",
            "text": text,
            "hash": digest,
            "direction": "phone_to_pc",
            "channel": channel,
            "copiedToClipboard": copied,
            "ts": now_secs(),
            "otpCode": meta.otp_code,
            "firstUrl": meta.first_url,
            "charCount": meta.char_count,
        });

        {
            let mut st = self.state.lock().unwrap();
            st.last_synced_hash = digest;
            st.prepend_history(item.clone());
        }
        (self.hooks.on_clipboard_item)(item.clone(), true);
        item
    }

    pub async fn handle_incoming_file(
        &self,
        raw_bytes: Vec<u8>,
        filename: String,
        content_type: String,
        channel: &str,
        batch_id: Option<String>,
        index: usize,
        total: usize,
    ) -> Result<Value, String> {
        let (cache_dir, files_dir, auto_copy, auto_ocr) = {
            let st = self.state.lock().unwrap();
            (
                st.cache_dir.clone(),
                st.files_dir.clone(),
                st.config.auto_copy_incoming,
                st.config.auto_ocr_on_image,
            )
        };

        let is_img = image_pipeline::is_image_file(&filename, &content_type);
        let mut info_opt = None;
        let mut is_actual_image = false;

        if is_img {
            let raw_clone = raw_bytes.clone();
            let fname_clone = filename.clone();
            let cdir = cache_dir.clone();
            if let Ok(Ok(img_info)) = tokio::task::spawn_blocking(move || {
                image_pipeline::process_image_bytes(&raw_clone, &fname_clone, &cdir)
            })
            .await
            {
                info_opt = Some(img_info);
                is_actual_image = true;
            }
        }

        let mut info = match info_opt {
            Some(v) => v,
            None => {
                let fdir = files_dir.clone();
                let fname_clone = filename.clone();
                tokio::task::spawn_blocking(move || {
                    image_pipeline::process_generic_file_bytes(&raw_bytes, &fname_clone, &fdir)
                })
                .await
                .map_err(|e| e.to_string())??
            }
        };

        let file_path = PathBuf::from(
            info.get("filePath")
                .and_then(|v| v.as_str())
                .unwrap_or(""),
        );
        let digest = info
            .get("sha256")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();

        let mut copied = false;
        let mut batch_files: Vec<Value> = Vec::new();
        let mut show_popup = true;

        if total > 1 {
            if let Some(bid) = batch_id.filter(|s| !s.is_empty()) {
                let mut st = self.state.lock().unwrap();
                let now = now_secs();
                st.batch_buffers.retain(|_, b| now - b.ts < 60.0);
                let entry = st.batch_buffers.entry(bid.clone()).or_insert(BatchBuffer {
                    files: Vec::new(),
                    ts: now,
                });
                entry.files.push(info.clone());
                entry.ts = now;
                if entry.files.len() >= total || index >= total {
                    batch_files = entry.files.clone();
                    st.batch_buffers.remove(&bid);
                } else {
                    show_popup = false;
                }
            }
        }

        if auto_copy {
            if batch_files.len() > 1 {
                let paths: Vec<PathBuf> = batch_files
                    .iter()
                    .filter_map(|v| v.get("filePath").and_then(|p| p.as_str()).map(PathBuf::from))
                    .collect();
                copied = self.clipboard.set_files(&paths).is_ok();
            } else if show_popup {
                copied = if is_actual_image {
                    self.clipboard.set_image_file(&file_path).is_ok()
                } else {
                    self.clipboard.set_files(&[file_path.clone()]).is_ok()
                };
            }
        }

        let mut ocr_text: Option<String> = None;
        if is_actual_image && auto_ocr && show_popup {
            let ocr_res = win_ocr::ocr_image_file(file_path.clone()).await;
            if ocr_res.get("ok").and_then(|v| v.as_bool()).unwrap_or(false) {
                if let Some(t) = ocr_res.get("text").and_then(|v| v.as_str()) {
                    if !t.trim().is_empty() {
                        ocr_text = Some(t.to_string());
                    }
                }
            }
        }

        if let Some(map) = info.as_object_mut() {
            map.insert("kind".into(), json!(if is_actual_image { "image" } else { "file" }));
            map.insert("direction".into(), json!("phone_to_pc"));
            map.insert("channel".into(), json!(channel));
            map.insert("copiedToClipboard".into(), json!(copied));
            map.insert("ts".into(), json!(now_secs()));
            map.insert("hash".into(), json!(digest));
            map.insert(
                "batchCount".into(),
                json!(if batch_files.is_empty() { 1 } else { batch_files.len() }),
            );
            map.insert("batchTotal".into(), json!(total.max(1)));
            if is_actual_image {
                map.insert("ocrText".into(), json!(ocr_text));
            }
            if batch_files.len() > 1 {
                map.insert("batchFiles".into(), json!(batch_files));
            }
        }

        if show_popup {
            {
                let mut st = self.state.lock().unwrap();
                st.prepend_history(info.clone());
            }
            (self.hooks.on_clipboard_item)(info.clone(), true);
        }

        Ok(info)
    }

    pub async fn handle_smart_sync(&self, phone_text: String, mode: &str, channel: &str) -> Value {
        let clean_phone = phone_text.replace('\0', "").trim().to_string();
        let phone_hash = if clean_phone.is_empty() {
            String::new()
        } else {
            sha256_hex(clean_phone.as_bytes())
        };

        let (mut pc_item, last_synced_hash) = {
            let st = self.state.lock().unwrap();
            (st.latest_pc_item.clone(), st.last_synced_hash.clone())
        };

        if pc_item.is_none() {
            if let Some(snap) = self.clipboard.read_snapshot() {
                match snap {
                    ClipboardSnapshot::Text { text, hash } => {
                        pc_item = Some(json!({ "kind": "text", "text": text, "hash": hash }));
                    }
                    ClipboardSnapshot::Image {
                        raw_bytes,
                        filename,
                        ..
                    } => {
                        let cdir = self.state.lock().unwrap().cache_dir.clone();
                        if let Ok(mut info) =
                            image_pipeline::process_image_bytes(&raw_bytes, &filename, &cdir)
                        {
                            let h = info
                                .get("sha256")
                                .and_then(|v| v.as_str())
                                .unwrap_or("")
                                .to_string();
                            if let Some(m) = info.as_object_mut() {
                                m.insert("kind".into(), json!("image"));
                                m.insert("hash".into(), json!(h));
                            }
                            self.state.lock().unwrap().latest_pc_item = Some(info.clone());
                            pc_item = Some(info);
                        }
                    }
                    ClipboardSnapshot::File {
                        raw_bytes,
                        filename,
                        ..
                    } => {
                        let fdir = self.state.lock().unwrap().files_dir.clone();
                        if let Ok(mut info) =
                            image_pipeline::process_generic_file_bytes(&raw_bytes, &filename, &fdir)
                        {
                            let h = info
                                .get("sha256")
                                .and_then(|v| v.as_str())
                                .unwrap_or("")
                                .to_string();
                            if let Some(m) = info.as_object_mut() {
                                m.insert("kind".into(), json!("file"));
                                m.insert("hash".into(), json!(h));
                            }
                            self.state.lock().unwrap().latest_pc_item = Some(info.clone());
                            pc_item = Some(info);
                        }
                    }
                }
            }
        }

        let pc_hash = pc_item
            .as_ref()
            .and_then(|v| v.get("hash").and_then(|h| h.as_str()))
            .unwrap_or("")
            .to_string();

        if mode == "push" {
            if clean_phone.is_empty() {
                return json!({ "ok": true, "action": "noop", "text": "" });
            }
            let item = self.handle_incoming_text(clean_phone, channel).await;
            return json!({ "ok": true, "action": "pushed", "item": item, "text": "" });
        }

        if mode == "pull" {
            if let Some(pc) = pc_item {
                let kind = pc.get("kind").and_then(|v| v.as_str()).unwrap_or("");
                self.state.lock().unwrap().last_synced_hash = pc_hash;
                if kind == "text" {
                    return json!({
                        "ok": true,
                        "action": "pulled",
                        "kind": "text",
                        "text": pc.get("text").and_then(|v| v.as_str()).unwrap_or(""),
                    });
                }
                if (kind == "image" || kind == "file")
                    && pc.get("filePath").and_then(|v| v.as_str()).is_some()
                {
                    return json!({
                        "ok": true,
                        "action": "pulled",
                        "kind": kind,
                        "filePath": pc.get("filePath"),
                        "filename": pc.get("originalName").or_else(|| pc.get("filename")),
                    });
                }
            }
            return json!({ "ok": true, "action": "noop", "text": "" });
        }

        if let Some(ref pc) = pc_item {
            let kind = pc.get("kind").and_then(|v| v.as_str()).unwrap_or("");
            if (kind == "image" || kind == "file")
                && pc.get("filePath").and_then(|v| v.as_str()).is_some()
                && !pc_hash.is_empty()
                && pc_hash != last_synced_hash
            {
                self.state.lock().unwrap().last_synced_hash = pc_hash;
                return json!({
                    "ok": true,
                    "action": "pulled",
                    "kind": kind,
                    "filePath": pc.get("filePath"),
                    "filename": pc.get("originalName").or_else(|| pc.get("filename")),
                    "message": "已拉取电脑图片/文件到 iPhone",
                    "item": pc,
                });
            }
        }

        if !clean_phone.is_empty() && phone_hash != last_synced_hash && phone_hash != pc_hash {
            let item = self.handle_incoming_text(clean_phone.clone(), channel).await;
            return json!({
                "ok": true,
                "action": "pushed",
                "kind": "text",
                "text": clean_phone,
                "message": "已发送到电脑，直接 Ctrl+V",
                "item": item,
            });
        }

        if let Some(ref pc) = pc_item {
            let kind = pc.get("kind").and_then(|v| v.as_str()).unwrap_or("");
            if kind == "text" {
                if let Some(txt) = pc.get("text").and_then(|v| v.as_str()) {
                    if !txt.is_empty() {
                        self.state.lock().unwrap().last_synced_hash = pc_hash;
                        return json!({
                            "ok": true,
                            "action": "pulled",
                            "kind": "text",
                            "text": txt,
                            "message": "已复制电脑剪贴板到 iPhone",
                            "item": pc,
                        });
                    }
                }
            }
            if (kind == "image" || kind == "file")
                && pc.get("filePath").and_then(|v| v.as_str()).is_some()
            {
                self.state.lock().unwrap().last_synced_hash = pc_hash;
                return json!({
                    "ok": true,
                    "action": "pulled",
                    "kind": kind,
                    "filePath": pc.get("filePath"),
                    "filename": pc.get("originalName").or_else(|| pc.get("filename")),
                    "message": "已拉取电脑图片/文件到 iPhone",
                    "item": pc,
                });
            }
        }

        json!({ "ok": true, "action": "noop", "text": "", "message": "双端已是最新状态" })
    }

    pub async fn stage_pc_file(&self, file_path: PathBuf) -> Result<Value, String> {
        if !file_path.exists() || !file_path.is_file() {
            return Err("File not found".to_string());
        }
        let size = fs::metadata(&file_path).map_err(|e| e.to_string())?.len();
        if size > 150 * 1024 * 1024 {
            return Err("单个文件暂不支持超过 150 MB".to_string());
        }
        let raw = fs::read(&file_path).map_err(|e| e.to_string())?;
        let fname = file_path
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("file.bin")
            .to_string();

        let (cache_dir, files_dir) = {
            let st = self.state.lock().unwrap();
            (st.cache_dir.clone(), st.files_dir.clone())
        };

        let mut is_img = false;
        let mut item_opt = None;
        if image_pipeline::is_image_file(&fname, "") {
            let r = raw.clone();
            let f = fname.clone();
            if let Ok(Ok(info)) = tokio::task::spawn_blocking(move || {
                image_pipeline::process_image_bytes(&r, &f, &cache_dir)
            })
            .await
            {
                item_opt = Some(info);
                is_img = true;
            }
        }

        let mut item = match item_opt {
            Some(v) => v,
            None => {
                let r = raw.clone();
                let f = fname.clone();
                tokio::task::spawn_blocking(move || {
                    image_pipeline::process_generic_file_bytes(&r, &f, &files_dir)
                })
                .await
                .map_err(|e| e.to_string())??
            }
        };

        let digest = item
            .get("sha256")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        if let Some(m) = item.as_object_mut() {
            m.insert("kind".into(), json!(if is_img { "image" } else { "file" }));
            m.insert("direction".into(), json!("pc_to_phone"));
            m.insert("channel".into(), json!("local"));
            m.insert("ts".into(), json!(now_secs()));
            m.insert("hash".into(), json!(digest));
        }

        {
            let mut st = self.state.lock().unwrap();
            st.latest_pc_item = Some(item.clone());
            if st.last_synced_hash == digest {
                st.last_synced_hash.clear();
            }
            st.prepend_history(item.clone());
        }

        (self.hooks.on_clipboard_item)(item.clone(), false);
        Ok(json!({ "item": item }))
    }

    pub fn regenerate_token(&self) -> Value {
        let new_tok = generate_token();
        {
            let mut st = self.state.lock().unwrap();
            st.config.token = new_tok;
            st.save_config();
        }
        let full = self.get_connection_state(true);
        (self.hooks.on_status_sync)(full.clone());
        full
    }
}

pub fn make_initial_state() -> SharedState {
    Arc::new(std::sync::Mutex::new(CoreState::load()))
}
