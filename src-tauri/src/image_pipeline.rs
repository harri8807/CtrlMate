use base64::Engine;
use image::codecs::jpeg::JpegEncoder;
use image::imageops::FilterType;
use image::{DynamicImage, ImageFormat, Rgb, RgbImage, RgbaImage};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::fs;
use std::io::Cursor;
use std::path::Path;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use uuid::Uuid;

const IMAGE_EXTENSIONS: &[&str] = &[
    "png", "jpg", "jpeg", "webp", "bmp", "heic", "heif", "gif", "tif", "tiff",
];

pub fn is_image_file(filename: &str, content_type: &str) -> bool {
    if content_type.to_lowercase().starts_with("image/") {
        return true;
    }
    if let Some(ext) = Path::new(filename).extension().and_then(|e| e.to_str()) {
        return IMAGE_EXTENSIONS.contains(&ext.to_lowercase().as_str());
    }
    false
}

fn is_heif_bytes(bytes: &[u8], filename: &str) -> bool {
    if bytes.len() >= 12 && &bytes[4..8] == b"ftyp" {
        let brand = &bytes[8..12];
        if matches!(
            brand,
            b"heic" | b"heix" | b"hevc" | b"hevx" | b"mif1" | b"msf1" | b"heis" | b"heim"
        ) {
            return true;
        }
    }
    Path::new(filename)
        .extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| matches!(e.to_lowercase().as_str(), "heic" | "heif"))
}

fn safe_stem(name: &str) -> String {
    let stem = Path::new(name)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("photo");
    let cleaned: String = stem
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric()
                || c == '_'
                || c == '-'
                || ('\u{4e00}'..='\u{9fff}').contains(&c)
            {
                c
            } else {
                '_'
            }
        })
        .collect();
    let trimmed = cleaned.trim_matches('_');
    if trimmed.is_empty() {
        "photo".to_string()
    } else {
        trimmed.chars().take(36).collect()
    }
}

fn apply_exif_orientation(img: DynamicImage, raw_bytes: &[u8]) -> DynamicImage {
    let mut cursor = Cursor::new(raw_bytes);
    let Ok(exif_data) = exif::Reader::new().read_from_container(&mut cursor) else {
        return img;
    };
    let Some(field) = exif_data.get_field(exif::Tag::Orientation, exif::In::PRIMARY) else {
        return img;
    };
    match field.value.get_uint(0) {
        Some(2) => img.fliph(),
        Some(3) => img.rotate180(),
        Some(4) => img.flipv(),
        Some(5) => img.rotate90().fliph(),
        Some(6) => img.rotate90(),
        Some(7) => img.rotate270().fliph(),
        Some(8) => img.rotate270(),
        _ => img,
    }
}

fn decode_image_any(raw_bytes: &[u8], filename: &str) -> Result<(DynamicImage, String), String> {
    if is_heif_bytes(raw_bytes, filename) {
        let decoded = heic_decoder::decode(raw_bytes)
            .map_err(|e| format!("HEIC decode failed: {e}"))?;
        let w = decoded.width as u32;
        let h = decoded.height as u32;
        if decoded.alpha.is_some() {
            let rgba = decoded
                .to_rgba8()
                .map_err(|e| format!("HEIC RGBA convert failed: {e}"))?;
            let buf = RgbaImage::from_raw(w, h, rgba.data)
                .ok_or_else(|| "Invalid HEIC RGBA buffer dimensions".to_string())?;
            return Ok((DynamicImage::ImageRgba8(buf), "HEIC".to_string()));
        } else {
            let rgb = decoded
                .to_rgb8()
                .map_err(|e| format!("HEIC RGB convert failed: {e}"))?;
            let buf = RgbImage::from_raw(w, h, rgb.data)
                .ok_or_else(|| "Invalid HEIC RGB buffer dimensions".to_string())?;
            return Ok((DynamicImage::ImageRgb8(buf), "HEIC".to_string()));
        }
    }

    let guessed = image::guess_format(raw_bytes).ok();
    let orig_fmt = guessed
        .map(|f| match f {
            ImageFormat::Png => "PNG",
            ImageFormat::Jpeg => "JPEG",
            ImageFormat::WebP => "WEBP",
            ImageFormat::Bmp => "BMP",
            ImageFormat::Gif => "GIF",
            ImageFormat::Tiff => "TIFF",
            _ => "IMG",
        })
        .unwrap_or_else(|| {
            Path::new(filename)
                .extension()
                .and_then(|e| e.to_str())
                .unwrap_or("IMG")
        })
        .to_uppercase();

    let img = image::load_from_memory(raw_bytes)
        .map_err(|e| format!("Image decode failed: {e}"))?;
    let oriented = apply_exif_orientation(img, raw_bytes);
    Ok((oriented, orig_fmt))
}

