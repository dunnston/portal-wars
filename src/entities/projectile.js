import { BALANCE } from '../config/balance.js';
import { TEAMS } from '../config/theme.js';
import { hexA } from '../engine/draw.js';
import { TAU } from '../core/util.js';

export class Projectile {
  constructor() { this.alive = false; }

  spawn(x, y, vx, vy, ownerIndex, damageMult = 1) {
    this.x = x; this.y = y;
    this.px = x; this.py = y;
    this.vx = vx; this.vy = vy;
    this.owner = ownerIndex;
    this.r = BALANCE.blaster.projectileRadius;
    this.life = BALANCE.blaster.projectileLife;
    this.damageMult = damageMult;
    this.alive = true;
    this.deflected = false;
    this.age = 0;
    return this;
  }

  get color() { return TEAMS[this.owner].projectile; }

  draw(ctx) {
    const t = TEAMS[this.owner];
    const speed = Math.hypot(this.vx, this.vy) || 1;
    const ux = this.vx / speed;
    const uy = this.vy / speed;
    const len = 22;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // Trail
    const g = ctx.createLinearGradient(this.x - ux * len, this.y - uy * len, this.x, this.y);
    g.addColorStop(0, hexA(t.primary, 0));
    g.addColorStop(1, hexA(t.projectile, 0.85));
    ctx.strokeStyle = g;
    ctx.lineWidth = this.r * 1.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(this.x - ux * len, this.y - uy * len);
    ctx.lineTo(this.x, this.y);
    ctx.stroke();

    // Glow + core
    const rg = ctx.createRadialGradient(this.x, this.y, 0, this.x, this.y, this.r * 3.4);
    rg.addColorStop(0, hexA(t.projectile, 0.95));
    rg.addColorStop(0.4, hexA(t.primary, 0.5));
    rg.addColorStop(1, hexA(t.primary, 0));
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.r * 3.4, 0, TAU);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.r * 0.62, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
}

/** Simple free-list pool — projectile churn is the highest-frequency alloc. */
export class ProjectilePool {
  constructor(size = 160) {
    this.items = [];
    for (let i = 0; i < size; i++) this.items.push(new Projectile());
  }

  spawn(...args) {
    for (const p of this.items) {
      if (!p.alive) return p.spawn(...args);
    }
    // Pool exhausted (shouldn't happen with sane fire rates) — recycle oldest.
    const p = this.items[0];
    return p.spawn(...args);
  }

  get active() { return this.items.filter((p) => p.alive); }

  forEachActive(fn) {
    for (let i = 0; i < this.items.length; i++) {
      if (this.items[i].alive) fn(this.items[i], i);
    }
  }

  clear() { for (const p of this.items) p.alive = false; }
}
