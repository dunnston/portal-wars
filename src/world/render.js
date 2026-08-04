import { PALETTE, TEAMS } from '../config/theme.js';
import { hexA, roundRect } from '../engine/draw.js';
import { TAU, clamp } from '../core/util.js';

const STYLE = {
  home: { top: PALETTE.islandTop, rock: PALETTE.islandRock, deep: PALETTE.islandRockDeep },
  neutral: { top: PALETTE.neutralTop, rock: PALETTE.neutralRock, deep: '#5a452f' },
  stone: { top: PALETTE.stoneTop, rock: PALETTE.stoneRock, deep: '#2c3560' },
  crystal: { top: PALETTE.crystalTop, rock: PALETTE.crystalRock, deep: '#22406b' },
};

export function drawSky(ctx, w, h, time, overtimeK) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, mix(PALETTE.sky0, '#43104a', overtimeK));
  g.addColorStop(0.55, mix('#101a44', '#2a0a3c', overtimeK));
  g.addColorStop(1, mix(PALETTE.sky1, '#1a0525', overtimeK));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // Aurora bands
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 3; i++) {
    const y = 110 + i * 90 + Math.sin(time * 0.25 + i) * 30;
    const grad = ctx.createLinearGradient(0, y - 70, 0, y + 70);
    const c = overtimeK > 0.2 ? '#ff4a7a' : ['#4be0ff', '#7a5cff', '#39ffc4'][i];
    grad.addColorStop(0, hexA(c, 0));
    grad.addColorStop(0.5, hexA(c, 0.05 + 0.03 * Math.sin(time * 0.5 + i)));
    grad.addColorStop(1, hexA(c, 0));
    ctx.fillStyle = grad;
    ctx.fillRect(0, y - 70, w, 140);
  }
  ctx.restore();
}

export function drawBackdrop(ctx, arena, time, overtimeK) {
  const d = arena.decor;

  // Distant islands
  ctx.save();
  for (const f of d.farIslands) {
    const x = ((f.x + time * f.speed) % (arena.w + 400)) - 200;
    ctx.globalAlpha = f.alpha * (1 - overtimeK * 0.4);
    ctx.fillStyle = '#2b3a72';
    ctx.beginPath();
    ctx.ellipse(x, f.y, f.w / 2, f.h / 2, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#3f5aa0';
    ctx.beginPath();
    ctx.ellipse(x, f.y - f.h * 0.22, f.w / 2.2, f.h / 3.2, 0, 0, TAU);
    ctx.fill();
  }
  ctx.restore();

  // Clouds
  ctx.save();
  for (const c of d.clouds) {
    const x = ((c.x + time * c.speed) % (arena.w + 600)) - 300;
    ctx.globalAlpha = c.alpha * (1 - overtimeK * 0.5);
    ctx.fillStyle = overtimeK > 0.3 ? '#ff9ec4' : '#cfe4ff';
    ctx.beginPath();
    ctx.ellipse(x, c.y, c.w / 2, c.h / 2, 0, 0, TAU);
    ctx.ellipse(x + c.w * 0.22, c.y - c.h * 0.24, c.w / 3.2, c.h / 2.4, 0, 0, TAU);
    ctx.ellipse(x - c.w * 0.26, c.y + c.h * 0.1, c.w / 3.6, c.h / 2.8, 0, 0, TAU);
    ctx.fill();
  }
  ctx.restore();

  // Drifting motes
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const m of d.motes) {
    const y = ((m.y - time * m.speed) % arena.h + arena.h) % arena.h;
    const a = 0.18 + 0.18 * Math.sin(time * 2 + m.phase);
    ctx.globalAlpha = a;
    ctx.fillStyle = `hsl(${m.hue},90%,72%)`;
    ctx.beginPath();
    ctx.arc(m.x, y, m.r, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

export function drawBlocks(ctx, arena, time, voidY) {
  for (const b of arena.blocks) {
    if (!b.alive) continue;
    const style = STYLE[b.style] || STYLE.stone;
    const drowning = clamp((b.y - voidY + 90) / 90, 0, 1);
    ctx.save();
    if (drowning > 0) {
      ctx.globalAlpha = 1 - drowning * 0.35;
    }
    if (b.oneWay) drawLedge(ctx, b, style, time);
    else drawIsland(ctx, b, style, time);
    ctx.restore();
  }
}

function drawIsland(ctx, b, style, time) {
  const { x, y, w, h } = b;

  // Rocky underside with a jagged bottom edge.
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x, y + 6);
  ctx.lineTo(x + w, y + 6);
  const teeth = Math.max(3, Math.round(w / 46));
  for (let i = teeth; i >= 0; i--) {
    const t = i / teeth;
    const px = x + w * t;
    const depth = h * (0.55 + 0.45 * Math.sin(t * 9.1 + b.id * 2.3) ** 2);
    ctx.lineTo(px, y + depth);
  }
  ctx.closePath();
  const rg = ctx.createLinearGradient(0, y, 0, y + h);
  rg.addColorStop(0, style.rock);
  rg.addColorStop(1, style.deep);
  ctx.fillStyle = rg;
  ctx.fill();

  // Rock striations
  ctx.clip();
  ctx.strokeStyle = 'rgba(255,255,255,0.05)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    ctx.moveTo(x - 10, y + 20 + i * 22);
    ctx.lineTo(x + w + 10, y + 12 + i * 22);
    ctx.stroke();
  }
  ctx.restore();

  // Grass / crystal cap
  const capH = 15;
  ctx.fillStyle = style.top;
  roundRect(ctx, x, y - 2, w, capH, 6);
  ctx.fill();
  ctx.fillStyle = hexA('#ffffff', 0.22);
  roundRect(ctx, x, y - 2, w, 5, 3);
  ctx.fill();

  // Edge highlight
  ctx.strokeStyle = hexA('#04101f', 0.35);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x, y + capH - 2);
  ctx.lineTo(x + w, y + capH - 2);
  ctx.stroke();

  // Home islands get a team-tinted rune band and glowing crystals.
  if (b.kind === 'home' && b.home !== undefined) {
    const t = TEAMS[b.home];
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = hexA(t.primary, 0.16 + 0.06 * Math.sin(time * 1.6));
    ctx.fillRect(x, y + capH - 2, w, 6);
    ctx.restore();
    for (let i = 0; i < 4; i++) {
      const cxp = x + 30 + (i * (w - 60)) / 3;
      drawCrystal(ctx, cxp, y - 1, 7 + (i % 2) * 4, t.primary, time + i);
    }
  } else if (b.style === 'crystal') {
    drawCrystal(ctx, x + w * 0.5, y - 1, 8, PALETTE.crystalTop, time);
  }
}