pub fn process_image_bytes(
    raw_bytes: &[u8],
    filename: &str,
    cache_dir: &Path,
) -> Result<Value, String> {
    let _ = fs::create_dir_all(cache_dir);
    let (img, orig_format) = decode_image_any(raw_bytes, filename)?;
    let width = img.width();
    let height = img.height();

    let item_id = Uuid::new_v4().simple().to_string()[..12].to_string();
    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let stem = safe_stem(filename);
    let out_name = format!("{stem}_{ts}_{}.png", &item_id[..6]);
    let out_path = cache_dir.join(&out_name);

    let mut png_bytes = Vec::new();
    img.write_to(&mut Cursor::new(&mut png_bytes), ImageFormat::Png)
        .map_err(|e| format!("PNG encode failed: {e}"))?;
    fs::write(&out_path, &png_bytes).map_err(|e| format!("Write PNG failed: {e}"))?;

    // Thumbnail (380px max, composited on dark bg if RGBA -> JPEG q82)
    let thumb = img.resize(380, 380, FilterType::Lanczos3);
    let thumb_rgb: RgbImage = match thumb {
        DynamicImage::ImageRgba8(rgba) => {
            let mut rgb = RgbImage::new(rgba.width(), rgba.height());
            for (x, y, px) in rgba.enumerate_pixels() {
                let a = px[3] as f32 / 255.0;
                let r = (px[0] as f32 * a + 28.0 * (1.0 - a)) as u8;
                let g = (px[1] as f32 * a + 28.0 * (1.0 - a)) as u8;
                let b = (px[2] as f32 * a + 32.0 * (1.0 - a)) as u8;
                rgb.put_pixel(x, y, Rgb([r, g, b]));
            }
            rgb
        }
        other => other.to_rgb8(),
    };

    let mut thumb_jpeg = Vec::new();
    {
        let mut enc = JpegEncoder::new_with_quality(&mut thumb_jpeg, 82);
        enc.encode_image(&thumb_rgb)
            .map_err(|e| format!("Thumb JPEG encode failed: {e}"))?;
    }
    let thumb_b64 = base64::engine::general_purpose::STANDARD.encode(&thumb_jpeg);

    let digest = hex::encode(Sha256::digest(&png_bytes));
    let original_name = if filename.is_empty() {
        out_name.clone()
    } else {
        filename.to_string()
    };

    Ok(json!({
        "id": item_id,
        "filePath": out_path.to_string_lossy().to_string(),
        "filename": out_name,
        "originalName": original_name,
        "originalFormat": orig_format,
        "convertedToPng": orig_format != "PNG",
        "width": width,
        "height": height,
        "sizeBytes": png_bytes.len(),
        "thumbDataUrl": format!("data:image/jpeg;base64,{thumb_b64}"),
        "sha256": digest,
        "heifSupported": true,
    }))
}

