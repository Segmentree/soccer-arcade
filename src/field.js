import * as THREE from 'three';
import { FIELD, COLORS } from './config.js';
import { makeCanvas, texture, rng } from './pixel.js';
import { buildCrowdTexture, buildNetTexture } from './sprites.js';

const PPU = 8; // pitch texture pixels per world unit
const MARGIN = 5; // grass run-off around the marked field

// ---------------------------------------------------------------------------
// Pitch texture: mown bands + every line, baked once into one canvas.
// ---------------------------------------------------------------------------
function buildPitchTexture() {
  const W = Math.round((FIELD.length + MARGIN * 2) * PPU);
  const H = Math.round((FIELD.width + MARGIN * 2) * PPU);
  const { canvas, ctx } = makeCanvas(W, H);
  const r = rng(1337);

  // world -> texture helpers (x along length, z along width)
  const tx = (x) => Math.round((x + FIELD.length / 2 + MARGIN) * PPU);
  const tz = (z) => Math.round((z + FIELD.width / 2 + MARGIN) * PPU);
  const tu = (u) => Math.round(u * PPU);

  // Mown bands running across the pitch, so from the broadcast camera they
  // read as vertical stripes the way they do on television.
  const bands = 13;
  const bandW = W / bands;
  for (let i = 0; i < bands; i++) {
    ctx.fillStyle = i % 2 ? COLORS.grassA : COLORS.grassB;
    ctx.fillRect(Math.round(i * bandW), 0, Math.ceil(bandW) + 1, H);
    // lighter mow scuff along the leading edge of each band
    ctx.fillStyle = i % 2 ? COLORS.grassC : COLORS.grassA;
    ctx.globalAlpha = 0.3;
    ctx.fillRect(Math.round(i * bandW), 0, 2, H);
    ctx.globalAlpha = 1;
  }

  // grass speckle
  for (let i = 0; i < W * H * 0.02; i++) {
    const x = (r() * W) | 0;
    const y = (r() * H) | 0;
    ctx.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(x, y, 1, 1);
  }

  // --- markings ---------------------------------------------------------
  const lw = Math.max(2, tu(FIELD.lineW));
  ctx.fillStyle = COLORS.line;
  const rect = (x0, z0, x1, z1) => {
    ctx.fillRect(tx(x0), tz(z0), tx(x1) - tx(x0), lw);
    ctx.fillRect(tx(x0), tz(z1) - lw, tx(x1) - tx(x0), lw);
    ctx.fillRect(tx(x0), tz(z0), lw, tz(z1) - tz(z0));
    ctx.fillRect(tx(x1) - lw, tz(z0), lw, tz(z1) - tz(z0));
  };
  const hl = FIELD.length / 2;
  const hw = FIELD.width / 2;

  rect(-hl, -hw, hl, hw); // touch + goal lines
  ctx.fillRect(tx(0) - (lw >> 1), tz(-hw), lw, tz(hw) - tz(-hw)); // halfway

  // centre circle + spot
  ring(ctx, tx(0), tz(0), tu(FIELD.circleR), lw);
  ctx.fillRect(tx(0) - lw, tz(0) - lw, lw * 2, lw * 2);

  for (const s of [-1, 1]) {
    const gx = s * hl;
    // penalty area
    rect(gx - s * FIELD.boxLength, -FIELD.boxWidth / 2, gx, FIELD.boxWidth / 2);
    // six yard box
    rect(gx - s * FIELD.sixLength, -FIELD.sixWidth / 2, gx, FIELD.sixWidth / 2);
    // penalty spot
    const px = gx - s * 9.5;
    ctx.fillRect(tx(px) - lw, tz(0) - lw, lw * 2, lw * 2);
    // The D. Only the segment OUTSIDE the penalty area is marked — the rest
    // of the circle falls inside the box and is not painted on a real pitch.
    const boxEdge = gx - s * FIELD.boxLength;
    const cut = Math.max(-1, Math.min(1, (boxEdge - px) / FIELD.circleR));
    const half = Math.acos(cut);
    if (s > 0) arc(ctx, tx(px), tz(0), tu(FIELD.circleR), lw, half, 2 * Math.PI - 2 * half);
    else arc(ctx, tx(px), tz(0), tu(FIELD.circleR), lw, -half, 2 * half);
    // corner arcs — each quarter sweeps from the corner into the field
    for (const t of [-1, 1]) {
      const from = s > 0
        ? (t > 0 ? Math.PI : Math.PI / 2)
        : (t > 0 ? (3 * Math.PI) / 2 : 0);
      arc(ctx, tx(gx), tz(t * hw), tu(FIELD.cornerR * 1.6), lw, from, Math.PI / 2);
    }
  }

  return texture(canvas, { mip: true, aniso: 4 });
}

