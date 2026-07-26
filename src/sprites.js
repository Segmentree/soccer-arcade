import { makeCanvas, texture, rng, shade } from './pixel.js';

// ---------------------------------------------------------------------------
// Every sprite in the game is drawn here, pixel by pixel, at authoring size.
// Player atlas layout: 6 frames across (idle, run x4, kick) x 8 directions down.
// Directions: 0=S 1=SE 2=E 3=NE 4=N 5=NW 6=W 7=SW  (5..7 are mirrors of 3..1)
// ---------------------------------------------------------------------------

export const CELL = { w: 24, h: 30 };
export const FRAMES = 6;
export const DIRS = 8;

const DIGITS = {
  0: ['111', '101', '101', '101', '111'],
  1: ['010', '110', '010', '010', '111'],
  2: ['111', '001', '111', '100', '111'],
  3: ['111', '001', '111', '001', '111'],
  4: ['101', '101', '111', '001', '001'],
  5: ['111', '100', '111', '001', '111'],
  6: ['111', '100', '111', '101', '111'],
  7: ['111', '001', '010', '010', '010'],
  8: ['111', '101', '111', '101', '111'],
  9: ['111', '101', '111', '001', '111'],
};

function digit(ctx, d, x, y, color) {
  const g = DIGITS[d];
  if (!g) return;
  ctx.fillStyle = color;
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 3; c++) {
      if (g[r][c] === '1') ctx.fillRect(x + c, y + r, 1, 1);
    }
  }
}

function number(ctx, n, cx, y, color) {
  const s = String(n);
  const w = s.length * 3 + (s.length - 1);
  let x = Math.round(cx - w / 2);
  for (const ch of s) {
    digit(ctx, +ch, x, y, color);
    x += 4;
  }
}

// Per-direction pose description.
const DIR_INFO = [
  { face: 'front', sx: 0, depth: 1 }, // S
  { face: 'front', sx: 1, depth: 0.6 }, // SE
  { face: 'side', sx: 1, depth: 0 }, // E
  { face: 'back', sx: 1, depth: -0.6 }, // NE
  { face: 'back', sx: 0, depth: -1 }, // N
];

// run cycle: [ legA(front) swing, legB swing, bodyLift, armSwing ]
const CYCLE = [
  [0, 0, 0, 0], // idle
  [2, -2, 0, -2], // contact A
  [0, 0, -1, 0], // passing up
  [-2, 2, 0, 2], // contact B
  [0, 0, -1, 0], // passing up
  [3, -1, 0, -3], // kick
];

