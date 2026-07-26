import * as THREE from 'three';
import {
  RES, FIELD, BALL, PLAY, MATCH, KITS, SKINS, HAIRS, FORMATION,
  NAMES_BRA, NAMES_ARG, COLORS, CAMERA, AI,
} from './config.js';
import { buildField } from './field.js';
import { Player, Ball } from './entities.js';
import { buildBallTexture, buildShadowTexture, buildRingTexture } from './sprites.js';
import { Input } from './input.js';
import { Hud } from './hud.js';
import { rng } from './pixel.js';

const HALF_L = FIELD.length / 2;
const HALF_W = FIELD.width / 2;
const rand = rng(20260726);

const tmp = new THREE.Vector3();

// Shot aim assist: engages only inside this cone around the goal direction
// (cos 0.82 ~ 35 degrees) and never pulls the shot more than this fraction of
// the way over, so the shot always follows the direction you are running.
const ASSIST_COS = 0.82;
const ASSIST_MAX = 0.6;

// How near the ball must be to your own goal before the keeper becomes a
// candidate for player switching.
const GK_CLAIM = 20;

export class Game {
  constructor(sceneCanvas, hudCanvas) {
    this.input = new Input();
    this.hud = new Hud(hudCanvas);

    this.renderer = new THREE.WebGLRenderer({
      canvas: sceneCanvas, antialias: false, powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(RES.w, RES.h, false);
    this.renderer.setClearColor(COLORS.sky);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(CAMERA.fov, RES.w / RES.h, 1, 500);

    this.camYaw = CAMERA.yaw;
    this.camTarget = new THREE.Vector3();
    this.camPos = new THREE.Vector3();
    this.camBasis = { fx: 0, fz: 1, rx: 1, rz: 0 };
    this.shake = 0;

    buildField(this.scene);

    const shadowTex = buildShadowTexture();
    this.ball = new Ball(buildBallTexture(), shadowTex);
    this.ball.addTo(this.scene);

    this.teams = [
      this.makeTeam(KITS.bra, +1, NAMES_BRA, '#f4d21c', shadowTex, false),
      this.makeTeam(KITS.arg, -1, NAMES_ARG, '#79c3ec', shadowTex, true),
    ];
    this.all = [...this.teams[0].players, ...this.teams[1].players];

    // selection ring + marker above the controlled player
    this.ring = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 1.6),
      new THREE.MeshBasicMaterial({
        map: buildRingTexture(), transparent: true, depthWrite: false, fog: false, opacity: 0.9,
      }),
    );
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.05;
    this.ring.renderOrder = 3;
    this.scene.add(this.ring);

    // The star / chevron / name plate is drawn by the HUD in screen space:
    // anchoring it in the world makes it drift off the player under
    // perspective, and its text would land on fractional pixels.
    this.marker = { x: 0, y: 0, on: false, label: '', color: '#7fe9ff' };

    // The side you are playing as. Everything the human touches — switching,
    // the HUD panel, the pressure gauge — is relative to this, not to team 0.
    this.userTeam = 0;
    this.controlled = this.teams[0].players[6];
    this.spotlight = this.teams[1].players[0];
    this.pressure = 0.4;

    this.clock = 0;
    this.added = 0;
    this.half = 1;
    this.state = 'kickoff';
    this.stateTimer = 1.6;
    this.banner = 'KICK OFF';
    this.subBanner = '';
    this.bannerTime = 2.0;
    this.paused = false;
    this.hint = 12;
    this.restart = null;
    this.demo = false; // set true to let the AI play both sides
    this.ai = AI.enabled; // false = manual mode, only your player moves
    this.switchLock = 0; // brief hold after a manual Q

    this.setKickoff(0);
    this.selectClosestToBall();
    this.camTarget.copy(this.ball.pos);
    this.updateCamera(1);

    addEventListener('resize', () => this.resize());
    this.resize();
  }

  // -------------------------------------------------------------- setup ----

  makeTeam(kit, side, names, mapColor, shadowTex, ai) {
    const players = FORMATION.map((f, i) => {
      const isGK = f.pos === 0;
      const useKit = isGK ? { ...kit, ...kit.gk, boot: kit.boot, flag: kit.flag } : kit;
      const p = new Player({
        kit: useKit,
        team: side > 0 ? 0 : 1,
        side,
        n: f.n,
        name: names[i] || f.name,
        role: f.role,
        posType: f.pos,
        skin: SKINS[(rand() * SKINS.length) | 0],
        hair: HAIRS[(rand() * HAIRS.length) | 0],
        idx: i,
      });
      p.home.set(f.x * FIELD.length * side, 0, f.z * FIELD.width * side);
      p.pos.copy(p.home);
      p.addTo(this.scene, shadowTex);
      return p;
    });
    return { kit, side, players, score: 0, mapColor, ai, attackX: side * HALF_L };
  }

