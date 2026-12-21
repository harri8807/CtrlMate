use crate::mobile_web::{render_mobile_html, APPLE_TOUCH_ICON_PNG};
use crate::net_helper::url_encode;
use crate::service::CtrlMateService;
use crate::state::now_secs;
use axum::body::Bytes;
use axum::extract::{DefaultBodyLimit, Multipart, Path as AxumPath, Query, State};
use axum::http::{header, HeaderMap, StatusCode};
use axum::response::{Html, IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use percent_encoding::percent_decode_str;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::fs;
use std::net::SocketAddr;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use tokio::sync::oneshot;
use tower_http::cors::CorsLayer;

pub struct LanServerHandle {
    shutdown_tx: Mutex<Option<oneshot::Sender<()>>>,
}

impl LanServerHandle {
    pub fn new() -> Self {
        Self {
            shutdown_tx: Mutex::new(None),
        }
    }

    pub fn stop(&self) {
        if let Ok(mut g) = self.shutdown_tx.lock() {
            if let Some(tx) = g.take() {
                let _ = tx.send(());
            }
        }
    }

    pub async fn start(&self, svc: Arc<CtrlMateService>, port: u16) -> Result<(), String> {
        self.stop();

        let app = Router::new()
            .route("/apple-touch-icon.png", get(handle_icon))
            .route("/apple-touch-icon-precomposed.png", get(handle_icon))
            .route("/favicon.png", get(handle_icon))
            .route("/favicon.ico", get(handle_icon))
            .route("/manifest.json", get(handle_manifest))
            .route("/api/ping", get(handle_ping))
            .route("/api/pull", get(handle_pull))
            .route("/api/sync", post(handle_sync))
            .route("/api/push/text", post(handle_push_text))
            .route("/api/push/image", post(handle_push_file_or_image))
            .route("/api/push/file", post(handle_push_file_or_image))
            .route("/api/history", get(handle_history))
            .route("/api/file/{item_id}", get(handle_file))
            .route("/m", get(handle_mobile_page))
            .route("/", get(handle_mobile_page))
            .layer(DefaultBodyLimit::max(150 * 1024 * 1024))
            .layer(CorsLayer::permissive())
            .with_state(svc.clone());

        let addr = SocketAddr::from(([0, 0, 0, 0], port));
        let listener = match tokio::net::TcpListener::bind(addr).await {
            Ok(l) => l,
            Err(e) => {
                if let Ok(mut st) = svc.state.lock() {
                    st.lan_running = false;
                    st.lan_error = Some(e.to_string());
                }
                return Err(e.to_string());
            }
        };

        let (tx, rx) = oneshot::channel::<()>();
        if let Ok(mut g) = self.shutdown_tx.lock() {
            *g = Some(tx);
        }
        if let Ok(mut st) = svc.state.lock() {
            st.lan_running = true;
            st.lan_error = None;
        }

        tokio::spawn(async move {
            let _ = axum::serve(listener, app)
                .with_graceful_shutdown(async {
                    let _ = rx.await;
                })
                .await;
        });

        Ok(())
    }
}

fn check_auth(svc: &CtrlMateService, headers: &HeaderMap, query: &HashMap<String, String>) -> bool {
    let expected = svc.state.lock().unwrap().config.token.clone();
    if expected.is_empty() {
        return true;
    }
    let from_hdr = headers
        .get("X-CtrlMate-Token")
        .or_else(|| headers.get("X-DropMate-Token"))
        .and_then(|v| v.to_str().ok())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());

    let provided = from_hdr
        .or_else(|| query.get("token").map(|s| s.trim().to_string()).filter(|s| !s.is_empty()))
        .or_else(|| {
            headers
                .get(header::AUTHORIZATION)
                .and_then(|v| v.to_str().ok())
                .and_then(|s| s.strip_prefix("Bearer ").or_else(|| s.strip_prefix("bearer ")))
                .map(|s| s.trim().to_string())
        })
        .unwrap_or_default();

    provided == expected
}

fn unauthorized() -> Response {
    (
        StatusCode::UNAUTHORIZED,
        Json(json!({ "ok": false, "error": "Unauthorized: invalid CtrlMate token" })),
    )
        .into_response()
}

async fn handle_icon() -> Response {
    (
        StatusCode::OK,
        [
            (header::CONTENT_TYPE, "image/png"),
            (header::CACHE_CONTROL, "public, max-age=86400"),
        ],
        APPLE_TOUCH_ICON_PNG,
    )
        .into_response()
}

