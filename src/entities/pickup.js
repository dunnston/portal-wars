import { BALANCE } from '../config/balance.js';
import { PALETTE } from '../config/theme.js';
import { hexA, roundRect, glowCircle } from '../engine/draw.js';
import { moveBody } from '../engine/physics.js';
import { TAU, rand } from '../core/util.js';

export const KIT_STATE = { IDLE: 'idle', CARRIED: 'carried', LOOSE: 'loose', GONE: 'gone' };

/**
 * The repair kit. Only one exists at a time; it is either sitting at its spawn
 * point, on a player's back, or tumbling loose after being dropped.
 */
export class RepairKit {
  constructor(spawn) {
    this.spawn = spawn;
    this.w = 30;
    this.h = 28;
    this.x = spawn.x - 15;
    this.y = spawn.y - 40;
    this.vx = 0;
    this.vy = 0;
    this.state = KIT_STATE.IDLE;
    this.carrier = null;
    this.bob = rand(0, TAU);
    this.spawnPop = 0;
    this.dropTimer = 0;      // brief no-pickup window after being dropped
    this.grounded = false;
  }

  get cx() { return this.x + this.w / 2; }
  get cy() { return this.y + this.h / 2; }

  placeAtSpawn() {
    this.x = this.spawn.x - this.w / 2;
    this.y = this.spawn.y - 46;
    this.vx = this.vy = 0;
    this.state = KIT_STATE.IDLE;
    this.carrier = null;
    this.spawnPop = 1;
    this.dropTimer = 0;
  }

  pickUp(player) {
    this.state = KIT_STATE.CARRIED;
    this.carrier = player;
    this.vx = this.vy = 0;
  }

  drop(fromPlayer, dirX, thrown) {
    this.state = KIT_STATE.LOOSE;
    this.carrier = null;
    this.x = fromPlayer.x + fromPlayer.w / 2 - this.w / 2;
    this.y = fromPlayer.y - 6;
    const K = BALANCE.repairKit;
    this.vx = thrown ? dirX * K.throwVx : fromPlayer.vx * 0.4 + dirX * 60;
    this.vy = thrown ? K.throwVy : -180;
    this.dropTimer = 0.35;
    this.grounded = false;
  }

  update(dt, colliders, voidY) {
    this.bob += dt * 2.4;
    this.spawnPop = Math.max(0, this.spawnPop - dt * 2);
    this.dropTimer = Math.max(0, this.dropTimer - dt);

    if (this.state === KIT_STATE.CARRIED) {
      const p = this.carrier;
      this.x = p.x + p.w / 2 - this.w / 2 - p.facing * 12;
      this.y = p.y + 4;
      return;
    }

    if (this.state === KIT_STATE.LOOSE) {
      this.vy += 1900 * dt;
      this.vy = Math.min(this.vy, 1100);
      this.vx *= Math.exp(-2.2 * dt);
      const body = { x: this.x, y: this.y, w: this.w, h: this.h, vx: this.vx, vy: this.vy, dropTimer: 0 };
      const r = moveBody(body, colliders, dt);
      this.x = body.x; this.y = body.y; this.vx = body.vx; this.vy = body.vy;
      this.grounded = r.grounded;
      if (r.grounded) this.vx *= 0.82;
      if (this.y > voidY) this.state = KIT_STATE.GONE;    // lost to the void
      if (this.x < -60 || this.x > 1660) this.state = KIT_STATE.GONE;
    }
  }

  draw(ctx, time) {
    if (this.state === KIT_STATE.GONE) return;
    const carried = this.state === KIT_STATE.CARRIED;
    const bobY = this.state === KIT_STATE.IDLE ? Math.sin(this.bob) * 5 : 0;
    const cx = this.cx;
    const cy = this.cy + bobY;
    const pop = 1 + this.spawnPop * 0.5;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(pop, pop);

    if (!carried) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      glowCircle(ctx, 0, 0, 42 + Math.sin(time * 3) * 5, '#7dffcf', 0.55);
      ctx.restore();
    }

    // Crate
    ctx.fillStyle = '#1d3b4d';
    roundRect(ctx, -this.w / 2, -this.h / 2, this.w, this.h, 5);
    ctx.fill();
    ctx.strokeStyle = '#7dffcf';
    ctx.lineWidth = 2.2;
    ctx.stroke();

