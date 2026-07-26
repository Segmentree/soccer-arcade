import * as THREE from 'three';
import { glyph, measure, GLYPH_W, GLYPH_H, ADVANCE } from './font.js';

// ---------------------------------------------------------------------------
// Small helpers for authoring pixel art on 2D canvases and pushing it to GPU.
// ---------------------------------------------------------------------------

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingEnabled = false;
  return { canvas: c, ctx };
}

export function texture(canvas, { repeat = null, aniso = 1, mip = false } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  t.magFilter = THREE.NearestFilter;
  // Mipmaps only where the surface is seen at a grazing angle (the pitch),
  // otherwise nearest everywhere to keep the pixels hard.
  t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.NearestFilter;
  t.generateMipmaps = !!mip;
  t.anisotropy = aniso;
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  return t;
}

/** Deterministic PRNG so a reloaded match looks the same. */
export function rng(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

export function shade(hex, amt) {
  const c = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, ((c >> 16) & 255) + amt));
  const g = Math.max(0, Math.min(255, ((c >> 8) & 255) + amt));
  const b = Math.max(0, Math.min(255, (c & 255) + amt));
  return `rgb(${r},${g},${b})`;
}

/**
 * Rasterises a string with the 5x7 pixel font at an integer scale. Cached —
 * this runs every HUD frame, so strings are drawn once and then blitted.
 */
const textCache = new Map();
export function pixelText(text, scale, color) {
  const key = `${text}|${scale}|${color}`;
  const hit = textCache.get(key);
  if (hit) return hit;

  const w = Math.max(1, measure(text, scale));
  const h = GLYPH_H * scale;
  const { canvas, ctx } = makeCanvas(w, h);
  ctx.fillStyle = color;
  for (let i = 0; i < text.length; i++) {
    const rows = glyph(text[i]);
    const ox = i * ADVANCE * scale;
    for (let r = 0; r < GLYPH_H; r++) {
      const row = rows[r];
      for (let c = 0; c < GLYPH_W; c++) {
        if (row[c] === '#') ctx.fillRect(ox + c * scale, r * scale, scale, scale);
      }
    }
  }
  textCache.set(key, canvas);
  return canvas;
}

export function hexToRgb(hex) {
  if (hex.startsWith('rgb')) {
    return hex.match(/\d+/g).slice(0, 3).map(Number);
  }
  const c = parseInt(hex.slice(1), 16);
  return [(c >> 16) & 255, (c >> 8) & 255, c & 255];
}

/**
 * Draws text with its TOP-LEFT at (x, y) — the glyph box is exactly
 * GLYPH_H*scale tall, so vertical centring is just arithmetic.
 * `shadow` drops a dark copy one pixel down-right for legibility over grass.
 */
export function drawText(ctx, text, x, y, scale, color, align = 'left', shadow = null) {
  const c = pixelText(text, scale, color);
  const dx = Math.round(align === 'center' ? x - c.width / 2 : align === 'right' ? x - c.width : x);
  const dy = Math.round(y);
  if (shadow) ctx.drawImage(pixelText(text, scale, shadow), dx + scale, dy + scale);
  ctx.drawImage(c, dx, dy);
  return c.width;
}

/** Top y that vertically centres `scale`-sized text inside a box. */
export function textTop(boxY, boxH, scale) {
  return Math.round(boxY + (boxH - GLYPH_H * scale) / 2);
}

export function textWidth(text, scale) {
  return measure(text, scale);
}

export function textHeight(scale) {
  return GLYPH_H * scale;
}