async fn handle_manifest(Query(query): Query<HashMap<String, String>>) -> Response {
    let tok = query.get("token").map(|s| s.trim()).unwrap_or("");
    let start_url = if tok.is_empty() {
        "/m".to_string()
    } else {
        format!("/m?token={}", url_encode(tok))
    };
    (
        StatusCode::OK,
        [(header::CACHE_CONTROL, "no-cache")],
        Json(json!({
            "name": "CtrlMate",
            "short_name": "CtrlMate",
            "start_url": start_url,
            "display": "standalone",
            "background_color": "#f2f2f7",
            "theme_color": "#007aff",
            "icons": [{
                "src": "/apple-touch-icon.png",
                "sizes": "180x180",
                "type": "image/png",
                "purpose": "any maskable"
            }]
        })),
    )
        .into_response()
}

async fn handle_ping(State(svc): State<Arc<CtrlMateService>>) -> Response {
    let st = svc.get_connection_state(false);
    Json(json!({
        "ok": true,
        "app": "CtrlMate",
        "version": st.get("version"),
        "deviceName": st.get("deviceName"),
        "lanIp": st.get("lanIp"),
        "port": st.get("port"),
        "ts": now_secs(),
    }))
    .into_response()
}

async fn handle_mobile_page(
    State(svc): State<Arc<CtrlMateService>>,
    headers: HeaderMap,
    Query(query): Query<HashMap<String, String>>,
) -> Response {
    if !check_auth(&svc, &headers, &query) {
        return (
            StatusCode::UNAUTHORIZED,
            Html("<h1>CtrlMate</h1><p>请扫描电脑端 CtrlMate 配对向导中的二维码打开。</p>"),
        )
            .into_response();
    }
    let st = svc.get_connection_state(false);
    let html = render_mobile_html(
        st.get("deviceName").and_then(|v| v.as_str()).unwrap_or("Windows PC"),
        st.get("token").and_then(|v| v.as_str()).unwrap_or(""),
        st.get("lanUrl").and_then(|v| v.as_str()).unwrap_or(""),
    );
    Html(html).into_response()
}

async fn handle_pull(
    State(svc): State<Arc<CtrlMateService>>,
    headers: HeaderMap,
    Query(query): Query<HashMap<String, String>>,
) -> Response {
    if !check_auth(&svc, &headers, &query) {
        return unauthorized();
    }
    let item = svc.state.lock().unwrap().latest_pc_item.clone();
    let raw_mode = query
        .get("raw")
        .map(|s| s.to_lowercase())
        .unwrap_or_default();

    if raw_mode == "1" || raw_mode == "text" {
        let text = item
            .as_ref()
            .and_then(|it| {
                if it.get("kind").and_then(|k| k.as_str()) == Some("text") {
                    it.get("text").and_then(|t| t.as_str())
                } else {
                    it.get("ocrText").and_then(|t| t.as_str())
                }
            })
            .unwrap_or("")
            .to_string();
        return (
            StatusCode::OK,
            [(header::CONTENT_TYPE, "text/plain; charset=utf-8")],
            text,
        )
            .into_response();
    }

    if raw_mode == "image" || raw_mode == "file" {
        if let Some(ref it) = item {
            if let Some(fp) = it.get("filePath").and_then(|v| v.as_str()) {
                let p = PathBuf::from(fp);
                if let Ok(bytes) = fs::read(&p) {
                    let fname = it
                        .get("originalName")
                        .or_else(|| it.get("filename"))
                        .and_then(|v| v.as_str())
                        .unwrap_or("CtrlMate_File");
                    let mime = mime_guess::from_path(&p)
                        .first_or_octet_stream()
                        .essence_str()
                        .to_string();
                    let mut resp_headers = HeaderMap::new();
                    if let Ok(v) = mime.parse() {
                        resp_headers.insert(header::CONTENT_TYPE, v);
                    }
                    if it.get("kind").and_then(|k| k.as_str()) == Some("file") {
                        if let Ok(v) = format!("attachment; filename*=UTF-8''{}", url_encode(fname)).parse() {
                            resp_headers.insert(header::CONTENT_DISPOSITION, v);
                        }
                    }
                    return (StatusCode::OK, resp_headers, bytes).into_response();
                }
            }
        }
        return StatusCode::NO_CONTENT.into_response();
    }

    Json(json!({ "ok": true, "item": item })).into_response()
}

async fn handle_push_text(
    State(svc): State<Arc<CtrlMateService>>,
    headers: HeaderMap,
    Query(query): Query<HashMap<String, String>>,
    body: Bytes,
) -> Response {
    if !check_auth(&svc, &headers, &query) {
        return unauthorized();
    }
    let ctype = headers
        .get(header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_lowercase();

    let text = if ctype.contains("json") {
        serde_json::from_slice::<Value>(&body)
            .ok()
            .and_then(|v| v.get("text").and_then(|t| t.as_str()).map(|s| s.to_string()))
            .unwrap_or_else(|| String::from_utf8_lossy(&body).to_string())
    } else {
        String::from_utf8_lossy(&body).to_string()
    }
    .trim_matches('\0')
    .to_string();

    if text.is_empty() {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "ok": false, "error": "Empty text" })),
        )
            .into_response();
    }

    let item = svc.handle_incoming_text(text, "lan").await;
    Json(json!({ "ok": true, "action": "pushed", "channel": "lan", "item": item })).into_response()
}

