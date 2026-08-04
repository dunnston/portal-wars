import { BALANCE } from '../config/balance.js';
import { rand, TAU } from '../core/util.js';

/**
 * Fixed-capacity particle pool. Particles are plain objects reused in place so
 * a long match never churns the GC.
 */
export class ParticleSystem {
  constructor(settings) {
    this.settings = settings;
    this.max = BALANCE.feel.maxParticles;
    this.pool = new Array(this.max);
    for (let i = 0; i < this.max; i++) this.pool[i] = this._blank();
    this.count = 0;
    this.texts = [];
  }

  _blank() {
    return {
      x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 3, grav: 0,
      color: '#fff', shape: 'dot', drag: 0, spin: 0, angle: 0, additive: true, fade: 1,
    };
  }

  clear() { this.count = 0; this.texts.length = 0; }

  spawn(opts) {
    if (!this.settings.get('particles')) return;
    if (this.count >= this.max) return;
    const p = this.pool[this.count++];
    p.x = opts.x; p.y = opts.y;
    p.vx = opts.vx || 0; p.vy = opts.vy || 0;
    p.maxLife = p.life = opts.life || 0.5;
    p.size = opts.size || 3;
    p.grav = opts.grav || 0;
    p.color = opts.color || '#fff';
    p.shape = opts.shape || 'dot';
    p.drag = opts.drag || 0;
    p.spin = opts.spin || 0;
    p.angle = opts.angle || 0;
    p.additive = opts.additive !== false;
    p.fade = opts.fade || 1;
    return p;
  }

  burst(x, y, n, opts = {}) {
    const speed = opts.speed || 180;
    for (let i = 0; i < n; i++) {
      const a = opts.angle !== undefined ? opts.angle + rand(-1, 1) * (opts.spreadAngle || 0.6) : rand(0, TAU);
      const sp = speed * rand(0.35, 1);
      this.spawn({
        ...opts,
        x: x + rand(-3, 3), y: y + rand(-3, 3),
        vx: Math.cos(a) * sp + (opts.vx || 0),
        vy: Math.sin(a) * sp + (opts.vy || 0),
        life: (opts.life || 0.5) * rand(0.6, 1.2),
        size: (opts.size || 3) * rand(0.7, 1.3),
      });
    }
  }

  text(x, y, str, color = '#fff', opts = {}) {
    if (!this.settings.get('showDamageNumbers') && opts.kind === 'damage') return;
    if (this.texts.length > 60) this.texts.shift();
    this.texts.push({
      x, y, str, color,
      vx: opts.vx ?? rand(-24, 24),
      vy: opts.vy ?? -78,
      life: opts.life || 0.85,
      maxLife: opts.life || 0.85,
      size: opts.size || 20,
      weight: opts.weight || 700,
    });
  }

  update(dt) {
    for (let i = 0; i < this.count; i++) {
      const p = this.pool[i];
      p.life -= dt;
      if (p.life <= 0) {
        // Swap-remove keeps the live range contiguous.
        this.pool[i] = this.pool[this.count - 1];
        this.pool[this.count - 1] = p;
        this.count--;
        i--;
        continue;
      }
      p.vy += p.grav * dt;
      if (p.drag) {
        const d = Math.exp(-p.drag * dt);
        p.vx *= d; p.vy *= d;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.angle += p.spin * dt;
    }

    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i];
      t.life -= dt;
      if (t.life <= 0) { this.texts.splice(i, 1); continue; }
      t.vy += 130 * dt;
      t.x += t.vx * dt;
      t.y += t.vy * dt;
    }
  }

  draw(ctx) {
    ctx.save();
    let additive = false;
    ctx.globalCompositeOperation = 'source-over';
    for (let i = 0; i < this.count; i++) {
      const p = this.pool[i];
      const k = p.life / p.maxLife;
      const alpha = Math.min(1, k * p.fade * 1.6);
      if (p.additive !== additive) {
        additive = p.additive;
        ctx.globalCompositeOperation = additive ? 'lighter' : 'source-over';
      }
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      const s = p.size * (p.shape === 'spark' ? 1 : (0.4 + k * 0.6));
      if (p.shape === 'square') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.fillRect(-s / 2, -s / 2, s, s);
        ctx.restore();
      } else if (p.shape === 'spark') {
        const len = Math.min(26, Math.hypot(p.vx, p.vy) * 0.03);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1, s * 0.5);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.012 * len, p.y - p.vy * 0.012 * len);
        ctx.stroke();
      } else if (p.shape === 'ring') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1, s * 0.35);
        ctx.beginPath();
        ctx.arc(p.x, p.y, s * 2.4 * (1.4 - k), 0, TAU);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, s, 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  drawTexts(ctx) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const t of this.texts) {
      const k = t.life / t.maxLife;
      ctx.globalAlpha = Math.min(1, k * 2);
      ctx.font = `${t.weight} ${t.size}px "Trebuchet MS", sans-serif`;
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(4,7,18,0.85)';
      ctx.strokeText(t.str, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.str, t.x, t.y);
    }
    ctx.restore();
  }
}
