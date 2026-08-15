import { TAU } from '../core/util.js';
import { FONT_UI } from '../config/uiTheme.js';

export function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

export function fillRound(ctx, x, y, w, h, r, fill) {
  roundRect(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
}

export function strokeRound(ctx, x, y, w, h, r, stroke, lw = 2) {
  roundRect(ctx, x, y, w, h, r);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lw;
  ctx.stroke();
}

export function glowCircle(ctx, x, y, r, color, alpha = 1) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, hexA(color, 0.9 * alpha));
  g.addColorStop(0.45, hexA(color, 0.32 * alpha));
  g.addColorStop(1, hexA(color, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
}

export function vGradient(ctx, x, y, w, h, top, bottom) {
  const g = ctx.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, top);
  g.addColorStop(1, bottom);
  return g;
}

/** '#rrggbb' + alpha -> 'rgba(...)'. Passes through rgba()/hsla() strings. */
export function hexA(hex, a) {
  if (typeof hex !== 'string') return `rgba(255,255,255,${a})`;
  if (hex.startsWith('rgba') || hex.startsWith('hsla')) return hex;
  if (hex.startsWith('rgb(')) return hex.replace('rgb(', 'rgba(').replace(')', `,${a})`);
  if (hex.startsWith('hsl(')) return hex.replace('hsl(', 'hsla(').replace(')', `,${a})`);
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

export function mixHex(a, b, t) {
  const pa = parseInt(a.replace('#', ''), 16);
  const pb = parseInt(b.replace('#', ''), 16);
  const r = Math.round(((pa >> 16) & 255) * (1 - t) + ((pb >> 16) & 255) * t);
  const g = Math.round(((pa >> 8) & 255) * (1 - t) + ((pb >> 8) & 255) * t);
  const bl = Math.round((pa & 255) * (1 - t) + (pb & 255) * t);
  return `rgb(${r},${g},${bl})`;
}

export function text(ctx, str, x, y, opts = {}) {
  ctx.save();
  ctx.font = `${opts.weight || 700} ${opts.size || 20}px ${opts.font || FONT_UI}`;
  ctx.textAlign = opts.align || 'left';
  ctx.textBaseline = opts.baseline || 'alphabetic';
  if (opts.tracking) {
    // Canvas letterSpacing needs a CSS length; the design specs it in em.
    ctx.letterSpacing = `${(opts.tracking * (opts.size || 20)).toFixed(2)}px`;
  }
  if (opts.shadow !== false) {
    ctx.lineJoin = 'round';
    ctx.lineWidth = opts.outline || 4;
    ctx.strokeStyle = opts.outlineColor || 'rgba(3,6,16,0.8)';
    ctx.strokeText(str, x, y);
  }
  if (opts.glow) {
    ctx.shadowColor = opts.glow;
    ctx.shadowBlur = opts.glowBlur || 14;
  }
  ctx.fillStyle = opts.color || '#fff';
  ctx.globalAlpha = opts.alpha ?? 1;
  ctx.fillText(str, x, y);
  ctx.restore();
}

export function measure(ctx, str, opts = {}) {
  ctx.save();
  ctx.font = `${opts.weight || 700} ${opts.size || 20}px ${opts.font || FONT_UI}`;
  if (opts.tracking) ctx.letterSpacing = `${(opts.tracking * (opts.size || 20)).toFixed(2)}px`;
  const w = ctx.measureText(str).width;
  ctx.restore();
  return w;
}

/** Fill a rounded rect with a vertical two-stop gradient. */
export function fillRoundGrad(ctx, x, y, w, h, r, top, bottom) {
  roundRect(ctx, x, y, w, h, r);
  ctx.fillStyle = vGradient(ctx, x, y, w, h, top, bottom);
  ctx.fill();
}

/**
 * Run `fn` with a drop shadow applied, then clear it.
 * Canvas shadows apply per-draw-call, so a panel wanting one shadow rather than
 * one per element has to be painted inside a single call.
 */
export function withShadow(ctx, shadow, fn) {
  ctx.save();
  if (shadow) {
    ctx.shadowColor = shadow.color;
    ctx.shadowBlur = shadow.blur;
    ctx.shadowOffsetY = shadow.y || 0;
  }
  fn();
  ctx.restore();
}

/** The `inset 0 1px 0 rgba(255,255,255,a)` top highlight, as a hairline. */
export function insetHighlight(ctx, x, y, w, h, r, alpha) {
  ctx.save();
  roundRect(ctx, x, y, w, h, r);
  ctx.clip();
  ctx.fillStyle = `rgba(255,255,255,${alpha})`;
  ctx.fillRect(x, y, w, 1);
  ctx.restore();
}

/** Horizontal meter with a lagging "damage ghost" segment. */
export function meter(ctx, x, y, w, h, value, ghost, color, opts = {}) {
  const r = opts.radius ?? h / 2;
  fillRound(ctx, x, y, w, h, r, opts.bg || 'rgba(8,12,28,0.78)');
  if (ghost > value) {
    ctx.save();
    roundRect(ctx, x, y, w, h, r);
    ctx.clip();
    ctx.fillStyle = opts.ghostColor || 'rgba(255,120,120,0.55)';
    ctx.fillRect(x, y, w * ghost, h);
    ctx.restore();
  }
  if (value > 0) {
    ctx.save();
    roundRect(ctx, x, y, w, h, r);
    ctx.clip();
    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, hexA(color, 1));
    g.addColorStop(0.55, color);
    g.addColorStop(1, hexA(color, 0.62));
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w * value, h);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(x, y, w * value, h * 0.36);
    ctx.restore();
  }
  strokeRound(ctx, x, y, w, h, r, opts.border || 'rgba(190,215,255,0.28)', opts.borderWidth || 1.5);
}

/** Radial cooldown wedge used by the ability icons. */
export function cooldownWedge(ctx, cx, cy, r, frac) {
  if (frac <= 0) return;
  ctx.save();
  ctx.fillStyle = 'rgba(4,8,20,0.72)';
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + TAU * frac);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function star(ctx, cx, cy, spikes, outer, inner) {
  ctx.beginPath();
  let rot = -Math.PI / 2;
  const step = Math.PI / spikes;
  ctx.moveTo(cx, cy - outer);
  for (let i = 0; i < spikes; i++) {
    ctx.lineTo(cx + Math.cos(rot) * outer, cy + Math.sin(rot) * outer);
    rot += step;
    ctx.lineTo(cx + Math.cos(rot) * inner, cy + Math.sin(rot) * inner);
    rot += step;
  }
  ctx.closePath();
}