async fn handle_sync(
    State(svc): State<Arc<CtrlMateService>>,
    headers: HeaderMap,
    Query(query): Query<HashMap<String, String>>,
    body: Bytes,
) -> Response {
    if !check_auth(&svc, &headers, &query) {
        return unauthorized();
    }
    let ctype = headers
        .get(header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_lowercase();
    let mut mode = query
        .get("mode")
        .map(|s| s.to_lowercase())
        .unwrap_or_else(|| "auto".to_string());

    let text = if ctype.contains("json") {
        if let Ok(v) = serde_json::from_slice::<Value>(&body) {
            if let Some(m) = v.get("mode").and_then(|m| m.as_str()) {
                mode = m.to_lowercase();
            }
            v.get("text")
                .and_then(|t| t.as_str())
                .unwrap_or("")
                .to_string()
        } else {
            String::from_utf8_lossy(&body).to_string()
        }
    } else {
        String::from_utf8_lossy(&body).to_string()
    };

    let result = svc.handle_smart_sync(text, &mode, "lan").await;
    if query.get("raw").map(|s| s.as_str()) == Some("1") {
        if result.get("action").and_then(|v| v.as_str()) == Some("pulled") {
            let kind = result.get("kind").and_then(|v| v.as_str()).unwrap_or("");
            if (kind == "image" || kind == "file")
                && result.get("filePath").and_then(|v| v.as_str()).is_some()
            {
                let p = PathBuf::from(result.get("filePath").and_then(|v| v.as_str()).unwrap());
                if let Ok(bytes) = fs::read(&p) {
                    let fname = result
                        .get("filename")
                        .and_then(|v| v.as_str())
                        .unwrap_or("CtrlMate_File");
                    let mime = mime_guess::from_path(&p)
                        .first_or_octet_stream()
                        .essence_str()
                        .to_string();
                    let mut rh = HeaderMap::new();
                    if let Ok(v) = mime.parse() {
                        rh.insert(header::CONTENT_TYPE, v);
                    }
                    if kind == "file" {
                        if let Ok(v) = format!("attachment; filename*=UTF-8''{}", url_encode(fname)).parse() {
                            rh.insert(header::CONTENT_DISPOSITION, v);
                        }
                    }
                    return (StatusCode::OK, rh, bytes).into_response();
                }
            }
            if let Some(txt) = result.get("text").and_then(|v| v.as_str()) {
                return (
                    StatusCode::OK,
                    [(header::CONTENT_TYPE, "text/plain; charset=utf-8")],
                    txt.to_string(),
                )
                    .into_response();
            }
        }
        return (
            StatusCode::OK,
            [(header::CONTENT_TYPE, "text/plain; charset=utf-8")],
            String::new(),
        )
            .into_response();
    }

    Json(result).into_response()
}

async fn handle_push_file_or_image(
    State(svc): State<Arc<CtrlMateService>>,
    headers: HeaderMap,
    Query(query): Query<HashMap<String, String>>,
    req: axum::extract::Request,
) -> Response {
    if !check_auth(&svc, &headers, &query) {
        return unauthorized();
    }

    let ctype = headers
        .get(header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_string();

    let mut filename = headers
        .get("X-Filename")
        .and_then(|v| v.to_str().ok())
        .map(|s| s.to_string())
        .or_else(|| query.get("filename").cloned())
        .unwrap_or_default();
    let mut part_ctype = ctype.clone();
    let mut batch_id = headers
        .get("X-Batch-Id")
        .and_then(|v| v.to_str().ok())
        .map(|s| s.to_string())
        .or_else(|| query.get("batch_id").cloned());
    let mut index: usize = headers
        .get("X-Batch-Index")
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.parse().ok())
        .or_else(|| query.get("index").and_then(|s| s.parse().ok()))
        .unwrap_or(1);
    let mut total: usize = headers
        .get("X-Batch-Total")
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.parse().ok())
        .or_else(|| query.get("total").and_then(|s| s.parse().ok()))
        .unwrap_or(1);
    let mut raw_bytes: Vec<u8> = Vec::new();

    if ctype.to_lowercase().contains("multipart") {
        let mut mp = match <Multipart as axum::extract::FromRequest<Arc<CtrlMateService>>>::from_request(req, &svc).await {
            Ok(m) => m,
            Err(e) => {
                return (
                    StatusCode::BAD_REQUEST,
                    Json(json!({ "ok": false, "error": format!("Multipart parse error: {e}") })),
                )
                    .into_response();
            }
        };
        while let Ok(Some(field)) = mp.next_field().await {
            let name = field.name().unwrap_or("").to_string();
            let field_fname = field.file_name().map(|s| s.to_string());
            let field_ctype = field.content_type().map(|s| s.to_string());
            if matches!(name.as_str(), "file" | "photo" | "image") || field_fname.is_some() {
                if let Some(fnm) = field_fname {
                    filename = fnm;
                }
                if let Some(ct) = field_ctype {
                    part_ctype = ct;
                }
                if let Ok(b) = field.bytes().await {
                    raw_bytes = b.to_vec();
                }
            } else if name == "batch_id" {
                if let Ok(t) = field.text().await {
                    let t = t.trim().to_string();
                    if !t.is_empty() {
                        batch_id = Some(t);
                    }
                }
            } else if name == "index" {
                if let Ok(t) = field.text().await {
                    if let Ok(n) = t.trim().parse() {
                        index = n;
                    }
                }
            } else if name == "total" {
                if let Ok(t) = field.text().await {
                    if let Ok(n) = t.trim().parse() {
                        total = n;
                    }
                }
            }
        }
    } else {
        match axum::body::to_bytes(req.into_body(), 150 * 1024 * 1024).await {
            Ok(b) => raw_bytes = b.to_vec(),
            Err(e) => {
                return (
                    StatusCode::BAD_REQUEST,
                    Json(json!({ "ok": false, "error": format!("Read body failed: {e}") })),
                )
                    .into_response();
            }
        }
    }

    if raw_bytes.is_empty() {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "ok": false, "error": "Empty upload payload" })),
        )
            .into_response();
    }

    if filename.is_empty() {
        let ext = if part_ctype.to_lowercase().contains("heic") {
            "heic"
        } else if part_ctype.to_lowercase().contains("png") {
            "png"
        } else if part_ctype.to_lowercase().contains("jpeg") {
            "jpg"
        } else {
            "bin"
        };
        filename = format!("iphone_file.{ext}");
    } else {
        filename = percent_decode_str(&filename).decode_utf8_lossy().to_string();
    }

    match svc
        .handle_incoming_file(raw_bytes, filename, part_ctype, "lan", batch_id, index, total)
        .await
    {
        Ok(item) => Json(json!({ "ok": true, "channel": "lan", "item": item })).into_response(),
        Err(e) => (
            StatusCode::BAD_REQUEST,
            Json(json!({ "ok": false, "error": format!("Upload failed: {e}") })),
        )
            .into_response(),
    }
}