function drawLedge(ctx, b, style, time) {
  const { x, y, w, h } = b;
  const thick = h + 12;

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x + 6, y);
  ctx.lineTo(x + w - 6, y);
  ctx.lineTo(x + w - 16, y + thick);
  ctx.lineTo(x + 16, y + thick);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, y, 0, y + thick);
  g.addColorStop(0, style.rock);
  g.addColorStop(1, style.deep);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = style.top;
  roundRect(ctx, x, y - 3, w, h + 3, 5);
  ctx.fill();
  ctx.fillStyle = hexA('#ffffff', 0.25);
  roundRect(ctx, x + 2, y - 3, w - 4, 4, 2);
  ctx.fill();

  if (b.risky) {
    // Low, exposed ledges get a subtle hazard shimmer.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = hexA(PALETTE.voidGlow, 0.10 + 0.06 * Math.sin(time * 2.4 + b.id));
    ctx.fillRect(x, y + h, w, 10);
    ctx.restore();
  }
}

function drawCrystal(ctx, x, y, size, color, time) {
  const pulse = 0.65 + 0.35 * Math.sin(time * 2.1 + x * 0.01);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(x, y - size, 0, x, y - size, size * 3.4);
  g.addColorStop(0, hexA(color, 0.5 * pulse));
  g.addColorStop(1, hexA(color, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y - size, size * 3.4, 0, TAU);
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = hexA(color, 0.95);
  ctx.beginPath();
  ctx.moveTo(x, y - size * 2.3);
  ctx.lineTo(x + size * 0.55, y - size * 0.5);
  ctx.lineTo(x, y + 1);
  ctx.lineTo(x - size * 0.55, y - size * 0.5);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = hexA('#ffffff', 0.55);
  ctx.beginPath();
  ctx.moveTo(x, y - size * 2.3);
  ctx.lineTo(x + size * 0.24, y - size * 0.7);
  ctx.lineTo(x, y - size * 0.2);
  ctx.closePath();
  ctx.fill();
}

function mix(a, b, t) {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const r = Math.round((((pa >> 16) & 255) * (1 - t)) + (((pb >> 16) & 255) * t));
  const g = Math.round((((pa >> 8) & 255) * (1 - t)) + (((pb >> 8) & 255) * t));
  const bl = Math.round(((pa & 255) * (1 - t)) + ((pb & 255) * t));
  return `rgb(${r},${g},${bl})`;
}
