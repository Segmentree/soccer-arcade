import * as THREE from 'three';
import { PLAY, BALL, FIELD } from './config.js';
import { buildPlayerAtlas, CELL, FRAMES, DIRS } from './sprites.js';

// World units per sprite pixel. At the default camera this is ~1 texel per
// screen pixel, which is what keeps sprite art crisp — anything drawn as a
// billboard should use it too.
export const UNIT = 0.128;
const SPR_W = CELL.w * UNIT;
const SPR_H = CELL.h * UNIT;

function billboardMaterial(map) {
  return new THREE.SpriteMaterial({
    map,
    transparent: true,
    alphaTest: 0.5,
    depthWrite: true,
    fog: false,
  });
}

export class Player {
  constructor(opts) {
    Object.assign(this, opts);
    this.pos = new THREE.Vector3(0, 0, 0);
    this.vel = new THREE.Vector3();
    this.home = new THREE.Vector3();
    this.facing = new THREE.Vector2(this.side, 0);
    this.speed = 0;
    this.animPhase = 0;
    this.frame = 0;
    this.dirIdx = 0;
    this.kickTimer = 0;
    this.stamina = 1;
    this.charge = 0;
    this.charging = false;
    this.cooldown = 0;
    this.stunned = 0;
    this.driving = false; // accelerating under control this frame
    this.isGK = this.role === 'GK';
    this.chase = 0;

    const tex = buildPlayerAtlas(this.kit, { skin: this.skin, hair: this.hair, n: this.n });
    tex.repeat.set(1 / FRAMES, 1 / DIRS);
    this.tex = tex;
    this.sprite = new THREE.Sprite(billboardMaterial(tex));
    this.sprite.scale.set(SPR_W, SPR_H, 1);
    this.sprite.center.set(0.5, 0.017);
    this.sprite.renderOrder = 6;
  }

  addTo(scene, shadowTex) {
    scene.add(this.sprite);
    this.shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(2.3, 1.4),
      new THREE.MeshBasicMaterial({
        map: shadowTex, transparent: true, depthWrite: false, fog: false, opacity: 0.85,
      }),
    );
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.renderOrder = 2;
    scene.add(this.shadow);
  }

  /** dirVec: intended facing in world XZ. */
  face(x, z) {
    const l = Math.hypot(x, z);
    if (l > 0.001) this.facing.set(x / l, z / l);
  }

  update(dt, camBasis) {
    this.pos.addScaledVector(this.vel, dt);
    this.speed = Math.hypot(this.vel.x, this.vel.z);

    // keep bodies roughly inside the run-off area
    const lx = FIELD.length / 2 + 5;
    const lz = FIELD.width / 2 + 5;
    this.pos.x = Math.max(-lx, Math.min(lx, this.pos.x));
    this.pos.z = Math.max(-lz, Math.min(lz, this.pos.z));

    if (this.kickTimer > 0) this.kickTimer -= dt;
    if (this.cooldown > 0) this.cooldown -= dt;
    if (this.stunned > 0) this.stunned -= dt;

    // animation
    if (this.speed > 0.6) {
      this.animPhase += dt * (2.2 + this.speed * 0.62);
      this.frame = 1 + (Math.floor(this.animPhase) % 4);
    } else {
      this.animPhase = 0;
      this.frame = 0;
    }
    if (this.kickTimer > 0) this.frame = 5;

    // direction relative to the camera
    const s = this.facing.x * camBasis.rx + this.facing.y * camBasis.rz;
    const d = this.facing.x * camBasis.fx + this.facing.y * camBasis.fz;
    let t = Math.atan2(s, -d);
    let idx = Math.round(t / (Math.PI / 4));
    idx = ((idx % 8) + 8) % 8;
    this.dirIdx = idx;

    this.tex.offset.set(this.frame / FRAMES, 1 - (this.dirIdx + 1) / DIRS);

    const bob = this.frame === 2 || this.frame === 4 ? 0.05 : 0;
    this.sprite.position.set(this.pos.x, bob, this.pos.z);
    this.shadow.position.set(this.pos.x - 0.45, 0.02, this.pos.z + 0.6);
  }
}

/**
 * One step of ball physics. Shared by the live ball and by the trajectory
 * prediction, so a predicted landing spot can never drift from where the ball
 * actually ends up.
 */
