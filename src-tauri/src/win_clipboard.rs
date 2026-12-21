use crate::image_pipeline;
use image::ImageFormat;
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs;
use std::io::Cursor;
use std::path::{Path, PathBuf};
use std::sync::{Arc, LazyLock, Mutex};
use std::thread;
use std::time::{Duration, Instant};

#[cfg(windows)]
use windows::core::{PCWSTR, w};
#[cfg(windows)]
use windows::Win32::Foundation::{GlobalFree, HANDLE, HGLOBAL, HWND, LPARAM, LRESULT, WPARAM};
#[cfg(windows)]
use windows::Win32::System::DataExchange::{
    AddClipboardFormatListener, CloseClipboard, EmptyClipboard, GetClipboardData,
    IsClipboardFormatAvailable, OpenClipboard, RegisterClipboardFormatW,
    RemoveClipboardFormatListener, SetClipboardData,
};
#[cfg(windows)]
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
#[cfg(windows)]
use windows::Win32::System::Memory::{
    GlobalAlloc, GlobalLock, GlobalSize, GlobalUnlock, GMEM_MOVEABLE,
};
#[cfg(windows)]
use windows::Win32::UI::Shell::DragQueryFileW;
#[cfg(windows)]
use windows::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DefWindowProcW, DispatchMessageW, GetMessageW, PostMessageW, PostQuitMessage,
    RegisterClassW, TranslateMessage, HWND_MESSAGE, MSG, WM_CLIPBOARDUPDATE, WM_CLOSE, WM_DESTROY,
    WNDCLASSW, WINDOW_EX_STYLE, WINDOW_STYLE,
};

const CF_DIB_ID: u32 = 8;
const CF_UNICODETEXT_ID: u32 = 13;
const CF_HDROP_ID: u32 = 15;

#[cfg(windows)]
static CF_PNG_ID: LazyLock<u32> = LazyLock::new(|| unsafe { RegisterClipboardFormatW(w!("PNG")) });

#[derive(Debug, Clone)]
pub enum ClipboardSnapshot {
    Text {
        text: String,
        hash: String,
    },
    Image {
        raw_bytes: Vec<u8>,
        filename: String,
        hash: String,
        alt_hash: Option<String>,
    },
    File {
        raw_bytes: Vec<u8>,
        filename: String,
        hash: String,
    },
}

pub fn sha256_hex(bytes: &[u8]) -> String {
    hex::encode(Sha256::digest(bytes))
}

#[cfg(windows)]
fn open_clipboard_retry() -> bool {
    for _ in 0..8 {
        if unsafe { OpenClipboard(None) }.is_ok() {
            return true;
        }
        thread::sleep(Duration::from_millis(35));
    }
    false
}

#[cfg(windows)]
unsafe fn set_clipboard_bytes(format: u32, data: &[u8]) -> Result<(), String> {
    let hmem: HGLOBAL = GlobalAlloc(GMEM_MOVEABLE, data.len())
        .map_err(|e| format!("GlobalAlloc failed: {e}"))?;
    let ptr = GlobalLock(hmem);
    if ptr.is_null() {
        let _ = GlobalFree(Some(hmem));
        return Err("GlobalLock returned null".to_string());
    }
    std::ptr::copy_nonoverlapping(data.as_ptr(), ptr as *mut u8, data.len());
    let _ = GlobalUnlock(hmem);

    if SetClipboardData(format, Some(HANDLE(hmem.0))).is_err() {
        let _ = GlobalFree(Some(hmem));
        return Err(format!("SetClipboardData({format}) failed"));
    }
    Ok(())
}

#[cfg(windows)]
unsafe fn read_clipboard_bytes(format: u32) -> Option<Vec<u8>> {
    let handle = GetClipboardData(format).ok()?;
    let hmem = HGLOBAL(handle.0);
    let size = GlobalSize(hmem);
    if size == 0 {
        return None;
    }
    let ptr = GlobalLock(hmem);
    if ptr.is_null() {
        return None;
    }
    let slice = std::slice::from_raw_parts(ptr as *const u8, size);
    let out = slice.to_vec();
    let _ = GlobalUnlock(hmem);
    Some(out)
}