  /**
   * Projects the selected player's head to HUD pixels so the marker can be
   * drawn there. Called after the camera has settled for this frame.
   */
  updateMarker(player) {
    const m = this.marker;
    if (!player) { m.on = false; return; }
    tmp.set(player.pos.x, PLAY.height, player.pos.z).project(this.camera);
    m.x = Math.round((tmp.x * 0.5 + 0.5) * RES.w);
    m.y = Math.round((-tmp.y * 0.5 + 0.5) * RES.h);
    m.on = tmp.z < 1 && m.x > -40 && m.x < RES.w + 40;
    m.label = `${player.n}. ${player.name}`;
    m.color = this.teams[player.team].kit.accent;
  }

  /**
   * Fills the viewport edge to edge. The pixel size stays a whole number of
   * screen pixels and the internal buffer is sized to the window's aspect, so
   * there are no bars and no uneven pixels — the canvas simply overhangs by
   * less than one game pixel on each axis and #stage clips it.
   */
  resize() {
    const vw = innerWidth;
    const vh = innerHeight;
    const scale = Math.max(1, Math.round(vh / RES.targetH));
    RES.scale = scale;
    RES.w = Math.ceil(vw / scale);
    RES.h = Math.ceil(vh / scale);

    this.renderer.setSize(RES.w, RES.h, false);
    this.camera.aspect = RES.w / RES.h;
    this.camera.updateProjectionMatrix();
    this.hud.resize();

    const w = RES.w * scale;
    const h = RES.h * scale;
    for (const c of [this.renderer.domElement, this.hud.canvas]) {
      c.style.width = `${w}px`;
      c.style.height = `${h}px`;
    }
  }

  // ------------------------------------------------------------ restarts ---

  setKickoff(teamIdx) {
    this.ball.pos.set(0, BALL.r, 0);
    this.ball.vel.set(0, 0, 0);
    this.ball.owner = null;
    this.ball.lastTouch = null;
    for (const t of this.teams) {
      for (const p of t.players) {
        p.pos.copy(p.home);
        // squeeze everyone into their own half for the restart
        if (t.side > 0) p.pos.x = Math.min(p.pos.x, -1.5);
        else p.pos.x = Math.max(p.pos.x, 1.5);
        p.vel.set(0, 0, 0);
        p.face(t.side, 0);
        p.charge = 0;
      }
    }
    const taker = this.teams[teamIdx].players[7];
    taker.pos.set(-this.teams[teamIdx].side * 1.4, 0, 0.6);
    const helper = this.teams[teamIdx].players[5];
    helper.pos.set(-this.teams[teamIdx].side * 2.2, 0, -2.5);
    this.kickoffTeam = teamIdx;
    this.selectClosestToBall();
  }

  goal(teamIdx) {
    this.teams[teamIdx].score++;
    // let it settle in the net rather than sail off into the stands
    this.ball.vel.multiplyScalar(0.12);
    this.banner = 'GOAL!';
    const scorer = this.ball.lastTouch;
    this.subBanner = scorer ? `${scorer.n}. ${scorer.name.toUpperCase()}` : '';
    this.bannerTime = 2.6;
    this.shake = 1.0;
    this.state = 'celebrate';
    this.stateTimer = 2.4;
    this.restart = () => this.setKickoff(1 - teamIdx);
  }

  deadBall(kind, x, z, teamIdx) {
    this.ball.pos.set(x, BALL.r, z);
    this.ball.vel.set(0, 0, 0);
    this.ball.owner = null;
    this.state = 'set';
    this.stateTimer = 0.7;
    this.banner = kind;
    this.subBanner = '';
    this.bannerTime = 1.0;
    // pull the nearest eligible taker onto the ball
    const team = this.teams[teamIdx];
    let best = null;
    let bd = 1e9;
    for (const p of team.players) {
      if (p.isGK && kind !== 'GOAL KICK') continue;
      if (!p.isGK && kind === 'GOAL KICK') continue;
      const d = p.pos.distanceToSquared(this.ball.pos);
      if (d < bd) { bd = d; best = p; }
    }
    if (best) {
      best.pos.set(x - team.side * 1.2, 0, z);
      best.vel.set(0, 0, 0);
      this.ball.take(best, 1.2);
      best.cooldown = 0.45;
    }
    if (teamIdx === this.userTeam) this.selectClosestToBall();
  }

  // ---------------------------------------------------------------- loop ---

  update(dt) {
    const inp = this.input;
    if (inp.hit('pause')) this.paused = !this.paused;
    if (this.paused) { inp.endFrame(); return; }

    if (this.hint > 0) this.hint -= dt;
    if (this.bannerTime > 0) this.bannerTime -= dt;
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 1.6);

    if (this.state !== 'play') {
      this.stateTimer -= dt;
      if (this.stateTimer <= 0) {
        if (this.restart) { this.restart(); this.restart = null; }
        this.state = 'play';
      }
    }

    const live = this.state === 'play';
    if (live) this.advanceClock(dt);

    this.updateCameraBasis();

