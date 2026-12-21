use regex::Regex;
use serde_json::{json, Value};
use std::fs;
use std::path::Path;
use std::sync::LazyLock;

static CJK_SPACE_RE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"([\u4e00-\u9fff\u3000-\u303f\uff00-\uffef])\s+([\u4e00-\u9fff\u3000-\u303f\uff00-\uffef])")
        .unwrap()
});

fn clean_cjk_spaces(text: &str) -> String {
    let pass1 = CJK_SPACE_RE.replace_all(text, "$1$2");
    let pass2 = CJK_SPACE_RE.replace_all(&pass1, "$1$2");
    pass2.trim().to_string()
}

#[cfg(windows)]
pub fn ocr_image_file_sync(file_path: &Path) -> Value {
    use windows::core::HSTRING;
    use windows::Globalization::Language;
    use windows::Graphics::Imaging::BitmapDecoder;
    use windows::Media::Ocr::OcrEngine;
    use windows::Storage::Streams::{DataWriter, InMemoryRandomAccessStream};
    use windows::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_MULTITHREADED};

    if !file_path.exists() {
        return json!({ "ok": false, "error": format!("Image not found: {}", file_path.display()) });
    }
    let raw = match fs::read(file_path) {
        Ok(b) => b,
        Err(e) => return json!({ "ok": false, "error": e.to_string() }),
    };

    let init_hr = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
    let res = (|| -> Result<Value, String> {
        let stream = InMemoryRandomAccessStream::new().map_err(|e| e.to_string())?;
        let writer = DataWriter::CreateDataWriter(&stream).map_err(|e| e.to_string())?;
        writer.WriteBytes(&raw).map_err(|e| e.to_string())?;
        writer
            .StoreAsync()
            .map_err(|e| e.to_string())?
            .get()
            .map_err(|e| e.to_string())?;
        writer
            .FlushAsync()
            .map_err(|e| e.to_string())?
            .get()
            .map_err(|e| e.to_string())?;
        let _ = writer.DetachStream();
        stream.Seek(0).map_err(|e| e.to_string())?;

        let decoder = BitmapDecoder::CreateAsync(&stream)
            .map_err(|e| e.to_string())?
            .get()
            .map_err(|e| e.to_string())?;
        let bitmap = decoder
            .GetSoftwareBitmapAsync()
            .map_err(|e| e.to_string())?
            .get()
            .map_err(|e| e.to_string())?;

        let (engine, lang_tag) = match OcrEngine::TryCreateFromUserProfileLanguages() {
            Ok(eng) => {
                let tag = eng
                    .RecognizerLanguage()
                    .and_then(|l| l.LanguageTag())
                    .map(|h| h.to_string())
                    .unwrap_or_else(|_| "user-profile".to_string());
                (eng, tag)
            }
            Err(_) => {
                let avail = OcrEngine::AvailableRecognizerLanguages().map_err(|e| e.to_string())?;
                let count = avail.Size().unwrap_or(0);
                if count == 0 {
                    return Err("No Windows OCR language pack installed".to_string());
                }
                let mut picked_tag = avail
                    .GetAt(0)
                    .and_then(|l| l.LanguageTag())
                    .map(|h| h.to_string())
                    .unwrap_or_default();
                for i in 0..count {
                    if let Ok(lang) = avail.GetAt(i) {
                        if let Ok(tag) = lang.LanguageTag() {
                            let s = tag.to_string();
                            let lower = s.to_lowercase();
                            if lower.starts_with("zh-hans") || lower.starts_with("zh-cn") {
                                picked_tag = s;
                                break;
                            }
                        }
                    }
                }
                let lang = Language::CreateLanguage(&HSTRING::from(&picked_tag))
                    .map_err(|e| e.to_string())?;
                let eng = OcrEngine::TryCreateFromLanguage(&lang).map_err(|e| e.to_string())?;
                (eng, picked_tag)
            }
        };

        let result = engine
            .RecognizeAsync(&bitmap)
            .map_err(|e| e.to_string())?
            .get()
            .map_err(|e| e.to_string())?;

        let lines_view = result.Lines().map_err(|e| e.to_string())?;
        let mut lines = Vec::new();
        for i in 0..lines_view.Size().unwrap_or(0) {
            if let Ok(line) = lines_view.GetAt(i) {
                if let Ok(txt) = line.Text() {
                    let s = txt.to_string();
                    if !s.trim().is_empty() {
                        lines.push(clean_cjk_spaces(&s));
                    }
                }
            }
        }
        let full_text = lines.join("\n").trim().to_string();
        Ok(json!({
            "ok": true,
            "text": full_text,
            "lineCount": lines.len(),
            "language": lang_tag,
        }))
    })();

    if init_hr.is_ok() {
        unsafe {
            CoUninitialize();
        }
    }

    match res {
        Ok(v) => v,
        Err(e) => json!({ "ok": false, "error": e }),
    }
}

pub async fn ocr_image_file(file_path: std::path::PathBuf) -> Value {
    tokio::task::spawn_blocking(move || ocr_image_file_sync(&file_path))
        .await
        .unwrap_or_else(|e| json!({ "ok": false, "error": e.to_string() }))
}
