import io
import ipaddress
import platform
import socket
import subprocess
import time
from typing import Any, Dict, List, Optional

import qrcode
import qrcode.image.svg

_LAN_CACHE: Dict[str, Any] = {"ts": 0.0, "data": []}
_LAN_CACHE_TTL = 10.0


VIRTUAL_KEYWORDS = (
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
)


def _is_usable_lan_ip(ip_str: str) -> bool:
    try:
        ip = ipaddress.IPv4Address(ip_str)
    except Exception:
        return False
    if ip.is_loopback or ip.is_link_local or ip.is_multicast or ip.is_unspecified:
        return False
    # Filter common proxy fake-ip range 198.18.0.0/15
    if ip in ipaddress.IPv4Network("198.18.0.0/15"):
        return False
    return ip.is_private


def _get_default_route_ip() -> Optional[str]:
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.settimeout(0.5)
        s.connect(("223.5.5.5", 80))
        ip = s.getsockname()[0]
        if _is_usable_lan_ip(ip):
            return ip
    except Exception:
        pass
    finally:
        try:
            s.close()
        except Exception:
            pass
    return None


def _parse_windows_adapters() -> List[Dict[str, Any]]:
    """Query Windows IPv4 addresses with adapter names via PowerShell (fallback to socket)."""
    results: List[Dict[str, Any]] = []
    try:
        ps = (
            "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; "
            "Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | "
            "Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' } | "
            "Select-Object InterfaceAlias,IPAddress,PrefixOrigin | ConvertTo-Json -Compress"
        )
        proc = subprocess.run(
            ["powershell", "-NoProfile", "-Command", ps],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=4,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        if proc.returncode == 0 and proc.stdout.strip():
            import json

            parsed = json.loads(proc.stdout.strip())
            if isinstance(parsed, dict):
                parsed = [parsed]
            for item in parsed:
                ip = str(item.get("IPAddress") or "").strip()
                alias = str(item.get("InterfaceAlias") or "Network").strip()
                if not _is_usable_lan_ip(ip):
                    continue
                lower_alias = alias.lower()
                is_virtual = any(k in lower_alias for k in VIRTUAL_KEYWORDS)
                is_wifi_or_eth = any(
                    k in lower_alias for k in ("wi-fi", "wifi", "wlan", "ethernet", "以太网", "无线")
                )
                results.append(
                    {
                        "ip": ip,
                        "name": alias,
                        "isVirtual": is_virtual,
                        "isPhysical": is_wifi_or_eth and not is_virtual,
                    }
                )
    except Exception:
        pass
    return results


def list_lan_candidates(force: bool = False) -> List[Dict[str, Any]]:
    now = time.time()
    if not force and _LAN_CACHE["data"] and (now - _LAN_CACHE["ts"]) < _LAN_CACHE_TTL:
        return list(_LAN_CACHE["data"])

    default_ip = _get_default_route_ip()
    adapters = _parse_windows_adapters()

    seen = set()
    candidates: List[Dict[str, Any]] = []
    for item in adapters:
        ip = item["ip"]
        if ip in seen:
            continue
        seen.add(ip)
        score = 0
        if ip == default_ip:
            score += 100
        if item.get("isPhysical"):
            score += 40
        if item.get("isVirtual"):
            score -= 60
        if ip.startswith("192.168."):
            score += 15
        elif ip.startswith("10."):
            score += 10
        item["score"] = score
        item["preferred"] = False
        candidates.append(item)

    if default_ip and default_ip not in seen:
        seen.add(default_ip)
        candidates.append(
            {
                "ip": default_ip,
                "name": "Primary LAN",
                "isVirtual": False,
                "isPhysical": True,
                "score": 110,
                "preferred": False,
            }
        )

    # Socket fallback if PowerShell returned nothing
    if not candidates:
        try:
            for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
                ip = info[4][0]
                if ip not in seen and _is_usable_lan_ip(ip):
                    seen.add(ip)
                    candidates.append(
                        {
                            "ip": ip,
                            "name": "Local Network",
                            "isVirtual": False,
                            "isPhysical": True,
                            "score": 50,
                            "preferred": False,
                        }
                    )
        except Exception:
            pass

    candidates.sort(key=lambda x: x["score"], reverse=True)
    if candidates:
        candidates[0]["preferred"] = True
    _LAN_CACHE["ts"] = time.time()
    _LAN_CACHE["data"] = list(candidates)
    return candidates


def get_best_lan_ip(preferred_ip: Optional[str] = None) -> str:
    candidates = list_lan_candidates()
    if preferred_ip:
        for c in candidates:
            if c["ip"] == preferred_ip:
                return preferred_ip
    if candidates:
        return candidates[0]["ip"]
    return "127.0.0.1"


def get_device_name() -> str:
    return platform.node() or socket.gethostname() or "Windows PC"


def make_qr_svg(content: str) -> str:
    qr = qrcode.QRCode(
        version=None,
        error_correction=qrcode.constants.ERROR_CORRECT_M,
        box_size=8,
        border=2,
    )
    qr.add_data(content)
    qr.make(fit=True)
    img = qr.make_image(image_factory=qrcode.image.svg.SvgPathImage)
    buf = io.BytesIO()
    img.save(buf)
    return buf.getvalue().decode("utf-8")


def get_firewall_command(port: int) -> str:
    return (
        f'New-NetFirewallRule -DisplayName "DropMate LAN ({port})" '
        f'-Direction Inbound -Protocol TCP -LocalPort {int(port)} '
        f'-Action Allow -Profile Private,Domain'
    )


def add_firewall_rule_elevated(port: int) -> Dict[str, Any]:
    """Prompt UAC to add inbound TCP firewall rule for DropMate LAN port."""
    cmd = get_firewall_command(port)
    try:
        # Remove old rule with same name first, then add cleanly
        full = (
            f'Remove-NetFirewallRule -DisplayName "DropMate LAN ({port})" -ErrorAction SilentlyContinue; '
            + cmd
        )
        subprocess.Popen(
            [
                "powershell",
                "-NoProfile",
                "-Command",
                f'Start-Process powershell -Verb RunAs -ArgumentList \'-NoProfile -Command "{full}"\'',
            ],
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        return {"ok": True, "command": cmd}
    except Exception as exc:
        return {"ok": False, "error": str(exc), "command": cmd}
