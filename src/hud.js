import { RES, FIELD } from './config.js';
import { drawText, textWidth, textTop, textHeight } from './pixel.js';

// ---------------------------------------------------------------------------
// Arcade HUD, drawn into its own low-res canvas that is upscaled with the
// scene so every element stays on the same pixel grid.
// ---------------------------------------------------------------------------

const MAP_W = 68;
const MAP_H = 40;
const MAP_X = 6;
const SHADOW = '#0a2028';

function rrect(ctx, x, y, w, h, r, fill) {
  ctx.fillStyle = fill;
  ctx.fillRect(x + r, y, w - r * 2, h);
  ctx.fillRect(x, y + r, w, h - r * 2);
  // chunky corners
  ctx.fillRect(x + 1, y + 1, r, r);
  ctx.fillRect(x + w - r - 1, y + 1, r, r);
  ctx.fillRect(x + 1, y + h - r - 1, r, r);
  ctx.fillRect(x + w - r - 1, y + h - r - 1, r, r);
}

function flagCircle(ctx, cx, cy, r, colors, ring = '#0d2a33') {
  for (let y = -r; y <= r; y++) {
    for (let x = -r; x <= r; x++) {
      const d = Math.hypot(x, y);
      if (d > r) continue;
      const band = Math.min(colors.length - 1, Math.floor(((y + r) / (2 * r)) * colors.length));
      ctx.fillStyle = d > r - 1 ? ring : colors[band];
      ctx.fillRect(cx + x, cy + y, 1, 1);
    }
  }
}

function shirtIcon(ctx, x, y, kit) {
  const s = kit.stripes;
  ctx.fillStyle = kit.shirt;
  ctx.fillRect(x + 2, y + 1, 8, 10);
  ctx.fillRect(x, y + 2, 2, 4);
  ctx.fillRect(x + 10, y + 2, 2, 4);
  if (s) {
    ctx.fillStyle = s;
    for (let i = x + 3; i < x + 10; i += 3) ctx.fillRect(i, y + 1, 1, 10);
  }
  ctx.fillStyle = kit.trim;
  ctx.fillRect(x + 4, y, 4, 2);
  ctx.fillStyle = kit.shortsDark;
  ctx.fillRect(x + 2, y + 10, 8, 1);
}

function gauge(ctx, x, y, w, h, value, color, segs = 6) {
  ctx.fillStyle = '#0b1f27';
  ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
  ctx.fillStyle = '#2b4a55';
  ctx.fillRect(x, y, w, h);
  const v = Math.max(0, Math.min(1, value));
  ctx.fillStyle = color;
  if (segs <= 1) {
    // continuous bar (stamina) — segmented rounding would make it binary
    ctx.fillRect(x + 1, y + 1, Math.round((w - 2) * v), h - 2);
    return;
  }
  const segW = Math.floor(w / segs);
  const filled = Math.round(v * segs);
  for (let i = 0; i < filled; i++) {
    ctx.fillRect(x + i * segW + 1, y + 1, segW - 2, h - 2);
  }
}

function lightning(ctx, x, y, color = '#f7d13c') {
  ctx.fillStyle = color;
  ctx.fillRect(x + 3, y, 3, 3);
  ctx.fillRect(x + 2, y + 3, 3, 2);
  ctx.fillRect(x + 1, y + 5, 5, 1);
  ctx.fillRect(x + 3, y + 6, 3, 2);
  ctx.fillRect(x + 2, y + 8, 2, 2);
}

function ballIcon(ctx, cx, cy) {
  for (let y = -4; y <= 4; y++) {
    for (let x = -4; x <= 4; x++) {
      if (x * x + y * y > 16) continue;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(cx + x, cy + y, 1, 1);
    }
  }
  ctx.fillStyle = '#2b3038';
  ctx.fillRect(cx - 1, cy - 1, 2, 2);
  ctx.fillRect(cx - 3, cy + 1, 2, 1);
  ctx.fillRect(cx + 2, cy + 1, 1, 2);
  ctx.fillRect(cx, cy - 4, 2, 1);
}

