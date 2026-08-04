import { BALANCE } from '../config/balance.js';
import { TEAMS } from '../config/theme.js';
import { ABILITY_SLOTS, labelFor } from '../config/controls.js';
import { hexA, roundRect, text } from '../engine/draw.js';
import { clamp, TAU } from '../core/util.js';
import { WEAPON } from '../entities/player.js';

const SLOT = 54;
const GAP = 10;
const KEYCAP_H = 18;

/**
 * The ability bar.
 *
 * Each slot reads: icon, the key or button that fires it (re-labelled per the
 * player's assigned device), and — while on cooldown — a greyed icon under a
 * clockwise sweep with the remaining seconds in the middle.
 */
export class AbilityBar {
  constructor() {
    this.flash = {};
  }

  /** @returns {Array} one descriptor per slot, in ABILITY_SLOTS order. */
  static slotsFor(player) {
    const B = BALANCE;
    return ABILITY_SLOTS.map((key) => {
      switch (key) {
        case 'shield':
          return {
            key, name: 'Shield',
            cd: player.shieldCd, max: player.cooldown(B.shield.cooldown),
            active: player.shieldT > 0,
          };
        case 'melee':
          return {
            key, name: player.weapon === WEAPON.BLADE ? 'Blaster' : 'Blade',
            cd: player.swapT, max: B.melee.swapTime,
            active: player.weapon === WEAPON.BLADE,
            glyph: player.weapon === WEAPON.BLADE ? 'gun' : 'blade',
          };
        case 'grapple':
          return {
            key, name: 'Grapple',
            cd: player.grappleCd, max: player.cooldown(B.grapple.cooldown),
            active: !!player.grapple,
          };
        case 'ult':
          return {
            key, name: 'Tornado',
            cd: player.ultCd, max: player.cooldown(B.vortex.cooldown),
            active: false, ultimate: true,
          };
        case 'build':
          return {
            key, name: 'Platform',
            cd: player.platformCd, max: player.cooldown(B.platform.cooldown),
            active: false,
          };
        default:
          return { key, name: key, cd: 0, max: 1 };
      }
    });
  }

  draw(ctx, player, deviceType, x, y, opts = {}) {
    const team = TEAMS[player.index];
    const slots = AbilityBar.slotsFor(player);
    const totalW = slots.length * SLOT + (slots.length - 1) * GAP;
    const startX = x - totalW / 2;
    const time = opts.time || 0;

    // Backing tray — deliberately faint so the arena still reads through it.
    ctx.save();
    roundRect(ctx, startX - 10, y - 8, totalW + 20, SLOT + KEYCAP_H + 14, 12);
    ctx.fillStyle = 'rgba(6,10,26,0.38)';
    ctx.fill();
    ctx.strokeStyle = hexA(team.primary, 0.16);
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();

    for (let i = 0; i < slots.length; i++) {
      this._drawSlot(ctx, slots[i], team, deviceType, startX + i * (SLOT + GAP), y, time);
    }

    if (opts.label) {
      text(ctx, opts.label, x, y + SLOT + KEYCAP_H + 26, {
        size: 13, color: hexA(team.primary, 0.85), align: 'center',
      });
    }
  }

  _drawSlot(ctx, slot, team, deviceType, x, y, time) {
    const frac = slot.max > 0 ? clamp(slot.cd / slot.max, 0, 1) : 0;
    const ready = slot.cd <= 0;
    const cx = x + SLOT / 2;
    const cy = y + SLOT / 2;

    ctx.save();

    // Body
    roundRect(ctx, x, y, SLOT, SLOT, 12);
    if (slot.active) {
      const g = ctx.createLinearGradient(x, y, x, y + SLOT);
      g.addColorStop(0, hexA(team.primary, 0.55));
      g.addColorStop(1, hexA(team.dark, 0.9));
      ctx.fillStyle = g;
    } else {
      ctx.fillStyle = ready ? hexA(team.dark, 0.88) : 'rgba(12,17,34,0.9)';
    }
    ctx.fill();

    // Ultimate slots get a brighter frame when charged — they should read as
    // "you have something big available" from across the screen.
    const charged = slot.ultimate && ready;
    ctx.strokeStyle = slot.active ? '#ffffff'
      : charged ? hexA('#ffd36e', 0.7 + 0.3 * Math.sin(time * 5))
        : ready ? hexA(team.primary, 0.8) : 'rgba(110,130,170,0.32)';
    ctx.lineWidth = slot.active || charged ? 3 : 1.8;
    ctx.stroke();

    if (charged) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.12 + 0.1 * Math.sin(time * 5);
      roundRect(ctx, x, y, SLOT, SLOT, 12);
      ctx.fillStyle = '#ffd36e';
      ctx.fill();
      ctx.restore();
    }

    // Icon — greyed while on cooldown
    ctx.save();
    ctx.globalAlpha = ready ? 1 : 0.3;
    drawAbilityGlyph(ctx, slot.glyph || slot.key, cx, cy - 2, 17,
      ready ? (slot.ultimate ? '#ffd36e' : team.accent) : '#93a6c9');
    ctx.restore();

