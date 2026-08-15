/**
 * icons.js — the ability / upgrade glyph set.
 *
 * The glyphs were authored as 24×24 SVG symbols in the design handoff. Rather
 * than re-draw them by hand in canvas calls (which is what the previous icon
 * set did, and why it drifted), the path data is kept verbatim and handed to
 * `Path2D`. Comparing a glyph against the design file is then a diff, not an
 * interpretation.
 *
 * Ops are drawn in order. `f`/`s` of `'c'` means "the caller's colour"; `'ink'`
 * is the fixed dark inset used to cut tiers into a solid silhouette — it stays
 * dark whatever the icon is tinted, because it reads as a shadow, not a hue.
 *
 * Every glyph is rasterised once per (id, size, colour) into an offscreen
 * canvas. Ten ability slots re-running forty Path2D fills every frame is real
 * cost for a picture that never changes.
 */

import { UI } from '../config/uiTheme.js';
import { TAU } from '../core/util.js';

const VIEW = 24;

/** One bullet of the `ammo` glyph: ogive tip over a rimmed case. */
function bullet(x) {
  return [
    { p: `M${x} 9.8c0-2.6.9-4.3 2-5.2 1.1.9 2 2.6 2 5.2z`, f: 'c' },
    { p: `M${x} 9.8v9.7a.9.9 0 0 0 .9.9h2.2a.9.9 0 0 0 .9-.9V9.8z`, f: 'c' },
    { p: `M${x} 12.5h4v1.1h-4z`, f: 'ink', a: 0.45 },
  ];
}