    // --- control ---------------------------------------------------------
    if (inp.hit('toggleAi')) {
      this.ai = !this.ai;
      this.banner = this.ai ? 'AI ON' : 'MANUAL';
      this.subBanner = '';
      this.bannerTime = 1.2;
    }
    if (inp.hit('toggleTeam')) this.setUserTeam(this.oppTeam);
    if (inp.hit('switch')) this.cycleControlled();
    // Automatic switching only makes sense against an AI. In manual mode you
    // keep whoever you picked until you cycle again. Either way a manual Q
    // holds for a moment so the auto-switch cannot cancel it instantly.
    if (this.switchLock > 0) this.switchLock -= dt;
    if (this.ai && this.switchLock <= 0) {
      const owner = this.ball.owner;
      if (owner && owner.team === this.userTeam) this.controlled = owner;
      else if (!owner || owner.team !== this.userTeam) {
        this.selectNearest(this.userTeam, false);
      }
    }
    this.spotlight = this.nearestOf(this.oppTeam, this.ball.pos);

    for (const t of this.teams) {
      for (const p of t.players) {
        if (p === this.controlled && !this.demo) this.humanControl(p, dt, live);
        else if (this.ai) this.aiControl(p, t, dt, live);
      }
    }

    // --- integrate -------------------------------------------------------
    for (const p of this.all) {
      // Heavy drag only when he is NOT driving. Applying it while running
      // capped everyone at accel/friction, so the run and sprint top speeds
      // could never actually be reached.
      const f = p.driving && p.stunned <= 0 ? PLAY.driveDrag : PLAY.friction;
      const drag = Math.exp(-f * dt * (p.stunned > 0 ? 2.5 : 1));
      p.vel.x *= drag;
      p.vel.z *= drag;
      p.driving = false;
      p.update(dt, this.camBasis);
    }
    this.separate();

    if (this.ball.owner) this.carry(dt);
    else this.ball.update(dt);

    // no poaching the ball off a set-piece taker during the restart pause
    if (live) {
      this.contest(dt);
      this.rules();
    }

    // HUD "pressure" gauge: how far the opposition has pushed play toward the
    // goal YOU are defending, whichever side you picked
    const rel = this.teams[this.userTeam].side * this.ball.pos.x;
    const deep = Math.max(0, Math.min(1, (HALF_L * 0.2 - rel) / (HALF_L * 1.2)));
    this.pressure += (deep - this.pressure) * (1 - Math.exp(-1.2 * dt));

    // --- presentation ----------------------------------------------------
    const c = this.controlled;
    this.ring.visible = !!c;
    if (c) this.ring.position.set(c.pos.x, 0.05, c.pos.z);