async fn handle_history(
    State(svc): State<Arc<CtrlMateService>>,
    headers: HeaderMap,
    Query(query): Query<HashMap<String, String>>,
) -> Response {
    if !check_auth(&svc, &headers, &query) {
        return unauthorized();
    }
    let items: Vec<Value> = svc
        .state
        .lock()
        .unwrap()
        .history
        .iter()
        .take(30)
        .cloned()
        .collect();
    Json(json!({ "ok": true, "items": items })).into_response()
}

async fn handle_file(
    State(svc): State<Arc<CtrlMateService>>,
    headers: HeaderMap,
    Query(query): Query<HashMap<String, String>>,
    AxumPath(item_id): AxumPath<String>,
) -> Response {
    if !check_auth(&svc, &headers, &query) {
        return unauthorized();
    }
    let p_opt = svc.state.lock().unwrap().find_file_by_id(&item_id);
    let Some(p) = p_opt.filter(|p| p.exists()) else {
        return (StatusCode::NOT_FOUND, "File not found").into_response();
    };
    let Ok(bytes) = fs::read(&p) else {
        return (StatusCode::NOT_FOUND, "File unreadable").into_response();
    };
    let mime = mime_guess::from_path(&p)
        .first_or_octet_stream()
        .essence_str()
        .to_string();
    let mut rh = HeaderMap::new();
    if let Ok(v) = mime.parse() {
        rh.insert(header::CONTENT_TYPE, v);
    }
    if query.get("download").map(|s| s.as_str()) == Some("1") {
        let fname = p.file_name().and_then(|s| s.to_str()).unwrap_or("CtrlMate_File");
        if let Ok(v) = format!("attachment; filename*=UTF-8''{}", url_encode(fname)).parse() {
            rh.insert(header::CONTENT_DISPOSITION, v);
        }
    }
    (StatusCode::OK, rh, bytes).into_response()
}