    // Wrench glyph
    ctx.strokeStyle = '#c9fff0';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-6, 7); ctx.lineTo(5, -4);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(7, -6, 4.4, 0.6, 5.2);
    ctx.stroke();

    // Energy ticks
    ctx.fillStyle = hexA('#7dffcf', 0.6 + 0.4 * Math.sin(time * 6));
    ctx.fillRect(-this.w / 2 + 3, this.h / 2 - 5, this.w - 6, 2.5);

    ctx.restore();

    if (this.state === KIT_STATE.IDLE) {
      ctx.save();
      ctx.globalAlpha = 0.55 + 0.25 * Math.sin(time * 4);
      ctx.strokeStyle = '#7dffcf';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx - 9, cy - 30 - Math.sin(time * 4) * 3);
      ctx.lineTo(cx, cy - 38 - Math.sin(time * 4) * 3);
      ctx.lineTo(cx + 9, cy - 30 - Math.sin(time * 4) * 3);
      ctx.stroke();
      ctx.restore();
    }
  }
}

/** A health pack tied to a fixed arena spot with its own respawn timer. */
export class HealthPack {
  constructor(spot, delay) {
    this.spot = spot;
    this.w = 28;
    this.h = 28;
    this.x = spot.x - 14;
    this.y = spot.y - 40;
    this.active = false;
    this.timer = delay;
    this.bob = rand(0, TAU);
    this.pop = 0;
    this.alive = true;      // false once its platform drowns
  }

  get cx() { return this.x + this.w / 2; }
  get cy() { return this.y + this.h / 2; }

  update(dt, voidY) {
    this.bob += dt * 2.8;
    this.pop = Math.max(0, this.pop - dt * 2.4);
    if (this.spot.y >= voidY) { this.alive = false; this.active = false; return; }
    this.alive = true;
    if (!this.active) {
      this.timer -= dt;
      if (this.timer <= 0) { this.active = true; this.pop = 1; }
    }
  }

  consume() {
    this.active = false;
    this.timer = BALANCE.healthPack.respawnDelay;
  }

  draw(ctx, time) {
    const bobY = Math.sin(this.bob) * 5;
    const cx = this.cx;
    const cy = this.cy + bobY;

    if (!this.active) {
      if (!this.alive) return;
      // Ghost outline showing where and roughly when it returns.
      const k = 1 - this.timer / BALANCE.healthPack.respawnDelay;
      ctx.save();
      ctx.globalAlpha = 0.16 + k * 0.16;
      ctx.strokeStyle = '#ff96a8';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 5]);
      roundRect(ctx, cx - 13, cy - 13, 26, 26, 6);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(cx, cy, 17, -Math.PI / 2, -Math.PI / 2 + TAU * k);
      ctx.globalAlpha = 0.4;
      ctx.stroke();
      ctx.restore();
      return;
    }

    const pop = 1 + this.pop * 0.6;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(pop, pop);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    glowCircle(ctx, 0, 0, 38 + Math.sin(time * 3.4) * 4, '#ff6f86', 0.6);
    ctx.restore();

    ctx.fillStyle = '#fff3f5';
    roundRect(ctx, -14, -14, 28, 28, 7);
    ctx.fill();
    ctx.strokeStyle = '#ff5f7a';
    ctx.lineWidth = 2.4;
    ctx.stroke();

    ctx.fillStyle = '#ff5f7a';
    ctx.fillRect(-3.6, -9, 7.2, 18);
    ctx.fillRect(-9, -3.6, 18, 7.2);
    ctx.restore();
  }
}

export function drawVoidHaze(ctx, voidY, w, h, time, intensity) {
  const top = Math.max(0, voidY);
  const g = ctx.createLinearGradient(0, top - 90, 0, h);
  g.addColorStop(0, hexA(PALETTE.voidGlow, 0));
  g.addColorStop(0.35, hexA(PALETTE.voidTop, 0.55 + intensity * 0.25));
  g.addColorStop(1, hexA(PALETTE.voidDeep, 0.98));
  ctx.fillStyle = g;
  ctx.fillRect(0, top - 90, w, h - top + 120);

  // Surface shimmer
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = hexA(PALETTE.voidGlow, 0.35 + intensity * 0.4);
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let x = 0; x <= w; x += 16) {
    const y = top + Math.sin(x * 0.013 + time * 1.7) * 6 + Math.sin(x * 0.031 - time * 2.3) * 3;
    if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.restore();
}