// Chunky, big-headed arcade proportions: head ~1/3 of the figure.
// Cell is 24x30 with the feet planted on row 29.
function drawFigure(ctx, kit, look, dirIdx, frame) {
  const info = DIR_INFO[dirIdx];
  const [swA, swB, lift, arm] = CYCLE[frame];
  const side = info.face === 'side';
  const back = info.face === 'back';
  const diag = !!info.sx && !side;
  const skin = look.skin;
  const skinDark = shade(skin, -38);
  const hair = look.hair;
  const hairLit = shade(hair, 26);

  const cx = 12;
  const by = lift;

  // --- legs -------------------------------------------------------------
  const legTop = 20 + by;
  const legs = [
    { base: side ? cx - 2 : cx - 4, sw: swA, front: true },
    { base: side ? cx - 2 : cx + 1, sw: swB, front: false },
  ];
  for (const l of legs) {
    const dx = side ? Math.round(l.sw * 1.5) : Math.round(l.sw * 0.6);
    const raise = side ? 0 : Math.max(0, l.sw);
    const x = l.base + dx;
    const y = legTop + raise;
    const legH = 4 - raise;
    ctx.fillStyle = l.front ? skin : skinDark;
    ctx.fillRect(x, y, 3, legH);
    ctx.fillStyle = l.front ? kit.socks : kit.socksDark;
    ctx.fillRect(x, y + legH, 3, 3);
    ctx.fillStyle = kit.boot || '#22242c';
    ctx.fillRect(side ? x + (l.sw >= 0 ? 0 : -1) : x, y + legH + 3, side ? 4 : 3, 2);
  }

  // --- shorts -----------------------------------------------------------
  const torsoW = side ? 6 : 8;
  const tx = Math.round(cx - torsoW / 2);
  ctx.fillStyle = kit.shorts;
  ctx.fillRect(tx, 17 + by, torsoW, 4);
  ctx.fillStyle = kit.shortsDark;
  ctx.fillRect(tx, 20 + by, torsoW, 1);
  if (!side) ctx.fillRect(cx - 1, 18 + by, 1, 3);

  // --- torso ------------------------------------------------------------
  ctx.fillStyle = kit.shirt;
  ctx.fillRect(tx, 11 + by, torsoW, 7);
  if (kit.stripes) {
    ctx.fillStyle = kit.stripes;
    for (let x = tx + 1; x < tx + torsoW - 1; x += 3) ctx.fillRect(x, 11 + by, 1, 6);
  }
  ctx.fillStyle = kit.shirtDark;
  ctx.fillRect(tx, 17 + by, torsoW, 1);
  ctx.fillRect(tx + torsoW - 1, 11 + by, 1, 7);
  ctx.fillStyle = kit.trim;
  ctx.fillRect(tx, 11 + by, torsoW, 1);

  if (back) number(ctx, look.n, cx, 13 + by, shade(kit.stripes || kit.shirt, -85));

  // --- arms -------------------------------------------------------------
  const drawArm = (x, swing, front) => {
    const y = 12 + by + Math.max(-1, Math.min(1, swing));
    ctx.fillStyle = front ? kit.shirt : kit.shirtDark;
    ctx.fillRect(x, y, 2, 3);
    ctx.fillStyle = front ? skin : skinDark;
    ctx.fillRect(x, y + 3, 2, 3);
  };
  if (side) {
    drawArm(cx - 3 + Math.round(arm * 0.7), arm, true);
  } else {
    drawArm(tx - 2, arm, true);
    drawArm(tx + torsoW, -arm, false);
  }

  // --- head -------------------------------------------------------------
  const hw = side ? 7 : 8;
  const hh = 9;
  const hy = 2 + by;
  const hx = Math.round(cx - hw / 2) + (side ? 1 : 0);

  ctx.fillStyle = skinDark;
  ctx.fillRect(cx - 1, 10 + by, 2, 1); // neck

  ctx.fillStyle = back ? shade(skin, -22) : skin;
  ctx.fillRect(hx, hy, hw, hh);
  // jawline shading
  ctx.fillStyle = shade(skin, -26);
  ctx.fillRect(hx, hy + hh - 1, hw, 1);

  ctx.fillStyle = hair;
  if (back) {
    ctx.fillRect(hx, hy, hw, hh - 2);
    ctx.fillRect(hx - 1, hy + 1, 1, hh - 3);
    ctx.fillRect(hx + hw, hy + 1, 1, hh - 3);
    ctx.fillStyle = hairLit;
    ctx.fillRect(hx + 1, hy + 1, hw - 2, 1);
  } else if (side) {
    ctx.fillRect(hx, hy, hw, 3);
    ctx.fillRect(hx - 1, hy + 1, 2, 6);
    ctx.fillStyle = hairLit;
    ctx.fillRect(hx + 1, hy, hw - 3, 1);
  } else {
    ctx.fillRect(hx, hy, hw, 3);
    ctx.fillRect(hx - 1, hy + 1, 1, 5);
    ctx.fillRect(hx + hw, hy + 1, 1, 5);
    ctx.fillRect(hx, hy + 3, 1, 2);
    ctx.fillRect(hx + hw - 1, hy + 3, 1, 2);
    ctx.fillStyle = hairLit;
    ctx.fillRect(hx + 1, hy, hw - 2, 1);
  }

  if (!back) {
    ctx.fillStyle = '#1a1420';
    const ey = hy + 5;
    if (side) {
      ctx.fillRect(hx + 5, ey, 1, 2);
    } else if (diag) {
      ctx.fillRect(hx + 2, ey, 1, 2);
      ctx.fillRect(hx + 5, ey, 2, 2);
    } else {
      ctx.fillRect(hx + 1, ey, 2, 2);
      ctx.fillRect(hx + 5, ey, 2, 2);
    }
    // mouth
    ctx.fillStyle = shade(skin, -60);
    ctx.fillRect(side ? hx + 5 : hx + 3, hy + 7, 2, 1);
  }
}

