use rand::Rng;
use regex::Regex;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::sync::{LazyLock, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

pub const APP_VERSION: &str = env!("CARGO_PKG_VERSION");
pub const MAX_HISTORY: usize = 60;

static URL_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r#"(?i)https?://[^\s<>"']+"#).unwrap());
static OTP_CONTEXT_RE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)(?:验证码|校验码|动态码|确认码|code|otp|pin|passcode|verification)[^0-9]{0,12}(\d{4,8})\b")
        .unwrap()
});
static PURE_OTP_RE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^\s*(\d{4,8})\s*$").unwrap());

pub fn now_secs() -> f64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs_f64())
        .unwrap_or(0.0)
}

pub fn generate_token() -> String {
    const CHARSET: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    let mut rng = rand::rng();
    (0..24)
        .map(|_| CHARSET[rng.random_range(0..CHARSET.len())] as char)
        .collect()
}

pub fn get_app_data_dir() -> PathBuf {
    let base = dirs::data_local_dir().unwrap_or_else(|| PathBuf::from("."));
    let root = base.join("CtrlMate");
    let _ = fs::create_dir_all(&root);
    root
}

pub fn get_cache_dir() -> PathBuf {
    let d = get_app_data_dir().join("cache");
    let _ = fs::create_dir_all(&d);
    d
}

pub fn get_files_dir() -> PathBuf {
    let d = get_app_data_dir().join("files");
    let _ = fs::create_dir_all(&d);
    d
}

pub fn is_msix_package() -> bool {
    #[cfg(windows)]
    {
        use windows::Win32::Foundation::ERROR_INSUFFICIENT_BUFFER;
        use windows::Win32::Storage::Packaging::Appx::GetCurrentPackageFullName;
        let mut len: u32 = 0;
        let err = unsafe { GetCurrentPackageFullName(&mut len, None) };
        if err == ERROR_INSUFFICIENT_BUFFER || err.0 == 0 {
            return true;
        }
    }
    std::env::current_exe()
        .ok()
        .and_then(|p| p.to_str().map(|s| s.to_lowercase().contains("\\windowsapps\\")))
        .unwrap_or(false)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BridgeConfig {
    #[serde(default = "default_port")]
    pub port: u16,
    #[serde(default = "generate_token")]
    pub token: String,
    #[serde(default)]
    pub preferred_ip: String,
    #[serde(default = "default_true")]
    pub auto_copy_incoming: bool,
    #[serde(default = "default_true")]
    pub auto_sync_pc_clipboard: bool,
    #[serde(default)]
    pub auto_ocr_on_image: bool,
}

fn default_port() -> u16 {
    38421
}
fn default_true() -> bool {
    true
}
fn default_theme() -> String {
    "light".to_string()
}
fn default_hide_sec() -> u64 {
    9
}
fn default_repo() -> String {
    "harri8807/CtrlMate".to_string()
}
fn default_hotkey() -> String {
    "CommandOrControl+Alt+D".to_string()
}
fn default_language() -> String {
    "system".to_string()
}

pub fn detect_system_lang() -> &'static str {
    #[cfg(windows)]
    {
        use windows::Win32::Globalization::GetUserDefaultUILanguage;
        let lang_id = unsafe { GetUserDefaultUILanguage() };
        // Primary language ID 0x04 == LANG_CHINESE
        if (lang_id & 0x03ff) == 0x04 {
            return "zh";
        }
        return "en";
    }
    #[cfg(not(windows))]
    {
        for key in ["LC_ALL", "LC_MESSAGES", "LANG"] {
            if let Ok(val) = std::env::var(key) {
                if val.to_lowercase().starts_with("zh") {
                    return "zh";
                }
            }
        }
        "en"
    }
}

pub fn resolve_lang(pref: &str) -> &'static str {
    match pref {
        "zh" => "zh",
        "en" => "en",
        _ => detect_system_lang(),
    }
}

impl Default for BridgeConfig {
    fn default() -> Self {
        Self {
            port: default_port(),
            token: generate_token(),
            preferred_ip: String::new(),
            auto_copy_incoming: true,
            auto_sync_pc_clipboard: true,
            auto_ocr_on_image: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    #[serde(default = "default_theme")]
    pub theme: String,
    #[serde(default = "default_true")]
    pub show_popup_on_receive: bool,
    #[serde(default = "default_hide_sec")]
    pub popup_auto_hide_sec: u64,
    #[serde(default)]
    pub launch_at_startup: bool,
    #[serde(default = "default_true")]
    pub auto_check_update: bool,
    #[serde(default = "default_repo")]
    pub github_repo: String,
    #[serde(default = "default_hotkey")]
    pub global_hotkey: String,
    #[serde(default = "default_language")]
    pub language: String,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            theme: default_theme(),
            show_popup_on_receive: true,
            popup_auto_hide_sec: default_hide_sec(),
            launch_at_startup: false,
            auto_check_update: true,
            github_repo: default_repo(),
            global_hotkey: default_hotkey(),
            language: default_language(),
        }
    }
}

#[derive(Debug, Clone)]
pub struct SmartMeta {
    pub otp_code: Option<String>,
    pub first_url: Option<String>,
    pub char_count: usize,
}