export const ICONS = {
  // ---- ability glyphs, verbatim from the handoff -------------------------
  shield: [
    { p: 'M12 2.2 20.2 5.4v6.2c0 5.1-3.3 8.8-8.2 10.2C7.1 20.4 3.8 16.7 3.8 11.6V5.4z', f: 'c' },
    { p: 'M12 6.1 16.6 8v3.7c0 2.9-1.9 5-4.6 5.8-2.7-.8-4.6-2.9-4.6-5.8V8z', f: 'ink', a: 0.45 },
    { p: 'M12 8.2 15 9.4v2.3c0 1.9-1.2 3.3-3 3.9-1.8-.6-3-2-3-3.9V9.4z', f: 'c' },
  ],

  swap: [
    // pistol
    { p: 'M.9 7.8h8.2c.3 0 .5.2.5.5v1.8c0 .3-.2.5-.5.5H.9c-.3 0-.5-.2-.5-.5V8.3c0-.3.2-.5.5-.5z', f: 'c' },
    { p: 'M1.1 11.1h6.6v1.5H6.2l1.6 5c.1.4-.2.8-.6.8H5.5c-.3 0-.6-.2-.7-.5L3 12.6H1.1c-.3 0-.5-.2-.5-.5v-.5c0-.3.2-.5.5-.5z', f: 'c' },
    { p: 'M4.3 12.7h1v1.5h-1z', f: 'ink', a: 0.55 },
    // swap arrows
    { p: 'M10.9 11.3a2.7 2.7 0 0 1 3.6-1.6', s: 'c', w: 1.8, cap: 'round' },
    { p: 'M14.8 12.9a2.7 2.7 0 0 1-3.6 1.6', s: 'c', w: 1.8, cap: 'round' },
    { p: 'M13.3 7.9 16.4 9.9 13 11.6Z', f: 'c' },
    { p: 'M12.4 16.3 9.3 14.3 12.7 12.6Z', f: 'c' },
    // knife
    { p: 'M19.9 1.4c1.2 1.6 1.9 3.3 1.9 5.1v3.1h-3.9V6.5c0-1.8.7-3.5 2-5.1z', f: 'c' },
    { p: 'M17.4 10.1h5v1.2h-5z', f: 'c' },
    { p: 'M18.7 11.9h2.4c.4 0 .7.3.7.7v.8c0 .4-.3.7-.7.7h-2.4c-.4 0-.7-.3-.7-.7v-.8c0-.4.3-.7.7-.7z', f: 'c' },
    { p: 'M18.7 14.6h2.4c.4 0 .7.3.7.7v.8c0 .4-.3.7-.7.7h-2.4c-.4 0-.7-.3-.7-.7v-.8c0-.4.3-.7.7-.7z', f: 'c' },
    { p: 'M18.7 17.3h2.4c.4 0 .7.3.7.7v.8c0 .4-.3.7-.7.7h-2.4c-.4 0-.7-.3-.7-.7v-.8c0-.4.3-.7.7-.7z', f: 'c' },
    { p: 'M18.3 20h3.2c.4 0 .7.3.7.7v.9c0 .4-.3.7-.7.7h-3.2c-.4 0-.7-.3-.7-.7v-.9c0-.4.3-.7.7-.7z', f: 'c' },
  ],

  grapple: [
    { p: 'M12 15.3V12', s: 'c', w: 2.4, cap: 'round', join: 'round' },
    { p: 'M12 12C12 8.3 9.9 5.6 6.1 4.4', s: 'c', w: 2.4, cap: 'round', join: 'round' },
    { p: 'M12 12c0-3.7 2.1-6.4 5.9-7.6', s: 'c', w: 2.4, cap: 'round', join: 'round' },
    { p: 'M12 12V4.2', s: 'c', w: 2.4, cap: 'round', join: 'round' },
    { p: 'M6.1 4.4 5.2 6.6M17.9 4.4l.9 2.2M12 4.2l-1.1 1.9M12 4.2l1.1 1.9', s: 'c', w: 2.2, cap: 'round', join: 'round' },
    { c: [12, 16.6, 1.6], s: 'c', w: 2 },
    { p: 'M12 18.4c0 2-1.9 3-4.7 3.5', s: 'c', w: 1.7, cap: 'round', a: 0.6, dash: [2.2, 2.8] },
  ],

  tornado: [
    { p: 'M3.6 4.6h16.8M5.6 8.4h13.1M7.7 12.2h8.9M9.4 16h5.2', s: 'c', w: 2.1, cap: 'round' },
    { p: 'M13.3 19.7c-1.8.5-3-.3-2.8-1.6', s: 'c', w: 2.1, cap: 'round' },
  ],

  platform: [
    { p: 'M2.6 12.4h18.8c.5 0 .9.4.9.9v2.3c0 .5-.4.9-.9.9H2.6c-.5 0-.9-.4-.9-.9v-2.3c0-.5.4-.9.9-.9z', f: 'c' },
    { p: 'M5 16.9h2.4v3.4H5zM16.6 16.9H19v3.4h-2.4z', f: 'c', a: 0.5 },
    { p: 'M12 2.6v6.4M9.2 6.6 12 9.4l2.8-2.8', s: 'c', w: 2, cap: 'round', join: 'round' },
  ],

  // ---- upgrade-card glyphs ----------------------------------------------
  boot: [
    { p: 'M6.4 3.4h4.2c.5 0 .9.4.9.9v6.1c0 1.9 1 2.9 2.9 3.7l4.6 1.9c1 .4 1.6 1.3 1.6 2.4v1.3c0 .5-.4.9-.9.9H6.4c-.5 0-.9-.4-.9-.9V4.3c0-.5.4-.9.9-.9z', f: 'c' },
    { p: 'M3.4 6.6H1.6M3.4 11H.9M3.4 15.4H2', s: 'c', w: 1.9, cap: 'round', a: 0.75 },
  ],

  riftshield: [
    { e: [12, 12, 4.6, 7], s: 'c', w: 1.9 },
    { e: [12, 12, 1.8, 3.1], f: 'c', a: 0.8 },
    { p: 'M5.6 4.9C3.4 6.7 2 9.2 2 12s1.4 5.3 3.6 7.1M18.4 4.9C20.6 6.7 22 9.2 22 12s-1.4 5.3-3.6 7.1', s: 'c', w: 1.9, cap: 'round' },
  ],

  // ---- authored to match, for the upgrades the handoff didn't cover ------
  clock: [
    { p: 'M9.6 1.8h4.8v2H9.6z', f: 'c' },
    { c: [12, 12.6, 8.4], s: 'c', w: 2.2 },
    { p: 'M12 7.5v5.1l3.5 2.1', s: 'c', w: 2.2, cap: 'round', join: 'round' },
    { c: [12, 12.6, 1.05], f: 'c' },
  ],

  wrench: [
    { p: 'M6.4 17.8 13.6 10.6', s: 'c', w: 3.2, cap: 'round' },
    { arc: [16.9, 7.3, 3.6, -0.45, 4.45], s: 'c', w: 3.2, cap: 'round' },
    { c: [6.4, 17.8, 1.05], f: 'ink', a: 0.5 },
  ],

  ammo: [...bullet(3), ...bullet(10), ...bullet(17)],
};

