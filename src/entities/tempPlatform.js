import { BALANCE } from '../config/balance.js';
import { TEAMS } from '../config/theme.js';
import { hexA, roundRect } from '../engine/draw.js';
import { clamp } from '../core/util.js';

/**
 * A conjured platform, dropped straight under the builder's feet.
 *
 * It lives for about two seconds, so it is an emergency floor and a mid-air
 * pivot rather than a construction tool: catch yourself over the void, cut off
 * a fall, block a shot, or stall for a beat. One-way for players (jump up
 * through it, hold drop to fall out) but solid to projectiles.
 */
export class TempPlatform {
  constructor(x, y, ownerIndex) {
    const B = BALANCE.platform;
    this.owner = ownerIndex;
    this.w = B.w;
    this.h = B.h;
    this.x = x;
    this.y = y;
    this.hp = B.hp;
    this.maxHp = B.hp;
    this.life = B.lifetime;
    this.maxLife = B.lifetime;
    this.alive = true;
    this.spawnT = 0;
    this.hitFlash = 0;
    this.collider = {
      x, y, w: this.w, h: this.h,
      oneWay: true, kind: 'temp', alive: true, temp: this, style: 'temp',
    };
  }

  get expiring() { return this.life < BALANCE.platform.warnTime; }
  get lifeK() { return clamp(this.life / this.maxLife, 0, 1); }

  /** Flashes faster and faster as it dissolves. */
  get blink() {
    if (!this.expiring) return 1;
    const k = 1 - this.life / BALANCE.platform.warnTime;
    return 0.34 + 0.66 * (0.5 + 0.5 * Math.sin(this.life * (14 + k * 46)));
  }

  update(dt) {
    this.spawnT = Math.min(1, this.spawnT + dt * 11);
    this.hitFlash = Math.max(0, this.hitFlash - dt * 6);
    this.life -= dt;
    if (this.life <= 0) this.kill();
  }

  damage(amount) {
    this.hp -= amount;
    this.hitFlash = 1;
    if (this.hp <= 0) { this.kill(); return true; }
    return false;
  }

  kill() {
    this.alive = false;
    this.collider.alive = false;
  }

  draw(ctx) {
    const t = TEAMS[this.owner];
    const grow = this.spawnT;
    const a = this.blink * (0.4 + 0.6 * grow);
    const w = this.w * (0.3 + 0.7 * grow);
    const x = this.x + (this.w - w) / 2;
    const hpFrac = clamp(this.hp / this.maxHp, 0, 1);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createLinearGradient(0, this.y - 12, 0, this.y + this.h + 16);
    g.addColorStop(0, hexA(t.primary, 0));
    g.addColorStop(0.45, hexA(t.primary, 0.5 * a));
    g.addColorStop(1, hexA(t.primary, 0));
    ctx.fillStyle = g;
    ctx.fillRect(x - 10, this.y - 12, w + 20, this.h + 28);
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = a;
    roundRect(ctx, x, this.y, w, this.h, 7);
    const body = ctx.createLinearGradient(0, this.y, 0, this.y + this.h);
    body.addColorStop(0, hexA('#ffffff', 0.9));
    body.addColorStop(0.35, hexA(t.accent, 0.92));
    body.addColorStop(1, hexA(t.secondary, 0.85));
    ctx.fillStyle = this.hitFlash > 0 ? '#ffffff' : body;
    ctx.fill();

    ctx.strokeStyle = hexA(t.primary, 0.95);
    ctx.lineWidth = 2;
    ctx.stroke();

    // A burning fuse along the top reads as "this is about to go" without
    // altering the surface you are standing on.
    const fuseW = w * this.lifeK;
    ctx.save();
    roundRect(ctx, x, this.y, w, this.h, 7);
    ctx.clip();
    ctx.fillStyle = 'rgba(6,10,26,0.5)';
    ctx.fillRect(x + fuseW, this.y, w - fuseW, this.h);
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = hexA('#ffffff', 0.85);
    ctx.fillRect(x, this.y, fuseW, 3);
    ctx.fillStyle = hexA(t.accent, 0.9);
    ctx.fillRect(x + fuseW - 3, this.y, 3, this.h);
    ctx.restore();

    if (hpFrac < 1) {
      ctx.globalAlpha = a;
      ctx.fillStyle = hexA('#ff5f6d', 0.9);
      ctx.fillRect(x, this.y + this.h - 3, w * (1 - hpFrac), 3);
    }
    ctx.restore();
  }
}