pub fn extract_smart_meta(text: &str) -> SmartMeta {
    let otp_code = if let Some(caps) = PURE_OTP_RE.captures(text) {
        caps.get(1).map(|m| m.as_str().to_string())
    } else if let Some(caps) = OTP_CONTEXT_RE.captures(text) {
        caps.get(1).map(|m| m.as_str().to_string())
    } else {
        None
    };

    let first_url = URL_RE.find(text).map(|m| m.as_str().to_string());
    SmartMeta {
        otp_code,
        first_url,
        char_count: text.chars().count(),
    }
}

#[derive(Debug, Clone)]
pub struct BatchBuffer {
    pub files: Vec<Value>,
    pub ts: f64,
}

pub struct CoreState {
    pub data_dir: PathBuf,
    pub cache_dir: PathBuf,
    pub files_dir: PathBuf,
    pub config: BridgeConfig,
    pub settings: AppSettings,
    pub history: Vec<Value>,
    pub latest_pc_item: Option<Value>,
    pub last_synced_hash: String,
    pub lan_running: bool,
    pub lan_error: Option<String>,
    pub latest_update: Option<Value>,
    pub batch_buffers: HashMap<String, BatchBuffer>,
    pub popup_paused: bool,
    pub popup_seq: u64,
}

impl CoreState {
    pub fn load() -> Self {
        let data_dir = get_app_data_dir();
        let cache_dir = get_cache_dir();
        let files_dir = get_files_dir();

        let config_path = data_dir.join("bridge_config.json");
        let config: BridgeConfig = fs::read_to_string(&config_path)
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default();

        let settings_path = data_dir.join("ctrlmate-settings.json");
        let settings: AppSettings = fs::read_to_string(&settings_path)
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default();

        let history_path = data_dir.join("history.json");
        let history: Vec<Value> = fs::read_to_string(&history_path)
            .ok()
            .and_then(|s| serde_json::from_str::<Vec<Value>>(&s).ok())
            .unwrap_or_default()
            .into_iter()
            .take(MAX_HISTORY)
            .collect();

        let state = Self {
            data_dir,
            cache_dir,
            files_dir,
            config,
            settings,
            history,
            latest_pc_item: None,
            last_synced_hash: String::new(),
            lan_running: false,
            lan_error: None,
            latest_update: None,
            batch_buffers: HashMap::new(),
            popup_paused: false,
            popup_seq: 0,
        };
        state.save_config();
        state
    }

    pub fn save_config(&self) {
        let path = self.data_dir.join("bridge_config.json");
        if let Ok(text) = serde_json::to_string_pretty(&self.config) {
            let _ = fs::write(path, text);
        }
    }

    pub fn save_settings(&self) {
        let path = self.data_dir.join("ctrlmate-settings.json");
        if let Ok(text) = serde_json::to_string_pretty(&self.settings) {
            let _ = fs::write(path, text);
        }
    }

    pub fn save_history(&self) {
        let path = self.data_dir.join("history.json");
        let slice = &self.history[..self.history.len().min(MAX_HISTORY)];
        if let Ok(text) = serde_json::to_string(slice) {
            let _ = fs::write(path, text);
        }
    }

    pub fn prepend_history(&mut self, item: Value) {
        let hash = item.get("hash").and_then(|v| v.as_str()).unwrap_or("");
        let dir = item.get("direction").and_then(|v| v.as_str()).unwrap_or("");
        let replace_top = self.history.first().is_some_and(|top| {
            !hash.is_empty()
                && top.get("hash").and_then(|v| v.as_str()) == Some(hash)
                && top.get("direction").and_then(|v| v.as_str()) == Some(dir)
        });
        if replace_top {
            self.history[0] = item;
        } else {
            self.history.insert(0, item);
            if self.history.len() > MAX_HISTORY {
                self.history.truncate(MAX_HISTORY);
            }
        }
        self.save_history();
    }

    pub fn find_file_by_id(&self, item_id: &str) -> Option<PathBuf> {
        if let Some(latest) = &self.latest_pc_item {
            if latest.get("id").and_then(|v| v.as_str()) == Some(item_id) {
                if let Some(fp) = latest.get("filePath").and_then(|v| v.as_str()) {
                    return Some(PathBuf::from(fp));
                }
            }
        }
        for it in &self.history {
            if it.get("id").and_then(|v| v.as_str()) == Some(item_id) {
                if let Some(fp) = it.get("filePath").and_then(|v| v.as_str()) {
                    return Some(PathBuf::from(fp));
                }
            }
            if let Some(arr) = it.get("batchFiles").and_then(|v| v.as_array()) {
                for sub in arr {
                    if sub.get("id").and_then(|v| v.as_str()) == Some(item_id) {
                        if let Some(fp) = sub.get("filePath").and_then(|v| v.as_str()) {
                            return Some(PathBuf::from(fp));
                        }
                    }
                }
            }
        }
        None
    }

    pub fn enriched_settings(&self) -> Value {
        let mut val = serde_json::to_value(&self.settings).unwrap_or_else(|_| json!({}));
        if let Some(obj) = val.as_object_mut() {
            obj.insert("appVersion".into(), json!(APP_VERSION));
            obj.insert("author".into(), json!("o_mesut"));
            obj.insert("authorUrl".into(), json!("https://x.com/o_mesut_"));
            obj.insert("latestUpdate".into(), self.latest_update.clone().unwrap_or(Value::Null));
            obj.insert("isStoreBuild".into(), json!(is_msix_package()));
            obj.insert("resolvedLanguage".into(), json!(resolve_lang(&self.settings.language)));
        }
        val
    }
}

pub type SharedState = std::sync::Arc<Mutex<CoreState>>;
