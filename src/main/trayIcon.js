const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { nativeImage } = require('electron');

const ASSETS_DIR = path.resolve(__dirname, '..', 'assets');
const cachedImages = new Map();

function loadAssetImage(filename, resizeSize = null) {
  const cacheKey = `${filename}:${resizeSize || 'orig'}`;
  if (cachedImages.has(cacheKey)) return cachedImages.get(cacheKey);
  const fullPath = path.join(ASSETS_DIR, filename);
  if (!fs.existsSync(fullPath)) return null;
  try {
    let img = nativeImage.createFromPath(fullPath);
    if (!img || img.isEmpty()) return null;
    if (resizeSize) {
      img = img.resize({ width: resizeSize, height: resizeSize, quality: 'best' });
    }
    cachedImages.set(cacheKey, img);
    return img;
  } catch {
    return null;
  }
}

function getAppIconPath() {
  const icoPath = path.join(ASSETS_DIR, 'icon.ico');
  if (fs.existsSync(icoPath)) return icoPath;
  const pngPath = path.join(ASSETS_DIR, 'icon.png');
  if (fs.existsSync(pngPath)) return pngPath;
  return undefined;
}

function createAppIcon() {
  return loadAssetImage('icon.png') || createFallbackTrayIcon(true, false);
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodeRgbaToPng(rgba, w, h) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const idat = zlib.deflateSync(raw);
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]);
}

// Fallback pure-JS 32x32 CtrlMate system tray icon if asset files are unavailable
function createFallbackTrayIcon(online = true, relayActive = false) {
  const w = 32;
  const h = 32;
  const rgba = Buffer.alloc(w * h * 4, 0);

  const setPixel = (x, y, r, g, b, a = 255) => {
    if (x < 0 || x >= w || y < 0 || y >= h) return;
    const idx = (y * w + x) * 4;
    const prevA = rgba[idx + 3] / 255;
    const newA = a / 255;
    const outA = newA + prevA * (1 - newA);
    if (outA <= 0) return;
    rgba[idx] = Math.round((r * newA + rgba[idx] * prevA * (1 - newA)) / outA);
    rgba[idx + 1] = Math.round((g * newA + rgba[idx + 1] * prevA * (1 - newA)) / outA);
    rgba[idx + 2] = Math.round((b * newA + rgba[idx + 2] * prevA * (1 - newA)) / outA);
    rgba[idx + 3] = Math.round(outA * 255);
  };

  const fillCircle = (cx, cy, radius, r, g, b, a = 255) => {
    for (let y = Math.floor(cy - radius - 1); y <= Math.ceil(cy + radius + 1); y++) {
      for (let x = Math.floor(cx - radius - 1); x <= Math.ceil(cx + radius + 1); x++) {
        const d = Math.hypot(x - cx, y - cy);
        if (d <= radius) {
          setPixel(x, y, r, g, b, a);
        } else if (d <= radius + 0.9) {
          setPixel(x, y, r, g, b, Math.round(a * (1 - (d - radius) / 0.9)));
        }
      }
    }
  };

  const drawArcRing = (cx, cy, radius, thickness, r, g, b) => {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const dx = x - cx;
        const dy = y - cy;
        const dist = Math.hypot(dx, dy);
        const angle = Math.atan2(dy, dx);
        if (angle > 1.02 && angle < 2.12) continue;
        const delta = Math.abs(dist - radius);
        if (delta <= thickness / 2) {
          setPixel(x, y, r, g, b, 255);
        } else if (delta <= thickness / 2 + 0.85) {
          const alpha = Math.round(255 * (1 - (delta - thickness / 2) / 0.85));
          setPixel(x, y, r, g, b, alpha);
        }
      }
    }
  };

  const bgCol = online ? [10, 132, 255] : [110, 115, 128];
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const rx = Math.max(0, Math.abs(x - 15.5) - 7.5);
      const ry = Math.max(0, Math.abs(y - 15.5) - 7.5);
      const d = Math.hypot(rx, ry);
      if (d <= 6.5) {
        setPixel(x, y, bgCol[0], bgCol[1], bgCol[2], 255);
      } else if (d <= 7.4) {
        setPixel(x, y, bgCol[0], bgCol[1], bgCol[2], Math.round(255 * (1 - (d - 6.5) / 0.9)));
      }
    }
  }

  drawArcRing(15.5, 16.5, 9.2, 2.2, 255, 255, 255);
  drawArcRing(15.5, 16.5, 5.4, 2.2, 255, 255, 255);
  fillCircle(15.5, 16.5, 2.2, 255, 255, 255, 255);

  if (relayActive) {
    fillCircle(26.5, 26.5, 4.3, 191, 90, 242, 255);
  } else if (online) {
    fillCircle(26.5, 26.5, 3.8, 48, 209, 88, 255);
  }

  return nativeImage.createFromBuffer(encodeRgbaToPng(rgba, w, h));
}

function createTrayIcon(online = true, relayActive = false) {
  const filename = relayActive
    ? 'tray-relay.png'
    : online
      ? 'tray-online.png'
      : 'tray-offline.png';
  return loadAssetImage(filename, 32) || createFallbackTrayIcon(online, relayActive);
}

function createDragBadgeIcon() {
  return loadAssetImage('icon.png', 48) || createTrayIcon(true, false);
}

module.exports = { getAppIconPath, createAppIcon, createTrayIcon, createDragBadgeIcon };