    this.updateCamera(dt);
    this.updateMarker(c);
    this.hud.draw(this);
    inp.endFrame();
  }

  advanceClock(dt) {
    const H = MATCH.halfMinutes;
    this.clock += dt * (H / MATCH.secondsPerHalf);
    const endOfHalf = this.half === 1 ? H : H * 2;
    if (this.clock >= endOfHalf) {
      this.clock = endOfHalf;
      if (this.half === 1) {
        this.half = 2;
        this.clock = H;
        this.added = 0;
        this.banner = 'HALF TIME';
        this.subBanner = '';
        this.bannerTime = 2.4;
        this.state = 'celebrate';
        this.stateTimer = 2.4;
        this.restart = () => this.setKickoff(1);
      } else {
        this.banner = 'FULL TIME';
        this.subBanner = `${this.teams[0].kit.code} ${this.teams[0].score} - ${this.teams[1].score} ${this.teams[1].kit.code}`;
        this.bannerTime = 4;
        this.state = 'over';
        this.stateTimer = 5;
        this.restart = () => {
          this.half = 1;
          this.clock = 0;
          this.teams[0].score = 0;
          this.teams[1].score = 0;
          this.setKickoff(0);
        };
      }
    }
    const toWhistle = endOfHalf - this.clock;
    this.added = toWhistle < 1.5 ? 4 : 0;
  }

  // ------------------------------------------------------------- control ---

  get oppTeam() {
    return 1 - this.userTeam;
  }

  /**
   * The point players are ranked against.
   *
   * While someone is dribbling, that is simply where the ball is — it travels
   * with him, so predicting a resting place would be meaningless. Once it has
   * been struck we run the real physics forward and use where it will END UP,
   * so switching gives you whoever can actually meet it.
   */
  ballTarget() {
    const b = this.ball;
    if (b.owner) return b.pos;
    return b.predictRest(HALF_L + 4, HALF_W + 4);
  }

  /**
   * Your side's players ranked by who can get to the ball first.
   *
   * - measured on the ground plane, so a lofted ball is not "further away"
   * - ranked against where the ball is going (see ballTarget)
   * - the keeper is only a candidate when the ball is heading near his own
   *   goal; otherwise switching to him would pull him out of the net
   */
  byBallDistance() {
    const b = this.ball;
    const t = this.ballTarget();
    const tx = t.x;
    const tz = t.z;

    const ownGoalX = -this.teams[this.userTeam].attackX;
    const keeperNeeded = Math.hypot(tx - ownGoalX, tz) < GK_CLAIM;

    const players = this.teams[this.userTeam].players
      .filter((p) => !p.isGK || keeperNeeded);
    const pool = players.length ? players : this.teams[this.userTeam].players;

    return pool.slice().sort((a, b2) => (
      Math.hypot(a.pos.x - tx, a.pos.z - tz) - Math.hypot(b2.pos.x - tx, b2.pos.z - tz)
    ));
  }

  /** The default selection: whoever on your side is closest to the ball. */
  selectClosestToBall() {
    const p = this.byBallDistance()[0];
    if (p) this.controlled = p;
  }

  /**
   * Q. Always hands you the player on YOUR team closest to the ball, skipping
   * the one you already have. (Stepping through a distance-ranked list instead
   * meant repeated presses walked you further and further from the ball.)
   */
  cycleControlled() {
    const order = this.byBallDistance().filter((p) => p !== this.controlled);
    if (!order.length) return;
    this.controlled = order[0];
    // Stop the AI-mode auto-switch from undoing the pick on the same frame.
    this.switchLock = 1.2;
  }

  /** Switch which side you are playing as. */
  setUserTeam(idx) {
    this.userTeam = idx;
    this.selectClosestToBall();
    this.banner = `YOU ARE ${this.teams[idx].kit.code}`;
    this.subBanner = '';
    this.bannerTime = 1.4;
  }

  /**
   * AI-mode auto-switch. Uses the SAME ranking as Q so the two can't disagree
   * about who is closest; the hysteresis stops it flickering between two
   * players who are near enough to level.
   */
  selectNearest(teamIdx, force) {
    if (teamIdx !== this.userTeam) return;
    const order = this.byBallDistance();
    const p = order[0];
    if (!p) return;
    const cur = this.controlled;
    const curRank = order.indexOf(cur);
    if (force || curRank < 0 || cur.team !== teamIdx
        || cur.pos.distanceTo(this.ball.pos) > p.pos.distanceTo(this.ball.pos) + 4) {
      this.controlled = p;
    }
  }

  nearestOf(teamIdx, point, skipGK = false) {
    let best = null;
    let bd = 1e9;
    for (const p of this.teams[teamIdx].players) {
      if (skipGK && p.isGK && point.distanceTo(p.home) > 16) continue;
      const d = p.pos.distanceToSquared(point);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  humanControl(p, dt, live) {
    const inp = this.input;
    const ax = inp.axis();
    const b = this.camBasis;
    let mx = ax.x * b.rx + ax.y * b.fx;
    let mz = ax.x * b.rz + ax.y * b.fz;

    const sprinting = inp.held('sprint') && p.stamina > 0.05 && ax.len > 0.1;
    const top = sprinting ? PLAY.sprintSpeed : PLAY.runSpeed;
    p.stamina = Math.max(0, Math.min(1,
      p.stamina + (sprinting ? -PLAY.staminaDrain : PLAY.staminaRegen) * dt));

    if (live && ax.len > 0.05) {
      p.vel.x += mx * PLAY.accel * dt;
      p.vel.z += mz * PLAY.accel * dt;
      p.face(mx, mz);
      p.driving = true;
    }
    const sp = Math.hypot(p.vel.x, p.vel.z);
    if (sp > top) { p.vel.x *= top / sp; p.vel.z *= top / sp; }

    if (!live) return;

    const owns = this.ball.owner === p;

    // charge & release the shot
    if (owns) {
      if (inp.held('shoot')) {
        p.charging = true;
        p.charge = Math.min(1, p.charge + PLAY.chargeRate * dt);
      }
      if (inp.let_go('shoot') && p.charging) {
        this.shoot(p, p.charge, ax);
        p.charging = false;
        p.charge = 0;
      }
      if (inp.hit('pass')) this.pass(p, false, ax);
      if (inp.hit('lob')) this.pass(p, true, ax);
    } else {
      p.charge = Math.max(0, p.charge - dt * 2);
      p.charging = false;
      if (inp.hit('shoot') && p.cooldown <= 0) this.tackle(p);
      if (inp.hit('pass') || inp.hit('lob')) this.cycleControlled();
    }
  }

  /**
   * The ball goes where the player is facing — i.e. the way you are running.
   * Aim assist only nudges the shot onto the target when he is ALREADY
   * pointed roughly at the goal; it never overrides the direction you chose.
   */
  shoot(p, charge, ax, spread = 0) {
    let dx = p.facing.x;
    let dz = p.facing.y;

    // direction to the goal, offset sideways by how far the stick is held
    const goalX = this.teams[p.team].attackX;
    const aimZ = Math.max(-FIELD.goalWidth / 2 + 1,
      Math.min(FIELD.goalWidth / 2 - 1, (ax ? ax.x : 0) * 4.5));
    let gx = goalX + p.side * 2 - p.pos.x;
    let gz = aimZ - p.pos.z;
    const gl = Math.hypot(gx, gz) || 1;
    gx /= gl; gz /= gl;

    const aligned = dx * gx + dz * gz; // 1 = facing straight at the goal
    if (aligned > ASSIST_COS) {
      const assist = ((aligned - ASSIST_COS) / (1 - ASSIST_COS)) * ASSIST_MAX;
      dx = dx * (1 - assist) + gx * assist;
      dz = dz * (1 - assist) + gz * assist;
      const dl = Math.hypot(dx, dz) || 1;
      dx /= dl; dz /= dl;
    }

    if (spread) {
      const a = (rand() - 0.5) * spread;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const nx = dx * c - dz * s;
      dz = dx * s + dz * c;
      dx = nx;
    }
    const power = PLAY.shootMin + (PLAY.shootMax - PLAY.shootMin) * charge;
    // only loft it for range when he is actually shooting at the goal
    const reach = aligned > 0.5 ? Math.max(0, (gl - 22) * 0.14) : 0;
    const lift = 2.8 + charge * 7.0 + reach;
    this.ball.kick(dx, dz, power, lift);
    this.ball.lastTouch = p;
    p.kickTimer = 0.28;
    p.cooldown = PLAY.kickCooldown;
    p.face(dx, dz);
  }

  pass(p, lob, ax) {
    const mate = this.bestPassTarget(p, ax);
    let dx;
    let dz;
    let power;
    if (mate) {
      dx = mate.pos.x - p.pos.x + mate.vel.x * 0.28;
      dz = mate.pos.z - p.pos.z + mate.vel.z * 0.28;
      const d = Math.hypot(dx, dz);
      if (!ax) {
        // AI passes are not laser guided — long ones drift
        const e = d * 0.055;
        dx += (rand() - 0.5) * e;
        dz += (rand() - 0.5) * e;
      }
      power = Math.max(PLAY.passMin, Math.min(PLAY.passMax, d * (lob ? 1.5 : 1.45)));
    } else {
      dx = p.facing.x;
      dz = p.facing.y;
      power = lob ? PLAY.passMax : PLAY.passMin + 4;
    }
    this.ball.kick(dx, dz, power, lob ? 9 : 0.6);
    this.ball.lastTouch = p;
    p.kickTimer = 0.22;
    p.cooldown = PLAY.kickCooldown;
    p.face(dx, dz);
  }

  bestPassTarget(p, ax) {
    const team = this.teams[p.team];
    const wantX = ax ? ax.x * this.camBasis.rx + ax.y * this.camBasis.fx : p.facing.x;
    const wantZ = ax ? ax.x * this.camBasis.rz + ax.y * this.camBasis.fz : p.facing.y;
    const wl = Math.hypot(wantX, wantZ);
    const wx = wl > 0.1 ? wantX / wl : p.facing.x;
    const wz = wl > 0.1 ? wantZ / wl : p.facing.y;

    let best = null;
    let bestScore = -1e9;
    for (const m of team.players) {
      if (m === p || m.isGK) continue;
      const dx = m.pos.x - p.pos.x;
      const dz = m.pos.z - p.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 3 || d > 42) continue;
      const dot = (dx / d) * wx + (dz / d) * wz;
      if (dot < 0.15) continue;
      let score = dot * 26 - d * 0.24 + (m.pos.x - p.pos.x) * p.side * 0.32;
      // penalise passing lanes with an opponent in them
      for (const o of this.teams[1 - p.team].players) {
        const t = ((o.pos.x - p.pos.x) * dx + (o.pos.z - p.pos.z) * dz) / (d * d);
        if (t < 0.05 || t > 1) continue;
        const px = p.pos.x + dx * t - o.pos.x;
        const pz = p.pos.z + dz * t - o.pos.z;
        const off = Math.hypot(px, pz);
        if (off < 3.2) score -= (3.2 - off) * 9;
      }
      if (score > bestScore) { bestScore = score; best = m; }
    }
    return best;
  }

  tackle(p) {
    p.vel.x += p.facing.x * 22;
    p.vel.z += p.facing.y * 22;
    p.kickTimer = 0.3;
    p.cooldown = 0.55;
    const b = this.ball;
    const d = Math.hypot(b.pos.x - p.pos.x, b.pos.z - p.pos.z);
    if (d < PLAY.tackleRange && b.pos.y < 2) {
      if (b.owner && b.owner !== p) b.owner.stunned = 0.45;
      b.take(p);
      p.cooldown = 0.15;
    }
  }

  // ------------------------------------------------------------------ AI ---

  aiControl(p, team, dt, live) {
    const ball = this.ball;
    const mine = ball.owner && ball.owner.team === p.team;
    const goalX = team.attackX;
    const ownGoalX = -team.attackX;

    p.stamina = Math.min(1, p.stamina + PLAY.staminaRegen * dt * 0.6);
    if (!live || p.stunned > 0) return;

    let tx;
    let tz;
    let top = PLAY.runSpeed * 0.94;

    if (ball.owner === p) {
      this.aiWithBall(p, team, dt);
      return;
    }

    if (p.isGK) {
      p.holdTimer = 0;
      const relX = Math.max(0, 1 - Math.abs(ball.pos.x - ownGoalX) / 40);
      tx = ownGoalX + team.side * (1.6 + relX * 3.4);
      tz = Math.max(-FIELD.goalWidth / 2 - 1.5,
        Math.min(FIELD.goalWidth / 2 + 1.5, ball.pos.z * 0.62));

      // a struck ball on its way in: get across to where it will cross the line
      const towardGoal = (ownGoalX - ball.pos.x) * ball.vel.x > 0;
      const speed = Math.hypot(ball.vel.x, ball.vel.z);
      if (!ball.owner && towardGoal && speed > 9 && Math.abs(ball.vel.x) > 3) {
        const t = (ownGoalX - ball.pos.x) / ball.vel.x;
        if (t > 0 && t < 1.6) {
          // read the shot, but not perfectly, or nothing ever goes in
          const cross = ball.pos.z + ball.vel.z * t + (rand() - 0.5) * 3.2;
          tz = Math.max(-FIELD.goalWidth / 2, Math.min(FIELD.goalWidth / 2, cross));
          top = PLAY.sprintSpeed; // keeper slides across his line
        }
      }

      // rush the ball when it is loose in the six yard area
      const dToBall = Math.hypot(ball.pos.x - p.pos.x, ball.pos.z - p.pos.z);
      if (!ball.owner && Math.abs(ball.pos.x - ownGoalX) < 13 && dToBall < 12) {
        tx = ball.pos.x;
        tz = ball.pos.z;
        top = PLAY.sprintSpeed * 0.95;
      }
    } else {
      const chaser = this.teamChaser(team);
      if (chaser === p) {
        // intercept where the ball is heading
        const lead = Math.min(0.42, p.pos.distanceTo(ball.pos) / 45);
        tx = ball.pos.x + ball.vel.x * lead;
        tz = ball.pos.z + ball.vel.z * lead;
        if (ball.owner && ball.owner.team !== p.team) {
          // aim past the ball so body separation never leaves him parked
          // just outside tackling range
          const dx = ball.pos.x - p.pos.x;
          const dz = ball.pos.z - p.pos.z;
          const d = Math.hypot(dx, dz) || 1;
          tx = ball.pos.x + (dx / d) * 1.5;
          tz = ball.pos.z + (dz / d) * 1.5;
        }
        top = PLAY.sprintSpeed * (mine ? 0.86 : 0.92);
      } else {
        // hold shape, shifted toward the ball
        const shiftX = (ball.pos.x - p.home.x) * (mine ? 0.42 : 0.34);
        // wide players hold their flank in possession instead of collapsing
        // onto the ball, which is what stretches play across the pitch
        const wide = Math.abs(p.home.z) > FIELD.width * 0.25;
        const shiftZ = (ball.pos.z - p.home.z) * (wide && mine ? 0.16 : 0.42);
        tx = p.home.x + shiftX + (mine ? team.side * 6 : -team.side * 2);
        tz = p.home.z + shiftZ;
        // strikers push up, defenders stay behind the ball
        if (p.posType === 3 && mine) tx += team.side * 8;
        if (p.posType === 1) tx = Math.min(Math.abs(tx), Math.abs(ownGoalX) - 6) * Math.sign(tx || team.side * -1);
        top = PLAY.runSpeed * (mine ? 0.82 : 0.9);
      }
    }

    tx = Math.max(-HALF_L - 2, Math.min(HALF_L + 2, tx));
    tz = Math.max(-HALF_W - 2, Math.min(HALF_W + 2, tz));

    let dx = tx - p.pos.x;
    let dz = tz - p.pos.z;
    const d = Math.hypot(dx, dz);
    if (d > 0.6) {
      dx /= d; dz /= d;
      p.vel.x += dx * PLAY.accel * dt;
      p.vel.z += dz * PLAY.accel * dt;
      p.face(dx, dz);
      p.driving = true;
    } else if (!p.isGK) {
      p.face(ball.pos.x - p.pos.x, ball.pos.z - p.pos.z);
    }
    const sp = Math.hypot(p.vel.x, p.vel.z);
    if (sp > top) { p.vel.x *= top / sp; p.vel.z *= top / sp; }
  }

  teamChaser(team) {
    if (team._chaserT === this.frameId) return team._chaser;
    let best = null;
    let bd = 1e9;
    for (const p of team.players) {
      if (p.isGK) continue;
      const d = p.pos.distanceToSquared(this.ball.pos);
      if (d < bd) { bd = d; best = p; }
    }
    team._chaserT = this.frameId;
    team._chaser = best;
    return best;
  }

  aiWithBall(p, team, dt) {
    const goalX = team.attackX;

    // keepers never dribble out — they gather, look up, then clear it
    if (p.isGK) {
      p.vel.x *= 0.8;
      p.vel.z *= 0.8;
      p.holdTimer = (p.holdTimer || 0) + dt;
      p.face(team.side, Math.sin(p.holdTimer * 3) * 0.4);
      if (p.holdTimer > 0.9 && p.cooldown <= 0) {
        p.holdTimer = 0;
        const mate = this.bestPassTarget(p, null);
        if (mate) this.pass(p, true, null);
        else this.ball.kick(team.side, (rand() - 0.5) * 0.7, 34, 10);
        this.ball.lastTouch = p;
        p.kickTimer = 0.25;
        p.cooldown = 0.6;
      }
      return;
    }

    const distGoal = Math.hypot(goalX - p.pos.x, -p.pos.z);
    p.think = (p.think || 0) - dt;

    // press: how crowded is he?
    let nearest = 1e9;
    for (const o of this.teams[1 - p.team].players) {
      nearest = Math.min(nearest, o.pos.distanceTo(p.pos));
    }

    if (p.think <= 0 && p.cooldown <= 0) {
      p.think = 0.18 + rand() * 0.2;
      if (distGoal < 24 && (nearest > 3.5 || distGoal < 14)) {
        const charge = Math.min(1, 0.4 + distGoal / 34);
        // longer range and heavier pressure make the AI less accurate, which
        // is what produces saves, rebounds and balls out of play
        const spread = 0.05 + distGoal * 0.006 + (nearest < 3 ? 0.09 : 0);
        const aim = (rand() - 0.5) * 1.6;
        // shots travel where a player faces, so turn onto the goal first —
        // otherwise he strikes it along whatever line he was dribbling
        p.face(goalX - p.pos.x, aim * 4.5 - p.pos.z);
        this.shoot(p, charge, { x: aim }, spread);
        return;
      }
      if (nearest < 5.0 || rand() < 0.22) {
        const mate = this.bestPassTarget(p, null);
        if (mate) { this.pass(p, distGoal > 34 && rand() < 0.3, null); return; }
      }
    }

    // Dribble at goal. Only cut inside once in range — pulling to the middle
    // everywhere squeezed every match into the central corridor.
    const pull = distGoal < 32 ? 0.5 : 0.1;
    let dx = goalX - p.pos.x;
    let dz = -p.pos.z * pull + Math.sin(performance.now() / 900 + p.idx) * 3;
    const d = Math.hypot(dx, dz) || 1;
    dx /= d; dz /= d;
    p.vel.x += dx * PLAY.accel * dt;
    p.vel.z += dz * PLAY.accel * dt;
    p.face(dx, dz);
    p.driving = true;
    // a carrier in space breaks into a sprint, otherwise he'd never escape
    const top = nearest > 6 ? PLAY.sprintSpeed * 0.86 : PLAY.runSpeed * 1.02;
    const sp = Math.hypot(p.vel.x, p.vel.z);
    if (sp > top) { p.vel.x *= top / sp; p.vel.z *= top / sp; }
  }

  // ------------------------------------------------------------- physics ---

  separate() {
    const minD = PLAY.radius * 2;
    for (let i = 0; i < this.all.length; i++) {
      for (let j = i + 1; j < this.all.length; j++) {
        const a = this.all[i];
        const b = this.all[j];
        const dx = b.pos.x - a.pos.x;
        const dz = b.pos.z - a.pos.z;
        const d2 = dx * dx + dz * dz;
        if (d2 > minD * minD || d2 < 1e-6) continue;
        const d = Math.sqrt(d2);
        const push = (minD - d) * 0.5;
        const nx = dx / d;
        const nz = dz / d;
        a.pos.x -= nx * push; a.pos.z -= nz * push;
        b.pos.x += nx * push; b.pos.z += nz * push;
      }
    }
  }

  carry(dt) {
    const o = this.ball.owner;
    const wob = Math.sin(performance.now() / 90) * 0.14 * Math.min(1, o.speed / 8);
    const dist = PLAY.dribbleDist + Math.min(0.9, o.speed * 0.055);
    this.ball.pos.set(
      o.pos.x + o.facing.x * dist - o.facing.y * wob,
      BALL.r,
      o.pos.z + o.facing.y * dist + o.facing.x * wob,
    );
    this.ball.vel.set(o.vel.x, 0, o.vel.z);
    this.ball.frame = (this.ball.frame + o.speed * dt * 1.6) % 4;
    this.ball.sprite.position.copy(this.ball.pos);
    this.ball.tex.offset.set(Math.floor(this.ball.frame) / 4, 0);
    this.ball.shadow.position.set(this.ball.pos.x + 0.2, 0.03, this.ball.pos.z + 0.28);
    this.ball.shadow.scale.setScalar(1);
    this.ball.shadow.material.opacity = 0.75;
    this.ball.lastTouch = o;
  }

  contest(dt) {
    const b = this.ball;
    if (b.protect > 0) b.protect -= dt;

    if (b.owner) {
      if (b.protect > 0) return;
      // Once a keeper has gathered it the ball is dead — robbing him just
      // produced tap-ins while he was still on his catch cooldown.
      if (b.owner.isGK) return;
      // Opponents nick it off the carrier. Measured against the ball, not the
      // carrier's body, so the separation radius can't create a stalemate.
      const carrierSpeed = Math.hypot(b.owner.vel.x, b.owner.vel.z);
      const slip = 1 - Math.min(0.62, carrierSpeed / 24);
      for (const o of this.teams[1 - b.owner.team].players) {
        if (o.cooldown > 0 || o.stunned > 0) continue;
        const d = Math.hypot(o.pos.x - b.pos.x, o.pos.z - b.pos.z);
        if (d < 2.2) {
          const steal = o.isGK ? 0.85 : (0.034 + (o === this.controlled ? 0.03 : 0)) * slip;
          if (rand() < steal) {
            b.owner.stunned = 0.3;
            b.owner.cooldown = 0.5;
            b.take(o);
            o.cooldown = 0.12;
            break;
          }
        }
      }
      return;
    }

    if (b.pos.y > 2.6) return;
    // A hard pass is difficult to intercept; a loose ball is easy to collect.
    // Reach therefore SHRINKS with ball speed — the opposite made every pass
    // get cut out on the spot and play never left midfield.
    const speed = Math.hypot(b.vel.x, b.vel.z);
    const base = PLAY.controlDist * (0.4 + 0.6 * (1 - Math.min(1, speed / 26)));
    let best = null;
    for (const p of this.all) {
      if (p.cooldown > 0 || p.stunned > 0) continue;
      const d = Math.hypot(b.pos.x - p.pos.x, b.pos.z - p.pos.z);
      // keepers need a wide catch radius now that shots arrive this fast
      const reach = p.isGK ? base + 1.5 : base;
      if (d < reach && (!best || d < best.d)) best = { p, d };
    }
    if (best) {
      b.take(best.p);
      b.vel.set(0, 0, 0);
      if (best.p.isGK) {
        best.p.cooldown = 0.5;
        best.p.kickTimer = 0.2;
      }
    }
  }

  rules() {
    const b = this.ball;
    const inGoalMouth = Math.abs(b.pos.z) < FIELD.goalWidth / 2 && b.pos.y < FIELD.goalHeight;

    for (const s of [-1, 1]) {
      const line = s * HALF_L;
      const past = s > 0 ? b.pos.x > line + BALL.r : b.pos.x < line - BALL.r;
      if (!past) continue;
      if (inGoalMouth && Math.abs(b.pos.x) < HALF_L + FIELD.goalDepth) {
        // s = +1 is team 0's attacking goal
        this.goal(s > 0 ? 0 : 1);
        return;
      }
      // out behind the goal line
      const attackerIsTeam = s > 0 ? 0 : 1;
      const last = b.lastTouch;
      const byAttacker = !last || last.team === attackerIsTeam;
      const defTeam = s > 0 ? 1 : 0;
      if (byAttacker) {
        this.deadBall('GOAL KICK', line - s * FIELD.sixLength, 0, defTeam);
      } else {
        this.deadBall('CORNER', line - s * 1.2, Math.sign(b.pos.z || 1) * (HALF_W - 1.2), attackerIsTeam);
      }
      return;
    }

    if (Math.abs(b.pos.z) > HALF_W + BALL.r) {
      const last = b.lastTouch;
      const team = last ? 1 - last.team : 0;
      this.deadBall('THROW IN', Math.max(-HALF_L + 4, Math.min(HALF_L - 4, b.pos.x)),
        Math.sign(b.pos.z) * (HALF_W - 0.4), team);
    }
  }

  // -------------------------------------------------------------- camera ---

  updateCameraBasis() {
    // forward = where the camera looks (projected on the ground)
    const fx = Math.sin(this.camYaw);
    const fz = Math.cos(this.camYaw);
    this.camBasis.fx = fx;
    this.camBasis.fz = fz;
    // right = cross(forward, up) — getting this sign wrong mirrors both the
    // stick mapping and the sprite facing index.
    this.camBasis.rx = -fz;
    this.camBasis.rz = fx;
  }

  updateCamera(dt) {
    const b = this.ball;
    // Follow the ball normally. In manual mode the ball often sits still while
    // you walk someone across the pitch, so track your player instead.
    const focus = !this.ai && this.controlled ? this.controlled : b;

    // lead the camera slightly ahead of the focus so play stays in frame
    const lookX = Math.max(-HALF_L + 6, Math.min(HALF_L - 6, focus.pos.x + focus.vel.x * 0.22));
    const lookZ = Math.max(-HALF_W, Math.min(HALF_W,
      focus.pos.z * CAMERA.followZ + CAMERA.lookBias));
    const k = 1 - Math.exp(-4.6 * dt);
    this.camTarget.x += (lookX - this.camTarget.x) * k;
    this.camTarget.z += (lookZ - this.camTarget.z) * k;

    const { dist, height, lookHeight } = CAMERA;
    const ox = -Math.sin(this.camYaw) * dist;
    const oz = -Math.cos(this.camYaw) * dist;

    const sh = this.shake * this.shake;
    this.camera.position.set(
      this.camTarget.x + ox + (rand() - 0.5) * sh * 2.5,
      height + (rand() - 0.5) * sh * 2.5,
      this.camTarget.z + oz,
    );
    this.camera.lookAt(this.camTarget.x, lookHeight, this.camTarget.z);
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}