function ring(ctx, cx, cy, r, w) {
  for (let a = 0; a < 6.2832; a += 0.004) {
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    ctx.fillRect(Math.round(x - w / 2), Math.round(y - w / 2), w, w);
  }
}

function arc(ctx, cx, cy, r, w, from, span) {
  for (let a = from; a < from + span; a += 0.004) {
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    ctx.fillRect(Math.round(x - w / 2), Math.round(y - w / 2), w, w);
  }
}

// ---------------------------------------------------------------------------

function flat(color) {
  return new THREE.MeshBasicMaterial({ color, fog: false });
}

function box(w, h, d, color, x, y, z, parent) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), flat(color));
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

function buildGoal(sign) {
  const g = new THREE.Group();
  const { goalWidth: gw, goalHeight: gh, goalDepth: gd } = FIELD;
  const post = 0.46;
  const white = '#f6fbff';
  const shadeW = '#c8d8e2';

  // posts + crossbar
  for (const s of [-1, 1]) {
    box(post, gh, post, white, 0, gh / 2, (s * gw) / 2, g);
    // back stanchions
    box(post * 0.7, gh * 0.8, post * 0.7, shadeW, sign * gd, gh * 0.4, (s * gw) / 2, g);
  }
  box(post, post, gw + post, white, 0, gh, 0, g);
  box(post * 0.7, post * 0.7, gw, shadeW, sign * gd, gh * 0.8, 0, g);

  // netting — one mesh cell per NET_TILE world units on BOTH axes, otherwise
  // the tall/short faces tile at different densities and read as scaffolding
  const NET_TILE = 0.8;
  const netTex = buildNetTexture();
  const netMat = (rx, ry) => {
    const t = netTex.clone();
    t.needsUpdate = true;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx, ry);
    return new THREE.MeshBasicMaterial({
      map: t, transparent: true, opacity: 0.9, side: THREE.DoubleSide,
      depthWrite: false, fog: false,
    });
  };

  // back
  const back = new THREE.Mesh(new THREE.PlaneGeometry(gw, gh * 0.9), netMat(gw / NET_TILE, (gh * 0.9) / NET_TILE));
  back.position.set(sign * gd, gh * 0.45, 0);
  back.rotation.y = Math.PI / 2;
  g.add(back);
  // sides
  for (const s of [-1, 1]) {
    const side = new THREE.Mesh(new THREE.PlaneGeometry(gd, gh * 0.9), netMat(gd / NET_TILE, (gh * 0.9) / NET_TILE));
    side.position.set((sign * gd) / 2, gh * 0.45, (s * gw) / 2);
    g.add(side);
  }
  // roof
  const roof = new THREE.Mesh(new THREE.PlaneGeometry(gd, gw), netMat(gd / NET_TILE, gw / NET_TILE));
  roof.position.set((sign * gd) / 2, gh * 0.92, 0);
  roof.rotation.x = -Math.PI / 2;
  g.add(roof);

  return g;
}