/** Builds the 6x8 atlas for one kit + one look. */
export function buildPlayerAtlas(kit, look) {
  const { canvas, ctx } = makeCanvas(CELL.w * FRAMES, CELL.h * DIRS);
  for (let d = 0; d < DIRS; d++) {
    const mirror = d > 4;
    const base = mirror ? 8 - d : d; // 5->3, 6->2, 7->1
    for (let f = 0; f < FRAMES; f++) {
      const cell = makeCanvas(CELL.w, CELL.h);
      drawFigure(cell.ctx, kit, look, base, f);
      ctx.save();
      ctx.translate(f * CELL.w, d * CELL.h);
      if (mirror) {
        ctx.translate(CELL.w, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(cell.canvas, 0, 0);
      ctx.restore();
    }
  }
  return texture(canvas);
}

// ---------------------------------------------------------------------------

export function buildBallTexture() {
  const S = 12;
  const F = 4;
  const { canvas, ctx } = makeCanvas(S * F, S);
  for (let f = 0; f < F; f++) {
    const ox = f * S;
    ctx.fillStyle = '#20262e';
    circle(ctx, ox + 6, 6, 5.5);
    ctx.fillStyle = '#ffffff';
    circle(ctx, ox + 6, 6, 4.7);
    ctx.fillStyle = '#cfd8e2';
    ctx.fillRect(ox + 3, 9, 6, 1);
    ctx.fillRect(ox + 2, 8, 2, 1);
    ctx.fillRect(ox + 8, 8, 2, 1);
    // spinning pentagon patches
    ctx.fillStyle = '#2b313a';
    const rot = (f / F) * Math.PI * 2;
    for (let i = 0; i < 3; i++) {
      const a = rot + (i / 3) * Math.PI * 2;
      const px = ox + 6 + Math.cos(a) * 2.6;
      const py = 6 + Math.sin(a) * 2.6;
      ctx.fillRect(Math.round(px) - 1, Math.round(py) - 1, 2, 2);
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(ox + 4, 3, 2, 1);
  }
  return texture(canvas);
}

function circle(ctx, cx, cy, r) {
  for (let y = -Math.ceil(r); y <= Math.ceil(r); y++) {
    for (let x = -Math.ceil(r); x <= Math.ceil(r); x++) {
      if (x * x + y * y <= r * r) ctx.fillRect(Math.round(cx + x), Math.round(cy + y), 1, 1);
    }
  }
}

export function buildShadowTexture() {
  const S = 32;
  const { canvas, ctx } = makeCanvas(S, S);
  const img = ctx.createImageData(S, S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const dx = (x - S / 2 + 0.5) / (S / 2);
      const dy = (y - S / 2 + 0.5) / (S / 2);
      const d = Math.sqrt(dx * dx + dy * dy);
      const a = d < 1 ? Math.pow(1 - d, 0.55) : 0;
      const i = (y * S + x) * 4;
      img.data[i] = 4;
      img.data[i + 1] = 30;
      img.data[i + 2] = 24;
      img.data[i + 3] = Math.round(a * 150);
    }
  }
  ctx.putImageData(img, 0, 0);
  return texture(canvas);
}

/** Cyan selection ring drawn flat on the pitch. */
export function buildRingTexture(color = '#5fe6ff') {
  const S = 32;
  const { canvas, ctx } = makeCanvas(S, S);
  ctx.fillStyle = color;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const dx = (x - S / 2 + 0.5) / (S / 2);
      const dy = (y - S / 2 + 0.5) / (S / 2);
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < 1 && d > 0.62) ctx.fillRect(x, y, 1, 1);
      else if (d <= 0.62) {
        ctx.fillStyle = 'rgba(95,230,255,0.35)';
        ctx.fillRect(x, y, 1, 1);
        ctx.fillStyle = color;
      }
    }
  }
  return texture(canvas);
}

/** Big raked crowd block texture. */
export function buildCrowdTexture(seed = 7) {
  const W = 128;
  const H = 64;
  const { canvas, ctx } = makeCanvas(W, H);
  const r = rng(seed);
  ctx.fillStyle = '#123642';
  ctx.fillRect(0, 0, W, H);
  // terrace steps
  for (let y = 0; y < H; y += 8) {
    ctx.fillStyle = y % 16 === 0 ? '#17434f' : '#123642';
    ctx.fillRect(0, y, W, 8);
  }
  const shirts = ['#f4d21c', '#1c46b8', '#ffffff', '#79c3ec', '#e04b4b', '#1f9e4b', '#f39c3a', '#8a5ad6'];
  const skins = ['#f0b98a', '#d9975f', '#a86b3c', '#7a4a25'];
  const hairs = ['#2a1d15', '#151015', '#6b3a1c', '#c9a14a'];
  for (let row = 0; row < H / 8; row++) {
    for (let col = 0; col < W / 6; col++) {
      if (r() < 0.08) continue;
      const x = col * 6 + Math.floor(r() * 2);
      const y = row * 8 + 1;
      ctx.fillStyle = shirts[(r() * shirts.length) | 0];
      ctx.fillRect(x + 1, y + 3, 4, 4);
      ctx.fillStyle = skins[(r() * skins.length) | 0];
      ctx.fillRect(x + 2, y, 3, 3);
      ctx.fillStyle = hairs[(r() * hairs.length) | 0];
      ctx.fillRect(x + 2, y, 3, 1);
    }
  }
  return texture(canvas, { repeat: [1, 1] });
}

/** Goal netting: white grid with alpha. */
export function buildNetTexture() {
  const S = 8;
  const { canvas, ctx } = makeCanvas(S, S);
  ctx.clearRect(0, 0, S, S);
  // thick lines survive minification; a 1px mesh just turns into noise
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, S, 2);
  ctx.fillRect(0, 0, 2, S);
  // mipmaps so distant netting fades to a soft haze instead of sparkling
  return texture(canvas, { repeat: [1, 1], mip: true, aniso: 4 });
}
