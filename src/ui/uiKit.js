import { hexA, roundRect, text, measure } from '../engine/draw.js';
import { clamp, pointInRect } from '../core/util.js';

/**
 * A tiny canvas-rendered menu system with keyboard *and* mouse support.
 *
 * Canvas rather than DOM so menus survive fullscreen and letterboxing without
 * a second coordinate system to keep in sync.
 */
export class Menu {
  constructor(items, opts = {}) {
    this.items = items.filter(Boolean);
    this.index = this.items.findIndex((i) => !i.disabled);
    if (this.index < 0) this.index = 0;
    this.rowH = opts.rowH || 56;
    this.width = opts.width || 520;
    this.t = 0;
    this.rects = [];
  }

  get current() { return this.items[this.index]; }

  move(delta, audio) {
    const n = this.items.length;
    let i = this.index;
    for (let k = 0; k < n; k++) {
      i = (i + delta + n) % n;
      if (!this.items[i].disabled) break;
    }
    if (i !== this.index) {
      this.index = i;
      audio?.play('uiMove');
    }
  }

  update(dt, input, audio) {
    this.t += dt;
    let activated = null;

    if (input.menuPressed('up')) this.move(-1, audio);
    if (input.menuPressed('down')) this.move(1, audio);

    // Mouse hover / click
    const m = input.mouse;
    if (m.moved) {
      for (let i = 0; i < this.rects.length; i++) {
        const r = this.rects[i];
        if (r && !this.items[i].disabled && pointInRect(m.x, m.y, r)) {
          if (this.index !== i) { this.index = i; audio?.play('uiMove'); }
        }
      }
    }

    const item = this.current;
    if (!item) return null;

    const clickedThis = m.clicked && this.rects[this.index]
      && pointInRect(m.x, m.y, this.rects[this.index]);

    if (item.type === 'slider') {
      if (input.menuPressed('left')) { item.set(clamp(item.get() - (item.step || 0.05), 0, 1)); audio?.play('uiMove'); }
      if (input.menuPressed('right')) { item.set(clamp(item.get() + (item.step || 0.05), 0, 1)); audio?.play('uiMove'); }
      if (clickedThis) {
        const r = this.rects[this.index];
        const barX = r.x + r.w * 0.46;
        const barW = r.w * 0.46;
        item.set(clamp((m.x - barX) / barW, 0, 1));
        audio?.play('uiConfirm');
      }
    } else if (item.type === 'toggle') {
      if (input.menuPressed('confirm') || input.menuPressed('left') || input.menuPressed('right') || clickedThis) {
        item.set(!item.get());
        audio?.play('uiConfirm');
      }
    } else if (item.type === 'choice') {
      const n = item.options.length;
      if (input.menuPressed('left')) { item.set((item.get() - 1 + n) % n); audio?.play('uiMove'); }
      if (input.menuPressed('right') || input.menuPressed('confirm') || clickedThis) {
        item.set((item.get() + 1) % n);
        audio?.play('uiConfirm');
      }
    } else if (input.menuPressed('confirm') || clickedThis) {
      audio?.play('uiConfirm');
      activated = item;
      item.onSelect?.();
    }

    return activated;
  }