fn pack_hdrop(paths: &[PathBuf]) -> Vec<u8> {
    // struct DROPFILES { DWORD pFiles; POINT pt; BOOL fNC; BOOL fWide; } -> 20 bytes
    let mut out = Vec::with_capacity(256);
    out.extend_from_slice(&20u32.to_le_bytes());
    out.extend_from_slice(&0i32.to_le_bytes());
    out.extend_from_slice(&0i32.to_le_bytes());
    out.extend_from_slice(&0i32.to_le_bytes());
    out.extend_from_slice(&1u32.to_le_bytes());
    for p in paths {
        let abs = fs::canonicalize(p).unwrap_or_else(|_| p.clone());
        let s = abs.to_string_lossy();
        // Strip extended-length verbatim prefix \\?\ so apps like WeChat/Explorer accept it cleanly
        let clean = s.strip_prefix(r"\\?\").unwrap_or(&s);
        for u in clean.encode_utf16() {
            out.extend_from_slice(&u.to_le_bytes());
        }
        out.extend_from_slice(&0u16.to_le_bytes());
    }
    out.extend_from_slice(&0u16.to_le_bytes());
    out
}

fn dib_to_png_bytes(dib: &[u8]) -> Option<Vec<u8>> {
    if dib.len() < 40 {
        return None;
    }
    // Build a valid 14-byte BITMAPFILEHEADER + DIB
    let header_size = u32::from_le_bytes([dib[0], dib[1], dib[2], dib[3]]);
    let bit_count = u16::from_le_bytes([dib[14], dib[15]]);
    let compression = u32::from_le_bytes([dib[16], dib[17], dib[18], dib[19]]);
    let clr_used = u32::from_le_bytes([dib[32], dib[33], dib[34], dib[35]]);

    let color_table_entries = if clr_used > 0 {
        clr_used
    } else if bit_count <= 8 {
        1u32 << bit_count
    } else if compression == 3 && header_size == 40 {
        3
    } else {
        0
    };
    let pixel_offset = 14u32
        .saturating_add(header_size)
        .saturating_add(color_table_entries.saturating_mul(4));
    let file_size = 14u32.saturating_add(dib.len() as u32);

    let mut bmp = Vec::with_capacity(14 + dib.len());
    bmp.extend_from_slice(b"BM");
    bmp.extend_from_slice(&file_size.to_le_bytes());
    bmp.extend_from_slice(&0u32.to_le_bytes());
    bmp.extend_from_slice(&pixel_offset.to_le_bytes());
    bmp.extend_from_slice(dib);

    let img = image::load_from_memory_with_format(&bmp, ImageFormat::Bmp).ok()?;
    let mut png = Vec::new();
    img.write_to(&mut Cursor::new(&mut png), ImageFormat::Png).ok()?;
    Some(png)
}

pub struct ClipboardController {
    lock: Mutex<()>,
    ignore_hashes: Mutex<HashMap<String, Instant>>,
}

impl ClipboardController {
    pub fn new() -> Self {
        Self {
            lock: Mutex::new(()),
            ignore_hashes: Mutex::new(HashMap::new()),
        }
    }

    fn mark_ignore(&self, digest: &str) {
        if let Ok(mut map) = self.ignore_hashes.lock() {
            let now = Instant::now();
            map.retain(|_, exp| *exp > now);
            map.insert(digest.to_string(), now + Duration::from_secs(4));
        }
    }

    pub fn should_ignore(&self, digest: &str) -> bool {
        if digest.is_empty() {
            return false;
        }
        if let Ok(map) = self.ignore_hashes.lock() {
            if let Some(exp) = map.get(digest) {
                return *exp > Instant::now();
            }
        }
        false
    }

    #[cfg(windows)]
    pub fn set_text(&self, text: &str) -> Result<String, String> {
        let digest = sha256_hex(text.as_bytes());
        let _guard = self.lock.lock().map_err(|_| "Lock poisoned")?;
        self.mark_ignore(&digest);
        if !open_clipboard_retry() {
            return Err("Clipboard busy".to_string());
        }
        let mut wide: Vec<u8> = text
            .encode_utf16()
            .flat_map(|u| u.to_le_bytes())
            .collect();
        wide.extend_from_slice(&0u16.to_le_bytes());
        let res = unsafe {
            let _ = EmptyClipboard();
            let r = set_clipboard_bytes(CF_UNICODETEXT_ID, &wide);
            let _ = CloseClipboard();
            r
        };
        res.map(|_| digest)
    }

    #[cfg(windows)]
    pub fn set_image_file(&self, png_path: &Path) -> Result<String, String> {
        if !png_path.exists() {
            return Err(format!("Image not found: {}", png_path.display()));
        }
        let png_bytes = fs::read(png_path).map_err(|e| e.to_string())?;
        let dib_bytes = image_pipeline::make_dib_bytes(png_path)?;
        let digest = sha256_hex(&png_bytes);
        let dib_digest = sha256_hex(&dib_bytes);

        let _guard = self.lock.lock().map_err(|_| "Lock poisoned")?;
        self.mark_ignore(&digest);
        self.mark_ignore(&dib_digest);
        if !open_clipboard_retry() {
            return Err("Clipboard busy".to_string());
        }
        let res = unsafe {
            let _ = EmptyClipboard();
            let r1 = set_clipboard_bytes(CF_DIB_ID, &dib_bytes);
            let r2 = set_clipboard_bytes(*CF_PNG_ID, &png_bytes);
            let _ = CloseClipboard();
            r1.and(r2)
        };
        res.map(|_| digest)
    }

    #[cfg(windows)]
    pub fn set_files(&self, file_paths: &[PathBuf]) -> Result<String, String> {
        let valid: Vec<PathBuf> = file_paths
            .iter()
            .filter(|p| p.exists())
            .cloned()
            .collect();
        if valid.is_empty() {
            return Err("No valid files".to_string());
        }
        let joined: String = valid
            .iter()
            .map(|p| p.to_string_lossy())
            .collect::<Vec<_>>()
            .join("|");
        let digest = sha256_hex(joined.as_bytes());
        let hdrop = pack_hdrop(&valid);

        let _guard = self.lock.lock().map_err(|_| "Lock poisoned")?;
        self.mark_ignore(&digest);
        if !open_clipboard_retry() {
            return Err("Clipboard busy".to_string());
        }
        let res = unsafe {
            let _ = EmptyClipboard();
            let r = set_clipboard_bytes(CF_HDROP_ID, &hdrop);
            let _ = CloseClipboard();
            r
        };
        res.map(|_| digest)
    }

    #[cfg(windows)]
    pub fn read_snapshot(&self) -> Option<ClipboardSnapshot> {
        let _guard = self.lock.lock().ok()?;
        if !open_clipboard_retry() {
            return None;
        }
        let snap = unsafe { self.read_snapshot_locked() };
        unsafe {
            let _ = CloseClipboard();
        }
        snap
    }

    #[cfg(windows)]
    unsafe fn read_snapshot_locked(&self) -> Option<ClipboardSnapshot> {
        // 1. Raw PNG format
        if IsClipboardFormatAvailable(*CF_PNG_ID).is_ok() {
            if let Some(raw) = read_clipboard_bytes(*CF_PNG_ID) {
                if raw.len() > 32 && raw.starts_with(b"\x89PNG") {
                    let hash = sha256_hex(&raw);
                    return Some(ClipboardSnapshot::Image {
                        raw_bytes: raw,
                        filename: "clipboard.png".to_string(),
                        hash,
                        alt_hash: None,
                    });
                }
            }
        }

        // 2. Single copied file/image via CF_HDROP
        if IsClipboardFormatAvailable(CF_HDROP_ID).is_ok() {
            if let Ok(handle) = GetClipboardData(CF_HDROP_ID) {
                use windows::Win32::UI::Shell::HDROP;
                let hdrop = HDROP(handle.0);
                let count = DragQueryFileW(hdrop, 0xFFFF_FFFF, None);
                if count == 1 {
                    let len = DragQueryFileW(hdrop, 0, None);
                    if len > 0 {
                        let mut buf = vec![0u16; (len + 1) as usize];
                        let written = DragQueryFileW(hdrop, 0, Some(&mut buf));
                        let path_str = String::from_utf16_lossy(&buf[..written as usize]);
                        let fp = PathBuf::from(path_str);
                        if fp.is_file() {
                            if let Ok(meta) = fp.metadata() {
                                let size = meta.len();
                                if size > 0 && size <= 25 * 1024 * 1024 {
                                    if let Ok(raw) = fs::read(&fp) {
                                        let filename = fp
                                            .file_name()
                                            .and_then(|s| s.to_str())
                                            .unwrap_or("file.bin")
                                            .to_string();
                                        let hash = sha256_hex(&raw);
                                        if image_pipeline::is_image_file(&filename, "") {
                                            return Some(ClipboardSnapshot::Image {
                                                raw_bytes: raw,
                                                filename,
                                                hash,
                                                alt_hash: None,
                                            });
                                        }
                                        return Some(ClipboardSnapshot::File {
                                            raw_bytes: raw,
                                            filename,
                                            hash,
                                        });
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        // 3. Unicode text
        if IsClipboardFormatAvailable(CF_UNICODETEXT_ID).is_ok() {
            if let Some(raw) = read_clipboard_bytes(CF_UNICODETEXT_ID) {
                let u16s: Vec<u16> = raw
                    .chunks_exact(2)
                    .map(|c| u16::from_le_bytes([c[0], c[1]]))
                    .take_while(|&u| u != 0)
                    .collect();
                let text = String::from_utf16_lossy(&u16s);
                if !text.trim().is_empty() {
                    let hash = sha256_hex(text.as_bytes());
                    return Some(ClipboardSnapshot::Text { text, hash });
                }
            }
        }

        // 4. Standard DIB / Win+Shift+S screenshot bitmap
        if IsClipboardFormatAvailable(CF_DIB_ID).is_ok() {
            if let Some(dib) = read_clipboard_bytes(CF_DIB_ID) {
                let dib_hash = sha256_hex(&dib);
                if let Some(png) = dib_to_png_bytes(&dib) {
                    let hash = sha256_hex(&png);
                    return Some(ClipboardSnapshot::Image {
                        raw_bytes: png,
                        filename: "screenshot.png".to_string(),
                        hash,
                        alt_hash: Some(dib_hash),
                    });
                }
            }
        }

        None
    }
}

#[cfg(windows)]
static WATCHER_NOTIFY: LazyLock<Mutex<Option<std::sync::mpsc::Sender<()>>>> =
    LazyLock::new(|| Mutex::new(None));

#[cfg(windows)]
unsafe extern "system" fn watcher_wnd_proc(
    hwnd: HWND,
    msg: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    if msg == WM_CLIPBOARDUPDATE {
        if let Ok(guard) = WATCHER_NOTIFY.lock() {
            if let Some(tx) = guard.as_ref() {
                let _ = tx.send(());
            }
        }
        return LRESULT(0);
    }
    if msg == WM_CLOSE {
        let _ = RemoveClipboardFormatListener(hwnd);
        PostQuitMessage(0);
        return LRESULT(0);
    }
    if msg == WM_DESTROY {
        let _ = RemoveClipboardFormatListener(hwnd);
        PostQuitMessage(0);
        return LRESULT(0);
    }
    DefWindowProcW(hwnd, msg, wparam, lparam)
}

pub fn start_clipboard_watcher<F>(controller: Arc<ClipboardController>, on_change: F)
where
    F: Fn(ClipboardSnapshot) + Send + Sync + 'static,
{
    #[cfg(windows)]
    {
        let (tx, rx) = std::sync::mpsc::channel::<()>();
        if let Ok(mut guard) = WATCHER_NOTIFY.lock() {
            *guard = Some(tx);
        }

        let ctrl_worker = controller.clone();
        thread::Builder::new()
            .name("CtrlMateClipDebounce".to_string())
            .spawn(move || {
                let mut last_hash = String::new();
                if let Some(init_snap) = ctrl_worker.read_snapshot() {
                    last_hash = match &init_snap {
                        ClipboardSnapshot::Text { hash, .. } => hash.clone(),
                        ClipboardSnapshot::Image { hash, .. } => hash.clone(),
                        ClipboardSnapshot::File { hash, .. } => hash.clone(),
                    };
                }
                while rx.recv().is_ok() {
                    // Debounce 140ms to coalesce multi-format clipboard writes
                    thread::sleep(Duration::from_millis(140));
                    while rx.try_recv().is_ok() {}

                    let Some(snap) = ctrl_worker.read_snapshot() else {
                        continue;
                    };
                    let (hash, alt) = match &snap {
                        ClipboardSnapshot::Text { hash, .. } => (hash.as_str(), None),
                        ClipboardSnapshot::Image { hash, alt_hash, .. } => {
                            (hash.as_str(), alt_hash.as_deref())
                        }
                        ClipboardSnapshot::File { hash, .. } => (hash.as_str(), None),
                    };
                    if ctrl_worker.should_ignore(hash)
                        || alt.is_some_and(|a| ctrl_worker.should_ignore(a))
                    {
                        last_hash = hash.to_string();
                        continue;
                    }
                    if !hash.is_empty() && hash == last_hash {
                        continue;
                    }
                    last_hash = hash.to_string();
                    on_change(snap);
                }
            })
            .ok();

        thread::Builder::new()
            .name("CtrlMateClipListener".to_string())
            .spawn(move || unsafe {
                let hinstance = GetModuleHandleW(None).unwrap_or_default();
                let class_name: Vec<u16> = format!("CtrlMateClipListener_{}\0", std::process::id())
                    .encode_utf16()
                    .collect();
                let wc = WNDCLASSW {
                    lpfnWndProc: Some(watcher_wnd_proc),
                    hInstance: hinstance.into(),
                    lpszClassName: PCWSTR(class_name.as_ptr()),
                    ..Default::default()
                };
                RegisterClassW(&wc);
                if let Ok(hwnd) = CreateWindowExW(
                    WINDOW_EX_STYLE(0),
                    PCWSTR(class_name.as_ptr()),
                    w!("CtrlMateClipboardListener"),
                    WINDOW_STYLE(0),
                    0,
                    0,
                    0,
                    0,
                    Some(HWND_MESSAGE),
                    None,
                    Some(hinstance.into()),
                    None,
                ) {
                    let _ = AddClipboardFormatListener(hwnd);
                    let mut msg = MSG::default();
                    while GetMessageW(&mut msg, None, 0, 0).as_bool() {
                        let _ = TranslateMessage(&msg);
                        DispatchMessageW(&msg);
                    }
                    let _ = PostMessageW(Some(hwnd), WM_CLOSE, WPARAM(0), LPARAM(0));
                }
            })
            .ok();
    }
}
