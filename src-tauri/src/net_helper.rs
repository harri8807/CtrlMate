use percent_encoding::{utf8_percent_encode, NON_ALPHANUMERIC};
use qrcode::render::svg;
use qrcode::{EcLevel, QrCode};
use serde::Serialize;
use std::collections::HashSet;
use std::net::{IpAddr, Ipv4Addr, UdpSocket};
use std::process::Command;
use std::sync::{LazyLock, Mutex};
use std::time::{Duration, Instant};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x08000000;

const VIRTUAL_KEYWORDS: &[&str] = &[
    "vethernet",
    "wsl",
    "hyper-v",
    "docker",
    "vmware",
    "virtualbox",
    "vbox",
    "loopback",
    "tailscale",
    "zerotier",
    "wireguard",
    "wintun",
    "clash",
    "mihomo",
    "sing-box",
    "tap-windows",
    "bluetooth",
];

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LanCandidate {
    pub ip: String,
    pub name: String,
    pub is_virtual: bool,
    pub is_physical: bool,
    pub score: i32,
    pub preferred: bool,
}

static LAN_CACHE: LazyLock<Mutex<(Option<Instant>, Vec<LanCandidate>)>> =
    LazyLock::new(|| Mutex::new((None, Vec::new())));

fn is_usable_lan_ip(ip: Ipv4Addr) -> bool {
    if ip.is_loopback() || ip.is_link_local() || ip.is_multicast() || ip.is_unspecified() {
        return false;
    }
    let oct = ip.octets();
    // Filter Clash / Mihomo fake-ip range 198.18.0.0/15
    if oct[0] == 198 && (oct[1] == 18 || oct[1] == 19) {
        return false;
    }
    ip.is_private()
}

fn get_default_route_ip() -> Option<Ipv4Addr> {
    let sock = UdpSocket::bind("0.0.0.0:0").ok()?;
    let _ = sock.set_read_timeout(Some(Duration::from_millis(500)));
    sock.connect("223.5.5.5:80").ok()?;
    match sock.local_addr().ok()?.ip() {
        IpAddr::V4(v4) if is_usable_lan_ip(v4) => Some(v4),
        _ => None,
    }
}

pub fn list_lan_candidates(force: bool) -> Vec<LanCandidate> {
    if !force {
        if let Ok(guard) = LAN_CACHE.lock() {
            if let Some(ts) = guard.0 {
                if ts.elapsed() < Duration::from_secs(10) && !guard.1.is_empty() {
                    return guard.1.clone();
                }
            }
        }
    }

    let default_ip = get_default_route_ip();
    let mut seen = HashSet::new();
    let mut candidates = Vec::new();

    if let Ok(adapters) = ipconfig::get_adapters() {
        for adapter in adapters {
            if adapter.oper_status() != ipconfig::OperStatus::IfOperStatusUp {
                continue;
            }
            let alias = adapter.friendly_name().to_string();
            let desc = adapter.description().to_string();
            let lower = format!("{} {}", alias.to_lowercase(), desc.to_lowercase());
            let is_virtual = VIRTUAL_KEYWORDS.iter().any(|k| lower.contains(k));
            let is_wifi_or_eth = ["wi-fi", "wifi", "wlan", "ethernet", "以太网", "无线"]
                .iter()
                .any(|k| lower.contains(k));
            let is_physical = is_wifi_or_eth && !is_virtual;

            for ip_addr in adapter.ip_addresses() {
                if let IpAddr::V4(v4) = *ip_addr {
                    if !is_usable_lan_ip(v4) {
                        continue;
                    }
                    let ip_str = v4.to_string();
                    if !seen.insert(ip_str.clone()) {
                        continue;
                    }
                    let mut score = 0i32;
                    if default_ip == Some(v4) {
                        score += 100;
                    }
                    if is_physical {
                        score += 40;
                    }
                    if is_virtual {
                        score -= 60;
                    }
                    if ip_str.starts_with("192.168.") {
                        score += 15;
                    } else if ip_str.starts_with("10.") {
                        score += 10;
                    }
                    candidates.push(LanCandidate {
                        ip: ip_str,
                        name: if alias.is_empty() {
                            "Network".to_string()
                        } else {
                            alias.clone()
                        },
                        is_virtual,
                        is_physical,
                        score,
                        preferred: false,
                    });
                }
            }
        }
    }

    if let Some(def) = default_ip {
        let s = def.to_string();
        if seen.insert(s.clone()) {
            candidates.push(LanCandidate {
                ip: s,
                name: "Primary LAN".to_string(),
                is_virtual: false,
                is_physical: true,
                score: 110,
                preferred: false,
            });
        }
    }

    candidates.sort_by(|a, b| b.score.cmp(&a.score));
    if let Some(first) = candidates.first_mut() {
        first.preferred = true;
    }

    if let Ok(mut guard) = LAN_CACHE.lock() {
        *guard = (Some(Instant::now()), candidates.clone());
    }
    candidates
}

pub fn get_best_lan_ip(preferred_ip: &str) -> String {
    let candidates = list_lan_candidates(false);
    if !preferred_ip.is_empty() && candidates.iter().any(|c| c.ip == preferred_ip) {
        return preferred_ip.to_string();
    }
    candidates
        .first()
        .map(|c| c.ip.clone())
        .unwrap_or_else(|| "127.0.0.1".to_string())
}

pub fn get_device_name() -> String {
    std::env::var("COMPUTERNAME")
        .or_else(|_| std::env::var("HOSTNAME"))
        .ok()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "Windows PC".to_string())
}

pub fn make_qr_svg(content: &str) -> String {
    match QrCode::with_error_correction_level(content.as_bytes(), EcLevel::M) {
        Ok(code) => code
            .render::<svg::Color>()
            .min_dimensions(180, 180)
            .quiet_zone(true)
            .dark_color(svg::Color("#111114"))
            .light_color(svg::Color("#ffffff"))
            .build(),
        Err(_) => String::new(),
    }
}

pub fn url_encode(s: &str) -> String {
    utf8_percent_encode(s, NON_ALPHANUMERIC).to_string()
}

pub fn get_firewall_command(port: u16) -> String {
    format!(
        r#"New-NetFirewallRule -DisplayName "CtrlMate LAN ({port})" -Direction Inbound -Protocol TCP -LocalPort {port} -Action Allow -Profile Private,Domain"#
    )
}

pub fn add_firewall_rule_elevated(port: u16) -> Result<String, String> {
    let cmd = get_firewall_command(port);
    let full = format!(
        r#"Remove-NetFirewallRule -DisplayName "CtrlMate LAN ({port})" -ErrorAction SilentlyContinue; {cmd}"#
    );
    let mut proc = Command::new("powershell");
    proc.args([
        "-NoProfile",
        "-Command",
        &format!(
            r#"Start-Process powershell -Verb RunAs -ArgumentList '-NoProfile -Command "{full}"'"#
        ),
    ]);
    #[cfg(windows)]
    proc.creation_flags(CREATE_NO_WINDOW);
    proc.spawn().map_err(|e| e.to_string())?;
    Ok(cmd)
}