export class Hud {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.resize();
  }

  /** Resizing the backing store resets context state, so redo it here. */
  resize() {
    this.canvas.width = RES.w;
    this.canvas.height = RES.h;
    this.ctx.imageSmoothingEnabled = false;
  }

  draw(g) {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, RES.w, RES.h);
    this.marker(g);
    this.scoreboard(g);
    this.minimap(g);
    this.panels(g);
    this.messages(g);
  }

  /** Star + chevron + name plate hovering over the player you control. */
  marker(g) {
    const m = g.marker;
    if (!m || !m.on) return;
    const ctx = this.ctx;
    const cx = m.x;
    const bob = Math.round(Math.sin(performance.now() / 260) * 1.5);
    const base = m.y - 6 + bob; // just above the head

    // name plate
    const label = m.label.toUpperCase();
    const w = textWidth(label, 1);
    const th = textHeight(1);
    ctx.fillStyle = 'rgba(9,34,42,0.72)';
    ctx.fillRect(Math.round(cx - w / 2) - 3, base - th - 3, w + 6, th + 4);
    drawText(ctx, label, cx, base - th - 1, 1, '#f2fbff', 'center');

    // chevron pointing down at him
    const cy = base - textHeight(1) - 11;
    ctx.fillStyle = '#1d6f86';
    ctx.fillRect(cx - 6, cy - 1, 12, 1);
    ctx.fillStyle = m.color || '#7fe9ff';
    for (let i = 0; i < 5; i++) ctx.fillRect(cx - 5 + i, cy + i, 10 - i * 2, 1);

    // star
    const sy = cy - 13;
    ctx.fillStyle = '#f7d13c';
    for (const [x, y, sw, sh] of [
      [-1, 0, 2, 2], [-2, 2, 4, 2], [-5, 4, 10, 2], [-4, 6, 8, 2],
      [-3, 8, 6, 1], [-4, 9, 3, 2], [1, 9, 3, 2],
    ]) ctx.fillRect(cx + x, sy + y, sw, sh);
    ctx.fillStyle = '#c9a017';
    ctx.fillRect(cx - 3, sy + 9, 6, 1);
  }

  /** Compact score + clock, tucked into the top-left corner. */
  scoreboard(g) {
    const ctx = this.ctx;
    const x = 6;
    const y = 6;
    const h = 17;
    const pill = 34; // score pill width
    const codeW = textWidth('AAA', 1);
    const w = 4 + 11 + 2 + codeW + 3 + pill + 3 + codeW + 2 + 11 + 4;

    rrect(ctx, x, y, w, h, 2, '#7d323b');
    rrect(ctx, x + 1, y + 1, w - 2, h - 2, 2, '#a5474f');

    const codeY = textTop(y, h, 1);
    flagCircle(ctx, x + 10, y + h / 2, 5, g.teams[0].kit.flag);
    drawText(ctx, g.teams[0].kit.code, x + 17, codeY, 1, '#fdf6e6');

    flagCircle(ctx, x + w - 10, y + h / 2, 5, g.teams[1].kit.flag);
    drawText(ctx, g.teams[1].kit.code, x + w - 17, codeY, 1, '#fdf6e6', 'right');

    // score pill — digits centred on the pill's own middle line
    const sx = Math.round(x + w / 2 - pill / 2);
    const sy = y + 2;
    const sh = h - 4;
    rrect(ctx, sx, sy, pill, sh, 2, '#5f242c');
    rrect(ctx, sx + 1, sy + 1, pill - 2, sh - 2, 2, '#c1525c');
    const digitY = textTop(sy, sh, 1);
    const scx = sx + pill / 2;
    drawText(ctx, `${g.teams[0].score}-${g.teams[1].score}`, scx, digitY, 1, '#fdf6e6', 'center');

    // clock underneath on its own plate — it sits over the bright stadium
    // band, so it needs a backing to stay readable
    const mins = Math.floor(g.clock);
    const secs = Math.floor((g.clock % 1) * 60);
    const tstr = `${String(Math.min(90, mins)).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    const added = g.added > 0 ? `+${g.added}'` : '';
    const cy = y + h + 2;
    const cw = textWidth(tstr, 1) + (added ? textWidth(added, 1) + 5 : 0);
    rrect(ctx, x, cy, cw + 8, textHeight(1) + 5, 2, 'rgba(10,32,40,0.8)');
    let tx = x + 4;
    tx += drawText(ctx, tstr, tx, cy + 3, 1, '#eaf7fb') + 5;
    if (added) drawText(ctx, added, tx, cy + 3, 1, '#f7d13c');
  }

  minimap(g) {
    const ctx = this.ctx;
    const w = MAP_W;
    const h = MAP_H;
    const x = MAP_X;
    const y = RES.h - h - 5;

    ctx.fillStyle = 'rgba(6,26,32,0.8)';
    ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
    ctx.fillStyle = 'rgba(24,116,78,0.94)';
    ctx.fillRect(x, y, w, h);

    ctx.fillStyle = 'rgba(230,250,255,0.65)';
    ctx.strokeStyle = 'rgba(230,250,255,0.65)';
    ctx.fillRect(x, y, w, 1);
    ctx.fillRect(x, y + h - 1, w, 1);
    ctx.fillRect(x, y, 1, h);
    ctx.fillRect(x + w - 1, y, 1, h);
    ctx.fillRect(x + w / 2, y, 1, h);
    // centre circle
    for (let a = 0; a < 6.28; a += 0.2) {
      ctx.fillRect(Math.round(x + w / 2 + Math.cos(a) * 6), Math.round(y + h / 2 + Math.sin(a) * 6), 1, 1);
    }
    // boxes
    const bw = 10;
    const bh = 19;
    ctx.fillRect(x, y + h / 2 - bh / 2, 1, bh);
    ctx.fillRect(x + bw, y + h / 2 - bh / 2, 1, bh);
    ctx.fillRect(x, y + h / 2 - bh / 2, bw, 1);
    ctx.fillRect(x, y + h / 2 + bh / 2, bw, 1);
    ctx.fillRect(x + w - bw, y + h / 2 - bh / 2, 1, bh);
    ctx.fillRect(x + w - bw, y + h / 2 - bh / 2, bw, 1);
    ctx.fillRect(x + w - bw, y + h / 2 + bh / 2, bw, 1);

    const px = (p) => x + ((p.x + FIELD.length / 2) / FIELD.length) * w;
    const py = (p) => y + ((p.z + FIELD.width / 2) / FIELD.width) * h;

    for (const t of g.teams) {
      for (const p of t.players) {
        const dx = Math.round(px(p.pos));
        const dy = Math.round(py(p.pos));
        ctx.fillStyle = '#06222b';
        ctx.fillRect(dx - 1, dy - 1, 3, 3);
        ctx.fillStyle = t.mapColor;
        ctx.fillRect(dx - 1, dy - 1, 2, 2);
        if (p === g.controlled) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(dx - 2, dy - 2, 4, 1);
          ctx.fillRect(dx - 2, dy + 1, 4, 1);
        }
      }
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(Math.round(px(g.ball.pos)) - 1, Math.round(py(g.ball.pos)) - 1, 2, 2);
  }

  panels(g) {
    const ctx = this.ctx;
    const y = RES.h - 32;

    // The radar now lives bottom-left, so your panel sits just right of it and
    // the opponent's hugs the right edge, clear of the action badge.
    const afterMap = MAP_X + MAP_W + 8;
    const badge = 34;

    const panel = (left, player, label, charge) => {
      if (!player) return;
      const gw = 52;
      const gx = left ? afterMap : RES.w - 14 - badge - gw;

      const name = `${player.n}. ${player.name} .${player.role}`.toUpperCase();
      const nameX = left ? afterMap : RES.w - 14 - badge;
      drawText(ctx, name, nameX, RES.h - 12, 1, '#fdf6e6', left ? 'left' : 'right', SHADOW);

      // the caption is dropped rather than allowed to run off a narrow screen
      const capW = textWidth(label, 1);
      const capX = left ? gx : gx + gw - capW;
      if (capX > 2 && capX + capW < RES.w - 2) {
        drawText(ctx, label, capX, y - 9, 1, '#dff2f8', 'left', SHADOW);
      }

      gauge(ctx, gx, y, gw, 7, charge, '#e8e2d2');
      ballIcon(ctx, left ? gx + gw + 10 : gx - 10, y + 3);

      const sy = y + 11;
      gauge(ctx, gx, sy, gw, 6, player.stamina, '#4fd8f0', 1);
      lightning(ctx, left ? gx + gw + 7 : gx - 13, sy - 2);
    };

    panel(true, g.controlled, 'QUICK SHOT', g.controlled ? g.controlled.charge : 0);
    panel(false, g.spotlight, 'PRESSURE', g.pressure);

    // action badge, bottom-right: whoever is about to touch the ball
    const bx = RES.w - 30;
    const by = RES.h - 30;
    const kit = g.ball.owner ? g.teams[g.ball.owner.team].kit : g.teams[0].kit;
    ctx.fillStyle = '#eef7fc';
    ctx.fillRect(bx - 2, by - 2, 28, 28);
    ctx.fillStyle = '#0d2a33';
    ctx.fillRect(bx - 1, by - 1, 26, 26);
    ctx.fillStyle = '#1c9d68';
    ctx.fillRect(bx, by, 24, 24);
    ctx.fillStyle = '#158a5b';
    for (let i = 0; i < 24; i += 6) ctx.fillRect(bx + i, by, 3, 24);
    // little kicking figure
    ctx.fillStyle = '#2a1d15';
    ctx.fillRect(bx + 6, by + 4, 6, 3);
    ctx.fillStyle = '#f0b98a';
    ctx.fillRect(bx + 6, by + 6, 6, 3);
    ctx.fillStyle = kit.shirt;
    ctx.fillRect(bx + 5, by + 9, 8, 6);
    ctx.fillStyle = kit.shorts;
    ctx.fillRect(bx + 5, by + 15, 8, 3);
    ctx.fillStyle = kit.socks;
    ctx.fillRect(bx + 5, by + 18, 3, 4);
    ctx.fillRect(bx + 9, by + 17, 5, 2);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(bx + 15, by + 15, 4, 4);
    ctx.fillStyle = '#2b313a';
    ctx.fillRect(bx + 16, by + 16, 2, 2);
  }

  messages(g) {
    const ctx = this.ctx;
    if (g.banner && g.bannerTime > 0) {
      const scale = g.bannerTime > 1.6 ? 5 : 4;
      const cx = RES.w / 2;
      const th = textHeight(scale);
      const y = Math.round(RES.h * 0.32);
      ctx.fillStyle = 'rgba(8,30,38,0.72)';
      ctx.fillRect(0, y - 6, RES.w, th + (g.subBanner ? 24 : 12));
      drawText(ctx, g.banner, cx, y, scale, '#f7d13c', 'center', '#1a3a44');
      if (g.subBanner) {
        drawText(ctx, g.subBanner, cx, y + th + 5, 1, '#dff2f8', 'center', SHADOW);
      }
    }
    if (g.paused) {
      ctx.fillStyle = 'rgba(6,20,26,0.6)';
      ctx.fillRect(0, 0, RES.w, RES.h);
      const py = Math.round(RES.h * 0.41);
      drawText(ctx, 'PAUSED', RES.w / 2, py, 4, '#f7d13c', 'center', SHADOW);
      drawText(ctx, 'PRESS P TO RESUME', RES.w / 2, py + 40, 1, '#dff2f8', 'center', SHADOW);
    }
    if (g.hint > 0) {
      // top-right, two short lines so it never collides with the scoreboard
      // in the top-left or overflow a narrow window
      const lines = [
        'WASD MOVE   CTRL RUN   SPACE SHOOT',
        g.ai ? 'K PASS   L LOB   Q SWITCH   T TEAM'
          : 'K PASS   Q NEXT   T TEAM   I AI ON',
      ];
      const th = textHeight(1);
      const x = RES.w - 8;
      const w = Math.max(...lines.map((l) => textWidth(l, 1)));
      ctx.globalAlpha = Math.min(1, g.hint / 2);
      ctx.fillStyle = 'rgba(8,30,38,0.55)';
      ctx.fillRect(x - w - 4, 5, w + 8, th * 2 + 9);
      lines.forEach((l, i) => drawText(ctx, l, x, 8 + i * (th + 3), 1, '#e6f6fc', 'right'));
      ctx.globalAlpha = 1;
    }
  }
}