/** Ability-bar slot key → glyph. */
export const ABILITY_ICON = {
  shield: 'shield',
  melee: 'swap',
  grapple: 'grapple',
  ult: 'tornado',
  build: 'platform',
};

/** Upgrade `icon` field → glyph. */
export const UPGRADE_ICON = {
  clock: 'clock',
  build: 'platform',
  portal: 'riftshield',
  wrench: 'wrench',
  shield: 'shield',
  grapple: 'grapple',
  ammo: 'ammo',
  boot: 'boot',
};

// --------------------------------------------------------------- rendering
const pathCache = new Map();
function pathFor(d) {
  let p = pathCache.get(d);
  if (!p) { p = new Path2D(d); pathCache.set(d, p); }
  return p;
}

function renderOps(ctx, ops, color) {
  for (const op of ops) {
    ctx.save();
    ctx.globalAlpha = op.a ?? 1;
    const paint = (v) => (v === 'ink' ? UI.glyphInk : color);

    let path;
    if (op.p) {
      path = pathFor(op.p);
    } else {
      path = new Path2D();
      if (op.c) path.arc(op.c[0], op.c[1], op.c[2], 0, TAU);
      else if (op.e) path.ellipse(op.e[0], op.e[1], op.e[2], op.e[3], 0, 0, TAU);
      else if (op.arc) path.arc(op.arc[0], op.arc[1], op.arc[2], op.arc[3], op.arc[4]);
    }

    if (op.f) {
      ctx.fillStyle = paint(op.f);
      ctx.fill(path);
    }
    if (op.s) {
      ctx.strokeStyle = paint(op.s);
      ctx.lineWidth = op.w ?? 2;
      ctx.lineCap = op.cap || 'butt';
      ctx.lineJoin = op.join || 'miter';
      if (op.dash) ctx.setLineDash(op.dash);
      ctx.stroke(path);
    }
    ctx.restore();
  }
}

const spriteCache = new Map();

function sprite(id, size, color) {
  const key = `${id}|${size}|${color}`;
  let cv = spriteCache.get(key);
  if (cv) return cv;

  const ops = ICONS[id];
  if (!ops) return null;

  // A little bleed so round caps and the widest strokes are not clipped at the
  // viewBox edge — several glyphs deliberately reach x=0.4 / x=22.
  const pad = Math.ceil(size * 0.08) + 2;
  const px = Math.ceil(size) + pad * 2;
  cv = document.createElement('canvas');
  cv.width = px;
  cv.height = px;
  const c = cv.getContext('2d');
  c.translate(pad, pad);
  c.scale(size / VIEW, size / VIEW);
  renderOps(c, ops, color);
  cv.pad = pad;
  spriteCache.set(key, cv);
  return cv;
}

/**
 * Draw a glyph centred on (cx, cy).
 * @param size  edge length of the 24-unit viewBox in arena px
 * @param glow  colour for the drop-shadow, or null for a flat icon
 */
export function drawIcon(ctx, id, cx, cy, size, color, glow = null, glowBlur = 7, alpha = 1) {
  const cv = sprite(id, size, color);
  if (!cv) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  if (glow) {
    ctx.shadowColor = glow;
    ctx.shadowBlur = glowBlur;
  }
  ctx.drawImage(cv, Math.round(cx - cv.width / 2), Math.round(cy - cv.height / 2));
  ctx.restore();
}
