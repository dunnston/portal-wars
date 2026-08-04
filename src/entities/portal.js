import { BALANCE } from '../config/balance.js';
import { TEAMS } from '../config/theme.js';
import { hexA, roundRect } from '../engine/draw.js';
import { clamp, TAU, rand } from '../core/util.js';

export const PORTAL_STATE = { ACTIVE: 'active', DAMAGED: 'damaged', CRITICAL: 'critical', DESTROYED: 'destroyed' };

export class Portal {
  constructor(ownerIndex, spot, bonusHp = 0) {
    const B = BALANCE.portal;
    this.owner = ownerIndex;
    this.w = B.w;
    this.h = B.h;
    this.x = spot.x - B.w / 2;
    this.y = spot.y - B.h;
    this.cx = spot.x;
    this.cy = spot.y - B.h / 2;
    this.groundY = spot.y;
    this.maxHp = B.maxHp + bonusHp;
    this.hp = this.maxHp;
    this.ghostHp = 1;
    this.hitFlash = 0;
    this.destroyed = false;
    this.collapseT = 0;
    this.timeSinceDamage = 999;
    this.swirl = rand(0, TAU);
    this.shakeT = 0;
    this.cracks = [];
    this.alarmT = 0;
    this._lastState = PORTAL_STATE.ACTIVE;
  }

  get frac() { return clamp(this.hp / this.maxHp, 0, 1); }

  get state() {
    if (this.destroyed) return PORTAL_STATE.DESTROYED;
    const f = this.frac;
    if (f <= BALANCE.portal.criticalAt) return PORTAL_STATE.CRITICAL;
    if (f <= BALANCE.portal.damagedAt) return PORTAL_STATE.DAMAGED;
    return PORTAL_STATE.ACTIVE;
  }

  get respawnTime() {
    const P = BALANCE.player;
    switch (this.state) {
      case PORTAL_STATE.CRITICAL: return P.respawnTimeCritical;
      case PORTAL_STATE.DAMAGED: return P.respawnTimeDamaged;
      default: return P.respawnTime;
    }
  }

  get rect() { return { x: this.x, y: this.y, w: this.w, h: this.h }; }

  /** @returns {{destroyed:boolean, stateChanged:boolean}} */
  damage(amount) {
    if (this.destroyed) return { destroyed: false, stateChanged: false };
    const before = this.state;
    this.hp = Math.max(0, this.hp - amount);
    this.hitFlash = 1;
    this.shakeT = 0.28;
    this.timeSinceDamage = 0;
    this._addCrack();
    if (this.hp <= 0) {
      this.destroyed = true;
      this.collapseT = 0;
      return { destroyed: true, stateChanged: true };
    }
    return { destroyed: false, stateChanged: this.state !== before };
  }

  repair(amount) {
    if (this.destroyed) return 0;
    const before = this.hp;
    this.hp = Math.min(this.maxHp, this.hp + amount);
    const healed = this.hp - before;
    // Drop cracks proportional to how much was restored.
    const keep = Math.max(0, Math.round(this.cracks.length * this.frac * 0.9));
    this.cracks.length = Math.min(this.cracks.length, keep);
    return healed;
  }

  _addCrack() {
    if (this.cracks.length > 16) return;
    if (this.frac > 0.9) return;
    const a = rand(0, TAU);
    const pts = [];
    let px = Math.cos(a) * rand(4, 12);
    let py = Math.sin(a) * rand(4, 12);
    pts.push({ x: px, y: py });
    const segs = Math.floor(rand(3, 6));
    let dir = a + rand(-0.5, 0.5);
    for (let i = 0; i < segs; i++) {
      const len = rand(8, 20);
      dir += rand(-0.8, 0.8);
      px += Math.cos(dir) * len;
      py += Math.sin(dir) * len * 1.25;
      pts.push({ x: px, y: py });
    }
    this.cracks.push(pts);
  }