export function integrateBall(pos, vel, dt) {
  const onGround = pos.y <= BALL.r + 0.001;

  if (!onGround || vel.y > 0) {
    vel.y -= BALL.gravity * dt;
    const drag = Math.exp(-BALL.airDrag * dt);
    vel.x *= drag;
    vel.z *= drag;
  } else {
    const f = Math.exp(-BALL.rollDrag * dt);
    vel.x *= f;
    vel.z *= f;
    vel.y = 0;
  }

  pos.addScaledVector(vel, dt);

  if (pos.y < BALL.r) {
    pos.y = BALL.r;
    if (vel.y < -1.2) {
      vel.y = -vel.y * BALL.bounce;
      vel.x *= 0.9;
      vel.z *= 0.9;
    } else {
      vel.y = 0;
    }
  }

  const sp = Math.hypot(vel.x, vel.z);
  if (sp > BALL.maxSpeed) {
    vel.x *= BALL.maxSpeed / sp;
    vel.z *= BALL.maxSpeed / sp;
  }
}

const predPos = new THREE.Vector3();
const predVel = new THREE.Vector3();

export class Ball {
  constructor(tex, shadowTex) {
    this.pos = new THREE.Vector3(0, BALL.r, 0);
    this.vel = new THREE.Vector3();
    this.spin = 0;
    this.frame = 0;
    this.owner = null;
    this.lastTouch = null;
    // brief window after a touch where the carrier can't be robbed, so
    // possession can't ping-pong between two players every few frames
    this.protect = 0;
    this.tex = tex;
    tex.repeat.set(1 / 4, 1);
    this.sprite = new THREE.Sprite(billboardMaterial(tex));
    const s = 12 * UNIT * 1.15;
    this.sprite.scale.set(s, s, 1);
    this.sprite.renderOrder = 7;
    this.shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.25, 0.8),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, fog: false }),
    );
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.renderOrder = 2;
  }

  addTo(scene) {
    scene.add(this.sprite);
    scene.add(this.shadow);
  }

  kick(dirX, dirZ, power, lift = 0) {
    const l = Math.hypot(dirX, dirZ) || 1;
    this.vel.set((dirX / l) * power, lift, (dirZ / l) * power);
    this.owner = null;
    this.protect = 0;
    this.spin = power * 0.09;
  }

  take(player, protect = 0.45) {
    this.owner = player;
    this.lastTouch = player;
    this.protect = protect;
  }

  /**
   * Where a struck ball will come to rest, by running the real physics
   * forward. Returns a shared vector — read it, don't hold on to it.
   * `limit` clamps the search to just outside the pitch.
   */
  predictRest(limitX, limitZ, maxTime = 5) {
    predPos.copy(this.pos);
    predVel.copy(this.vel);
    const dt = 1 / 60; // same step as the live sim, so the two agree
    const steps = Math.ceil(maxTime / dt);
    for (let i = 0; i < steps; i++) {
      integrateBall(predPos, predVel, dt);
      const settled = predPos.y <= BALL.r + 0.01 && Math.hypot(predVel.x, predVel.z) < 0.8;
      const out = Math.abs(predPos.x) > limitX || Math.abs(predPos.z) > limitZ;
      if (settled || out) break;
    }
    predPos.x = Math.max(-limitX, Math.min(limitX, predPos.x));
    predPos.z = Math.max(-limitZ, Math.min(limitZ, predPos.z));
    return predPos;
  }

  update(dt) {
    integrateBall(this.pos, this.vel, dt);
    const sp = Math.hypot(this.vel.x, this.vel.z);
    this.spin *= Math.exp(-BALL.spinDecay * dt);
    this.frame = (this.frame + sp * dt * 1.4) % 4;

    this.sprite.position.copy(this.pos);
    this.tex.offset.set(Math.floor(this.frame) / 4, 0);

    const h = Math.max(0, this.pos.y - BALL.r);
    const shrink = 1 / (1 + h * 0.18);
    this.shadow.position.set(this.pos.x + 0.2 + h * 0.25, 0.03, this.pos.z + 0.28 + h * 0.32);
    this.shadow.scale.setScalar(shrink);
    this.shadow.material.opacity = 0.75 * shrink;
  }
}