pub fn process_generic_file_bytes(
    raw_bytes: &[u8],
    filename: &str,
    files_dir: &Path,
) -> Result<Value, String> {
    let _ = fs::create_dir_all(files_dir);
    let orig_name = Path::new(if filename.is_empty() {
        "file.bin"
    } else {
        filename
    })
    .file_name()
    .and_then(|s| s.to_str())
    .unwrap_or("file.bin")
    .to_string();

    let ext_raw = Path::new(&orig_name)
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("");
    let safe_ext: String = ext_raw
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .take(15)
        .collect();
    let dot_ext = if safe_ext.is_empty() {
        String::new()
    } else {
        format!(".{safe_ext}")
    };

    let stem = safe_stem(&orig_name);
    let item_id = Uuid::new_v4().simple().to_string()[..12].to_string();
    let mut out_name = format!("{stem}{dot_ext}");
    let mut out_path = files_dir.join(&out_name);
    if out_path.exists() {
        out_name = format!("{stem}_{}{dot_ext}", &item_id[..6]);
        out_path = files_dir.join(&out_name);
    }

    fs::write(&out_path, raw_bytes).map_err(|e| format!("Write file failed: {e}"))?;
    let mime_type = mime_guess::from_path(&orig_name)
        .first_or_octet_stream()
        .essence_str()
        .to_string();
    let ext_label = if safe_ext.is_empty() {
        "FILE".to_string()
    } else {
        safe_ext.to_uppercase()
    };
    let digest = hex::encode(Sha256::digest(raw_bytes));

    Ok(json!({
        "id": item_id,
        "filePath": out_path.to_string_lossy().to_string(),
        "filename": out_name,
        "originalName": orig_name,
        "ext": ext_label,
        "mimeType": mime_type,
        "sizeBytes": raw_bytes.len(),
        "sha256": digest,
    }))
}

pub fn make_dib_bytes(image_path: &Path) -> Result<Vec<u8>, String> {
    let raw = fs::read(image_path).map_err(|e| e.to_string())?;
    let (img, _) = decode_image_any(&raw, image_path.to_str().unwrap_or(""))?;
    let rgb: RgbImage = match img {
        DynamicImage::ImageRgba8(rgba) => {
            let mut out = RgbImage::new(rgba.width(), rgba.height());
            for (x, y, px) in rgba.enumerate_pixels() {
                let a = px[3] as f32 / 255.0;
                let r = (px[0] as f32 * a + 255.0 * (1.0 - a)) as u8;
                let g = (px[1] as f32 * a + 255.0 * (1.0 - a)) as u8;
                let b = (px[2] as f32 * a + 255.0 * (1.0 - a)) as u8;
                out.put_pixel(x, y, Rgb([r, g, b]));
            }
            out
        }
        other => other.to_rgb8(),
    };
    let mut bmp = Vec::new();
    DynamicImage::ImageRgb8(rgb)
        .write_to(&mut Cursor::new(&mut bmp), ImageFormat::Bmp)
        .map_err(|e| format!("BMP encode failed: {e}"))?;
    if bmp.len() <= 14 {
        return Err("Invalid BMP output".to_string());
    }
    Ok(bmp[14..].to_vec())
}

pub fn prune_cache(cache_dir: &Path, max_age_days: u64, max_files: usize) {
    let Ok(entries) = fs::read_dir(cache_dir) else {
        return;
    };
    let mut files: Vec<(std::path::PathBuf, SystemTime)> = entries
        .filter_map(|e| e.ok())
        .filter_map(|e| {
            let meta = e.metadata().ok()?;
            if !meta.is_file() {
                return None;
            }
            let modified = meta.modified().unwrap_or(UNIX_EPOCH);
            Some((e.path(), modified))
        })
        .collect();

    files.sort_by(|a, b| b.1.cmp(&a.1));
    let cutoff = SystemTime::now()
        .checked_sub(Duration::from_secs(max_age_days * 86400))
        .unwrap_or(UNIX_EPOCH);

    for (idx, (path, mtime)) in files.into_iter().enumerate() {
        if idx >= max_files || mtime < cutoff {
            let _ = fs::remove_file(path);
        }
    }
}