  update(dt, overtime) {
    this.swirl += dt * (1.1 + (1 - this.frac) * 2.4);
    this.hitFlash = Math.max(0, this.hitFlash - dt * 7);
    this.shakeT = Math.max(0, this.shakeT - dt);
    this.timeSinceDamage += dt;

    if (this.destroyed) {
      this.collapseT = Math.min(1, this.collapseT + dt * 0.8);
      return;
    }

    if (this.state === PORTAL_STATE.CRITICAL) this.alarmT += dt;
    else this.alarmT = 0;

    const P = BALANCE.portal;
    if (!overtime && this.timeSinceDamage > P.passiveRegenDelay && this.frac < P.passiveRegenCap) {
      this.hp = Math.min(this.maxHp * P.passiveRegenCap, this.hp + P.passiveRegenRate * dt);
    }

    this.ghostHp += (this.frac - this.ghostHp) * Math.min(1, dt * 1.6);
  }

  /** Void submersion is an instant kill for a portal. */
  drownIfSubmerged(voidY) {
    if (this.destroyed) return false;
    if (this.groundY >= voidY) {
      this.hp = 0;
      this.destroyed = true;
      this.collapseT = 0;
      return true;
    }
    return false;
  }

  draw(ctx, time) {
    const t = TEAMS[this.owner];
    const st = this.state;
    const f = this.frac;

    const shake = this.shakeT > 0 ? this.shakeT * 12 : 0;
    const ox = shake ? Math.sin(time * 70) * shake : 0;
    const oy = shake ? Math.cos(time * 61) * shake * 0.6 : 0;

    ctx.save();
    ctx.translate(this.cx + ox, this.cy + oy);

    if (this.destroyed) { this._drawDestroyed(ctx, t, time); ctx.restore(); return; }

    // Flicker gets worse as health drops.
    let flicker = 1;
    if (st === PORTAL_STATE.CRITICAL) {
      flicker = 0.42 + 0.58 * Math.abs(Math.sin(time * 13.7)) * (Math.random() > 0.06 ? 1 : 0.2);
    } else if (st === PORTAL_STATE.DAMAGED) {
      flicker = 0.74 + 0.26 * Math.sin(time * 6.1);
    }

    const rw = this.w / 2;
    const rh = this.h / 2;

    // Ambient glow
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, rw * 3.4);
    glow.addColorStop(0, hexA(t.portalCore, 0.5 * flicker));
    glow.addColorStop(0.4, hexA(t.primary, 0.22 * flicker));
    glow.addColorStop(1, hexA(t.primary, 0));
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, rw * 3.4, 0, TAU);
    ctx.fill();
    ctx.restore();

    // Swirling core
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0, 0, rw * 0.82, rh * 0.9, 0, 0, TAU);
    ctx.clip();
    const core = ctx.createRadialGradient(0, 0, 2, 0, 0, rw * 1.2);
    core.addColorStop(0, hexA('#ffffff', 0.95 * flicker));
    core.addColorStop(0.28, hexA(t.portalCore, 0.9 * flicker));
    core.addColorStop(0.7, hexA(t.secondary, 0.75 * flicker));
    core.addColorStop(1, hexA(t.dark, 0.9));
    ctx.fillStyle = core;
    ctx.fillRect(-rw, -rh, this.w, this.h);

    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 5; i++) {
      const a = this.swirl * (1 + i * 0.22) + i * 1.25;
      ctx.strokeStyle = hexA(i % 2 ? '#ffffff' : t.accent, 0.28 * flicker);
      ctx.lineWidth = 3 - i * 0.4;
      ctx.beginPath();
      for (let s = 0; s <= 30; s++) {
        const k = s / 30;
        const rr = k * rw * 0.9;
        const ang = a + k * 6.5;
        ctx.lineTo(Math.cos(ang) * rr, Math.sin(ang) * rr * 1.08);
      }
      ctx.stroke();
    }
    ctx.restore();

    // Frame
    ctx.lineWidth = 7;
    ctx.strokeStyle = hexA(t.primary, 0.95);
    ctx.beginPath();
    ctx.ellipse(0, 0, rw * 0.86, rh * 0.93, 0, 0, TAU);
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.strokeStyle = hexA(t.accent, 0.9 * flicker);
    ctx.stroke();

    // Base plinth
    ctx.fillStyle = hexA(t.dark, 0.95);
    roundRect(ctx, -rw * 1.05, rh * 0.78, this.w * 1.05, 18, 5);
    ctx.fill();
    ctx.fillStyle = hexA(t.primary, 0.55 * flicker);
    roundRect(ctx, -rw * 1.05, rh * 0.78, this.w * 1.05, 5, 3);
    ctx.fill();

    // Rune pips: filled = intact quarters of health
    for (let i = 0; i < 4; i++) {
      const on = f > i / 4;
      const px = -rw * 0.72 + (i * this.w * 0.72) / 3;
      ctx.fillStyle = on ? hexA(t.accent, 0.95 * flicker) : 'rgba(20,26,44,0.9)';
      ctx.beginPath();
      ctx.arc(px, rh * 0.78 + 9, 3.6, 0, TAU);
      ctx.fill();
    }

    // Cracks — clipped to the portal face so long fractures never trail off
    // across the island behind it.
    if (this.cracks.length) {
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(0, 0, rw * 0.86, rh * 0.93, 0, 0, TAU);
      ctx.clip();
      ctx.strokeStyle = st === PORTAL_STATE.CRITICAL ? 'rgba(255,90,110,0.92)' : 'rgba(10,14,30,0.75)';
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      for (const c of this.cracks) {
        ctx.beginPath();
        ctx.moveTo(c[0].x, c[0].y);
        for (let i = 1; i < c.length; i++) ctx.lineTo(c[i].x, c[i].y);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Critical alarm ring
    if (st === PORTAL_STATE.CRITICAL) {
      const pulse = 0.5 + 0.5 * Math.sin(this.alarmT * 7.5);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = hexA('#ff4a5f', 0.35 + pulse * 0.5);
      ctx.lineWidth = 4 + pulse * 3;
      ctx.beginPath();
      ctx.ellipse(0, 0, rw * 1.12 + pulse * 8, rh * 1.1 + pulse * 8, 0, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }

    if (this.hitFlash > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = this.hitFlash * 0.75;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(0, 0, rw * 0.9, rh * 0.95, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }

  _drawDestroyed(ctx, t, time) {
    const k = this.collapseT;
    const rw = this.w / 2;
    const rh = this.h / 2;

    // Collapsed frame stumps
    ctx.strokeStyle = 'rgba(60,70,100,0.9)';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU + 0.4;
      const len = rw * (0.5 + (i % 3) * 0.16) * (1 - k * 0.35);
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * rw * 0.25, Math.sin(a) * rh * 0.3);
      ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len * 1.05 + k * 12);
      ctx.stroke();
    }

    // Dying embers
    if (k < 1) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = (1 - k) * 0.7;
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rw * (2.2 - k));
      g.addColorStop(0, hexA(t.portalCore, 0.6));
      g.addColorStop(1, hexA(t.primary, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, rw * (2.2 - k), 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    // Cold, dead plinth
    ctx.fillStyle = 'rgba(30,34,54,0.95)';
    roundRect(ctx, -rw * 1.05, rh * 0.78, this.w * 1.05, 18, 5);
    ctx.fill();

    const smoke = 0.25 + 0.2 * Math.sin(time * 1.7);
    ctx.save();
    ctx.globalAlpha = smoke * (1 - k * 0.5);
    ctx.fillStyle = 'rgba(120,130,160,0.5)';
    ctx.beginPath();
    ctx.ellipse(0, -rh * 0.4 - Math.sin(time) * 6, rw * 0.5, rh * 0.35, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
}