    // Clockwise cooldown sweep
    if (frac > 0) {
      ctx.save();
      roundRect(ctx, x, y, SLOT, SLOT, 12);
      ctx.clip();
      ctx.fillStyle = 'rgba(4,8,20,0.66)';
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, SLOT, -Math.PI / 2, -Math.PI / 2 + TAU * frac);
      ctx.closePath();
      ctx.fill();

      // Leading edge of the sweep
      ctx.strokeStyle = hexA(team.accent, 0.5);
      ctx.lineWidth = 2;
      const a = -Math.PI / 2 + TAU * frac;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a) * SLOT, cy + Math.sin(a) * SLOT);
      ctx.stroke();
      ctx.restore();

      const secs = slot.cd >= 10 ? Math.ceil(slot.cd) : slot.cd.toFixed(1);
      text(ctx, String(secs), cx, cy + 7, {
        size: 20, color: '#e8f1ff', align: 'center', outline: 4,
      });
    }

    // Keycap
    const label = labelFor(deviceType, slot.key);
    const kw = Math.max(34, label.length * 8 + 14);
    roundRect(ctx, cx - kw / 2, y + SLOT + 4, kw, KEYCAP_H, 5);
    ctx.fillStyle = ready ? hexA(team.primary, 0.9) : 'rgba(60,74,104,0.85)';
    ctx.fill();
    text(ctx, label, cx, y + SLOT + 4 + KEYCAP_H - 6, {
      size: 12, color: ready ? '#06101f' : '#c3d2ea', align: 'center', shadow: false,
    });

    ctx.restore();
  }

  static width() {
    return ABILITY_SLOTS.length * SLOT + (ABILITY_SLOTS.length - 1) * GAP;
  }

  static height() { return SLOT + KEYCAP_H + 14; }
}

export function drawAbilityGlyph(ctx, kind, cx, cy, r, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();

  switch (kind) {
    case 'shield':
      ctx.moveTo(cx, cy - r);
      ctx.lineTo(cx + r * 0.85, cy - r * 0.42);
      ctx.lineTo(cx + r * 0.62, cy + r * 0.68);
      ctx.lineTo(cx, cy + r);
      ctx.lineTo(cx - r * 0.62, cy + r * 0.68);
      ctx.lineTo(cx - r * 0.85, cy - r * 0.42);
      ctx.closePath();
      ctx.stroke();
      ctx.globalAlpha = 0.3;
      ctx.fill();
      break;

    case 'blade':
      ctx.moveTo(cx - r * 0.75, cy + r * 0.8);
      ctx.lineTo(cx - r * 0.35, cy + r * 0.4);
      ctx.moveTo(cx - r * 0.5, cy + r * 0.5);
      ctx.lineTo(cx + r * 0.55, cy - r * 0.55);
      ctx.lineTo(cx + r * 0.85, cy - r * 0.9);
      ctx.lineTo(cx + r * 0.6, cy - r * 0.2);
      ctx.closePath();
      ctx.stroke();
      ctx.globalAlpha = 0.3;
      ctx.fill();
      break;

    case 'gun':
      ctx.moveTo(cx - r * 0.85, cy - r * 0.3);
      ctx.lineTo(cx + r * 0.85, cy - r * 0.3);
      ctx.lineTo(cx + r * 0.85, cy + r * 0.15);
      ctx.lineTo(cx - r * 0.2, cy + r * 0.15);
      ctx.lineTo(cx - r * 0.45, cy + r * 0.8);
      ctx.lineTo(cx - r * 0.85, cy + r * 0.8);
      ctx.closePath();
      ctx.stroke();
      ctx.globalAlpha = 0.3;
      ctx.fill();
      break;

    case 'grapple':
      ctx.moveTo(cx - r * 0.9, cy + r * 0.85);
      ctx.lineTo(cx + r * 0.05, cy - r * 0.15);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx + r * 0.35, cy - r * 0.42, r * 0.5, 0.45, 5.3);
      ctx.stroke();
      break;

    case 'ult': {
      // Funnel + bolt
      for (let i = 0; i < 4; i++) {
        const w = r * (0.95 - i * 0.2);
        const yy = cy - r * 0.85 + (i * r * 1.4) / 3.2;
        ctx.moveTo(cx - w, yy);
        ctx.lineTo(cx + w, yy);
      }
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx + r * 0.15, cy - r * 0.5);
      ctx.lineTo(cx - r * 0.2, cy + r * 0.15);
      ctx.lineTo(cx + r * 0.1, cy + r * 0.15);
      ctx.lineTo(cx - r * 0.15, cy + r * 0.95);
      ctx.lineWidth = 2;
      ctx.stroke();
      break;
    }

    case 'build':
      ctx.moveTo(cx - r * 0.9, cy + r * 0.55);
      ctx.lineTo(cx + r * 0.9, cy + r * 0.55);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx, cy - r * 0.9);
      ctx.lineTo(cx, cy + r * 0.05);
      ctx.moveTo(cx - r * 0.35, cy - r * 0.3);
      ctx.lineTo(cx, cy + r * 0.1);
      ctx.lineTo(cx + r * 0.35, cy - r * 0.3);
      ctx.stroke();
      break;

    default:
      ctx.arc(cx, cy, r * 0.7, 0, TAU);
      ctx.stroke();
      break;
  }
  ctx.restore();
}