  draw(ctx, x, y, opts = {}) {
    const w = opts.width || this.width;
    this.rects = [];
    let hint = null;
    for (let i = 0; i < this.items.length; i++) {
      const item = this.items[i];
      const ry = y + i * this.rowH;
      const rect = { x: x - w / 2, y: ry, w, h: this.rowH - 8 };
      this.rects.push(rect);
      const active = i === this.index && !item.disabled;

      if (active) {
        const pulse = 0.5 + 0.5 * Math.sin(this.t * 5);
        roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 12);
        ctx.fillStyle = hexA(opts.accent || '#48e0ff', 0.14 + pulse * 0.07);
        ctx.fill();
        ctx.strokeStyle = hexA(opts.accent || '#48e0ff', 0.7 + pulse * 0.3);
        ctx.lineWidth = 2;
        ctx.stroke();

        // Selection carets
        text(ctx, '›', rect.x + 16, rect.y + rect.h / 2 + 8, { size: 26, color: opts.accent || '#48e0ff' });
        text(ctx, '‹', rect.x + rect.w - 16, rect.y + rect.h / 2 + 8, { size: 26, color: opts.accent || '#48e0ff', align: 'right' });
      }

      const labelColor = item.disabled ? 'rgba(160,180,215,0.4)'
        : active ? '#ffffff' : 'rgba(215,232,255,0.85)';
      const cy = rect.y + rect.h / 2 + 7;

      if (item.type === 'slider') {
        text(ctx, item.label, rect.x + 36, cy, { size: 20, color: labelColor });
        const barX = rect.x + rect.w * 0.46;
        const barW = rect.w * 0.46;
        const barY = rect.y + rect.h / 2 - 5;
        roundRect(ctx, barX, barY, barW, 10, 5);
        ctx.fillStyle = 'rgba(10,16,34,0.85)';
        ctx.fill();
        roundRect(ctx, barX, barY, barW * item.get(), 10, 5);
        ctx.fillStyle = opts.accent || '#48e0ff';
        ctx.fill();
        text(ctx, `${Math.round(item.get() * 100)}%`, rect.x + rect.w - 44, cy,
          { size: 16, color: labelColor, align: 'right' });
      } else if (item.type === 'toggle') {
        text(ctx, item.label, rect.x + 36, cy, { size: 20, color: labelColor });
        const on = item.get();
        const tx = rect.x + rect.w - 96;
        const ty = rect.y + rect.h / 2 - 13;
        roundRect(ctx, tx, ty, 52, 26, 13);
        ctx.fillStyle = on ? hexA(opts.accent || '#48e0ff', 0.85) : 'rgba(40,50,80,0.9)';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(tx + (on ? 39 : 13), ty + 13, 10, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        text(ctx, on ? 'ON' : 'OFF', rect.x + rect.w - 34, cy,
          { size: 15, color: labelColor, align: 'left' });
      } else if (item.type === 'choice') {
        text(ctx, item.label, rect.x + 36, cy, { size: 20, color: labelColor });
        text(ctx, `‹ ${item.options[item.get()]} ›`, rect.x + rect.w - 36, cy,
          { size: 19, color: active ? (opts.accent || '#48e0ff') : labelColor, align: 'right' });
      } else {
        text(ctx, item.label, x, cy, { size: item.big ? 28 : 22, color: labelColor, align: 'center' });
      }

      if (item.hint && active) hint = item.hint;
    }

    // The hint lives below the whole list so it can never collide with a row.
    if (hint) {
      text(ctx, hint, x, y + this.items.length * this.rowH + 18,
        { size: 14, color: 'rgba(170,195,235,0.78)', align: 'center' });
    }
    return y + this.items.length * this.rowH;
  }

  get height() { return this.items.length * this.rowH; }
}

export function drawPanel(ctx, x, y, w, h, opts = {}) {
  ctx.save();
  roundRect(ctx, x, y, w, h, opts.radius || 18);
  ctx.fillStyle = opts.fill || 'rgba(8,13,32,0.88)';
  ctx.fill();
  ctx.strokeStyle = opts.border || 'rgba(120,175,255,0.28)';
  ctx.lineWidth = opts.borderWidth || 2;
  ctx.stroke();
  ctx.restore();
}

export function drawKeyCap(ctx, x, y, label, opts = {}) {
  const pad = 10;
  const size = opts.size || 15;
  const w = Math.max(opts.minW || 34, measure(ctx, label, { size }) + pad * 2);
  const h = opts.h || 30;
  ctx.save();
  roundRect(ctx, x, y, w, h, 6);
  ctx.fillStyle = opts.fill || 'rgba(24,34,62,0.95)';
  ctx.fill();
  ctx.strokeStyle = opts.border || 'rgba(150,190,255,0.5)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  roundRect(ctx, x + 2, y + 2, w - 4, h * 0.4, 4);
  ctx.fill();
  text(ctx, label, x + w / 2, y + h / 2 + size * 0.36, {
    size, color: opts.color || '#dfeaff', align: 'center', shadow: false,
  });
  ctx.restore();
  return w;
}

export function drawTitleLogo(ctx, cx, cy, t) {
  const bob = Math.sin(t * 1.4) * 4;
  ctx.save();
  ctx.translate(cx, cy + bob);

  // Glow ring behind the wordmark
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 340);
  g.addColorStop(0, 'rgba(80,190,255,0.20)');
  g.addColorStop(0.5, 'rgba(150,90,255,0.10)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 340, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  text(ctx, 'PORTAL', 0, -6, {
    size: 92, color: '#ffffff', align: 'center', baseline: 'middle',
    glow: '#4fd8ff', glowBlur: 34, outline: 10, outlineColor: 'rgba(4,10,28,0.9)',
  });
  text(ctx, 'WARS', 0, 74, {
    size: 92, color: '#ffd36e', align: 'center', baseline: 'middle',
    glow: '#ff7a3d', glowBlur: 34, outline: 10, outlineColor: 'rgba(4,10,28,0.9)',
  });
  text(ctx, 'R I F T   A R E N A', 0, 132, {
    size: 19, color: 'rgba(190,220,255,0.85)', align: 'center', baseline: 'middle',
  });
  ctx.restore();
}
