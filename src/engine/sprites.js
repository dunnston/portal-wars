/**
 * sprites.js — the raster art layer.
 *
 * The game draws almost everything procedurally; the fighters and their
 * weapons are the exception, because they are authored art. Everything here is
 * about getting those four images on screen without giving up what procedural
 * drawing was buying us — the hit flash, the squash, the team glow.
 *
 * Silhouettes (a solid-colour cut-out of a sprite) are how the flash survives:
 * canvas has no tint operation, so the recolour is baked once per colour into
 * an offscreen canvas and composited over the original.
 */

const MANIFEST = {
  voltHead: 'volt-head.png',
  emberHead: 'ember-head.png',
  blaster: 'blaster.png',
  blade: 'blade.png',
  tornadoBlue: 'tornado-blue.png',
  tornadoRed: 'tornado-red.png',
};

/**
 * Sheets are a uniform grid of frames. Only the grid is declared — the cell
 * size is divided out of the image, so the two tornado sheets are free to
 * differ by a pixel or two in height without anything here caring.
 *
 * Tornado frame order is 0-4 spin, 5 lightning strike; see `_tornado-build`
 * notes in tasks/todo.md for how the sheets are baked.
 */
const SHEETS = {
  tornadoBlue: { cols: 3, rows: 2 },
  tornadoRed: { cols: 3, rows: 2 },
};

const images = {};
let ready = false;

export function spritesReady() { return ready; }

/** Resolve once every image has decoded, or immediately if any fails. */
export async function loadSprites(base = './assets/sprites/') {
  const entries = Object.entries(MANIFEST);
  await Promise.all(entries.map(([key, file]) => new Promise((resolve) => {
    const img = new Image();
    img.onload = () => { images[key] = img; resolve(); };
    img.onerror = () => {
      // A missing sprite must not take the whole game down — the draw path
      // falls back to its procedural shapes.
      console.warn(`sprite failed to load: ${file}`);
      resolve();
    };
    img.src = base + file;
  })));
  ready = true;
}

export function sprite(name) { return images[name] || null; }

// ------------------------------------------------------------- silhouettes
const silhouettes = new Map();

function silhouette(name, color) {
  const key = `${name}|${color}`;
  let cv = silhouettes.get(key);
  if (cv) return cv;
  const img = images[name];
  if (!img) return null;

  cv = document.createElement('canvas');
  cv.width = img.width;
  cv.height = img.height;
  const c = cv.getContext('2d');
  c.drawImage(img, 0, 0);
  c.globalCompositeOperation = 'source-atop';
  c.fillStyle = color;
  c.fillRect(0, 0, cv.width, cv.height);
  silhouettes.set(key, cv);
  return cv;
}

/**
 * Draw a sprite centred on (cx, cy) at `h` tall, width from its aspect ratio.
 *
 * @param o.flipX    mirror horizontally (facing left)
 * @param o.rotate   radians, applied about (cx, cy) after any pivot offset
 * @param o.pivot    0..1 along the sprite's width to rotate about (0.5 = centre)
 * @param o.pivotY   0..1 down the sprite's height to rotate about (0.5 = centre)
 * @param o.flash    0..1 white-out, for the damage flash
 * @param o.glow     colour of a drop shadow behind the sprite
 */
export function drawSprite(ctx, name, cx, cy, h, o = {}) {
  const img = images[name];
  if (!img) return false;

  const w = (img.width / img.height) * h;
  const px = -w * (o.pivot ?? 0.5);
  const py = -h * (o.pivotY ?? 0.5);

  ctx.save();
  ctx.translate(cx, cy);
  if (o.rotate) ctx.rotate(o.rotate);
  if (o.flipX) ctx.scale(-1, 1);
  if (o.flipY) ctx.scale(1, -1);
  if (o.alpha != null) ctx.globalAlpha = o.alpha;

  if (o.glow) {
    ctx.shadowColor = o.glow;
    ctx.shadowBlur = o.glowBlur || 12;
  }
  ctx.drawImage(img, px, py, w, h);
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;

  if (o.flash > 0.02) {
    const sil = silhouette(name, '#ffffff');
    if (sil) {
      ctx.globalAlpha = (o.alpha ?? 1) * Math.min(1, o.flash);
      ctx.drawImage(sil, px, py, w, h);
    }
  }
  ctx.restore();
  return true;
}

/** Sprite width at a given height — for laying things out around it. */
export function spriteWidth(name, h) {
  const img = images[name];
  return img ? (img.width / img.height) * h : 0;
}

// ------------------------------------------------------------- sheet frames
/** @returns {number} frames on a sheet, or 0 if it never loaded. */
export function frameCount(name) {
  const g = SHEETS[name];
  return g && images[name] ? g.cols * g.rows : 0;
}

/**
 * Draw one cell of a grid sheet, centred on (cx, cy) at `w` wide — width
 * rather than height, because sheet art is usually sized to the area it has to
 * cover, and the cell aspect gives the rest.
 *
 * @param o.alpha      0..1
 * @param o.composite  canvas composite op, e.g. 'lighter' for a glow pass
 * @param o.rotate     radians about (cx, cy)
 * @param o.anchorY    0..1 down the cell that lands on cy (0.5 = centre)
 */
export function drawFrame(ctx, name, frame, cx, cy, w, o = {}) {
  const img = images[name];
  const grid = SHEETS[name];
  if (!img || !grid) return false;

  const n = grid.cols * grid.rows;
  const f = ((Math.floor(frame) % n) + n) % n;
  const cw = img.width / grid.cols;
  const ch = img.height / grid.rows;
  const h = w * (ch / cw);

  ctx.save();
  if (o.alpha != null) ctx.globalAlpha = o.alpha;
  if (o.composite) ctx.globalCompositeOperation = o.composite;
  ctx.translate(cx, cy);
  if (o.rotate) ctx.rotate(o.rotate);
  ctx.drawImage(
    img,
    (f % grid.cols) * cw, ((f / grid.cols) | 0) * ch, cw, ch,
    -w / 2, -h * (o.anchorY ?? 0.5), w, h,
  );
  ctx.restore();
  return true;
}
