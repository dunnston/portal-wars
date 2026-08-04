import { BALANCE } from '../config/balance.js';
import { TEAMS } from '../config/theme.js';
import { hexA } from '../engine/draw.js';
import { TAU, rand } from '../core/util.js';

/**
 * A drifting wind column. Pushes players and items, shreds projectiles, and
 * interrupts repairs. Deals almost no damage — its job is space control.
 */
export class Tornado {
  constructor(x, y, dir, ownerIndex) {
    const B = BALANCE.tornado;
    this.x = x;
    this.y = y;
    this.dir = dir;
    this.owner = ownerIndex;
    this.life = B.duration;
    this.maxLife = B.duration;
    this.r = B.radius;
    this.alive = true;
    this.spin = 0;
    this.wisps = [];
    for (let i = 0; i < 26; i++) {
      this.wisps.push({
        a: rand(0, TAU),
        yOff: rand(-1, 1),
        speed: rand(3.2, 7.5),
        rad: rand(0.35, 1.05),
        size: rand(1.5, 4.2),
      });
    }
  }

  /** Radius tapers toward the top of the funnel. */
  radiusAt(y) {
    const k = (y - (this.y - this.height / 2)) / this.height;
    return this.r * (0.34 + 0.66 * Math.min(1, Math.max(0, k)));
  }

  get height() { return this.r * 3.1; }

  contains(px, py) {
    const half = this.height / 2;
    if (py < this.y - half || py > this.y + half) return false;
    return Math.abs(px - this.x) < this.radiusAt(py);
  }

  update(dt) {
    this.life -= dt;
    this.spin += dt * 9;
    this.x += this.dir * BALANCE.tornado.driftSpeed * dt;
    if (this.life <= 0) this.alive = false;
  }

  get fade() {
    const k = this.life / this.maxLife;
    return Math.min(1, k * 4, (1 - k) * 6 + 0.25);
  }

  draw(ctx) {
    const t = TEAMS[this.owner];
    const half = this.height / 2;
    const a = this.fade;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // Funnel body
    const g = ctx.createLinearGradient(this.x, this.y - half, this.x, this.y + half);
    g.addColorStop(0, hexA('#ffffff', 0.05 * a));
    g.addColorStop(0.45, hexA(t.accent, 0.22 * a));
    g.addColorStop(1, hexA(t.primary, 0.34 * a));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(this.x - this.radiusAt(this.y - half), this.y - half);
    for (let i = 0; i <= 12; i++) {
      const yy = this.y - half + (this.height * i) / 12;
      ctx.lineTo(this.x + this.radiusAt(yy), yy);
    }
    for (let i = 12; i >= 0; i--) {
      const yy = this.y - half + (this.height * i) / 12;
      ctx.lineTo(this.x - this.radiusAt(yy), yy);
    }
    ctx.closePath();
    ctx.fill();

    // Spiral bands
    ctx.lineWidth = 2.2;
    for (let band = 0; band < 5; band++) {
      ctx.strokeStyle = hexA(band % 2 ? '#ffffff' : t.accent, (0.30 - band * 0.04) * a);
      ctx.beginPath();
      for (let i = 0; i <= 26; i++) {
        const k = i / 26;
        const yy = this.y - half + this.height * k;
        const rr = this.radiusAt(yy);
        const ang = this.spin * (1 + band * 0.12) + k * 7 + band * 1.25;
        ctx.lineTo(this.x + Math.cos(ang) * rr, yy + Math.sin(ang) * rr * 0.16);
      }
      ctx.stroke();
    }

    // Orbiting wisps
    for (const w of this.wisps) {
      const yy = this.y + w.yOff * half * 0.95;
      const rr = this.radiusAt(yy) * w.rad;
      const ang = this.spin * w.speed + w.a;
      const px = this.x + Math.cos(ang) * rr;
      const py = yy + Math.sin(ang) * rr * 0.2;
      ctx.fillStyle = hexA(w.rad > 0.8 ? '#ffffff' : t.accent, 0.55 * a);
      ctx.beginPath();
      ctx.arc(px, py, w.size, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }
}

/** The tell that precedes a tornado — visible windup so it can be dodged. */
export function drawTornadoWindup(ctx, x, y, dir, ownerIndex, progress) {
  const t = TEAMS[ownerIndex];
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const r = 14 + progress * 34;
  for (let i = 0; i < 3; i++) {
    const k = (progress * 2 + i / 3) % 1;
    ctx.strokeStyle = hexA(t.accent, (1 - k) * 0.7);
    ctx.lineWidth = 3 - k * 2;
    ctx.beginPath();
    ctx.arc(x, y, r * (0.3 + k), -0.6 + dir * 0.4, 2.4 + dir * 0.4);
    ctx.stroke();
  }
  ctx.fillStyle = hexA('#ffffff', progress * 0.5);
  ctx.beginPath();
  ctx.arc(x, y, 5 + progress * 7, 0, TAU);
  ctx.fill();
  ctx.restore();
}