function buildStands() {
  const g = new THREE.Group();
  const hl = FIELD.length / 2;
  const hw = FIELD.width / 2;
  const trackX = hl + 13;
  const trackZ = hw + 9;

  // salmon run-off / athletics track around the grass
  const track = new THREE.Mesh(
    new THREE.PlaneGeometry(trackX * 2, trackZ * 2),
    flat(COLORS.track),
  );
  track.rotation.x = -Math.PI / 2;
  track.position.y = -0.06;
  g.add(track);

  // darker track edging
  const inner = new THREE.Mesh(
    new THREE.PlaneGeometry((hl + MARGIN) * 2 + 6, (hw + MARGIN) * 2 + 6),
    flat(COLORS.trackDark),
  );
  inner.rotation.x = -Math.PI / 2;
  inner.position.y = -0.04;
  g.add(inner);

  const crowdTex = buildCrowdTexture(9);
  const standDepth = 34;
  const rake = 0.66; // terrace incline

  // Local +z of a stand group points at the pitch; the terrace climbs toward -z.
  const makeStand = (w, x, z, rotY) => {
    const s = new THREE.Group();

    // advertising hoarding / perimeter wall
    box(w, 2.6, 1.2, COLORS.wall, 0, 1.3, 0, s);
    box(w, 0.45, 1.35, '#9fb8c6', 0, 2.7, 0, s);
    // walkway in front of the terrace
    box(w, 0.4, 4, '#123a45', 0, 2.7, -2.2, s);

    const t = crowdTex.clone();
    t.needsUpdate = true;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    // ~1 crowd tile every 11 world units keeps supporters smaller than players
    t.repeat.set(w / 11, standDepth / 9);
    const terrace = new THREE.Mesh(
      new THREE.PlaneGeometry(w, standDepth),
      new THREE.MeshBasicMaterial({ map: t, fog: false }),
    );
    terrace.rotation.x = -Math.PI / 2 + rake;
    terrace.position.set(
      0,
      2.9 + Math.sin(rake) * standDepth * 0.5,
      -Math.cos(rake) * standDepth * 0.5 - 4.2,
    );
    s.add(terrace);

    // upper deck / roof mass so the terrace never ends in empty sky
    const topY = 2.9 + Math.sin(rake) * standDepth;
    box(w, 4, 2.5, '#0d323d', 0, topY + 2, -Math.cos(rake) * standDepth - 4.2, s);
    box(w, 26, 1.5, '#092630', 0, topY + 13, -Math.cos(rake) * standDepth - 5.4, s);

    s.position.set(x, 0, z);
    s.rotation.y = rotY;
    g.add(s);
    return s;
  };

  makeStand(trackX * 2 + 8, 0, trackZ, Math.PI); // near touchline
  makeStand(trackX * 2 + 8, 0, -trackZ, 0); // far touchline
  makeStand(trackZ * 2 + 8, trackX, 0, -Math.PI / 2); // behind the right goal
  makeStand(trackZ * 2 + 8, -trackX, 0, Math.PI / 2); // behind the left goal

  return g;
}

function buildCornerFlags() {
  const g = new THREE.Group();
  const hl = FIELD.length / 2;
  const hw = FIELD.width / 2;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      box(0.14, 1.9, 0.14, '#dfeaf0', sx * hl, 0.95, sz * hw, g);
      box(0.75, 0.55, 0.08, '#f4d21c', sx * hl - sx * 0.44, 1.62, sz * hw, g);
    }
  }
  return g;
}

export function buildField(scene) {
  const group = new THREE.Group();

  const pitch = new THREE.Mesh(
    new THREE.PlaneGeometry(FIELD.length + MARGIN * 2, FIELD.width + MARGIN * 2),
    new THREE.MeshBasicMaterial({ map: buildPitchTexture(), fog: false }),
  );
  pitch.rotation.x = -Math.PI / 2;
  group.add(pitch);

  group.add(buildStands());
  group.add(buildCornerFlags());

  const goals = [];
  for (const s of [-1, 1]) {
    const goal = buildGoal(s);
    goal.position.x = (s * FIELD.length) / 2;
    group.add(goal);
    goals.push(goal);
  }

  scene.add(group);
  return { group, goals };
}
