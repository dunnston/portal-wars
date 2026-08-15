import { BALANCE } from '../config/balance.js';
import { ABILITY_SLOTS, labelFor } from '../config/controls.js';
import {
  S, R, UI, UI_TEAMS, SHADOW, FONT_DISPLAY, FONT_UI,
} from '../config/uiTheme.js';
import {
  hexA, roundRect, text, measure, fillRoundGrad, withShadow, insetHighlight,
} from '../engine/draw.js';
import { clamp, TAU } from '../core/util.js';
import { drawIcon, ABILITY_ICON } from './icons.js';
import { WEAPON } from '../entities/player.js';

const TILE = S(64);
const GAP = S(10);
const PAD = S(14);
const COL_GAP = S(8);
const CAP_H = S(19);
const CAP_PAD = S(9);
const CAP_SIZE = S(11);
const ICON = S(33);

// Radial sweep geometry, carried across from the design's 56-unit viewBox.
const RING_R = TILE * (24 / 56);
const RING_W = TILE * (3 / 56);

/**
 * The ability bar.
 *
 * Each slot reads: icon, the key or button that fires it (re-labelled per the
 * player's assigned device), and — while on cooldown — a desaturated icon under
 * a ring that empties as the cooldown runs, with the seconds left in the middle.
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

  /** @param x centre of the tray. */
  draw(ctx, player, deviceType, x, y, opts = {}) {
    const ui = UI_TEAMS[player.index];
    const slots = AbilityBar.slotsFor(player);
    const innerW = slots.length * TILE + (slots.length - 1) * GAP;
    const trayW = innerW + PAD * 2;
    const trayH = AbilityBar.height();
    const trayX = Math.round(x - trayW / 2);
    const time = opts.time || 0;

    withShadow(ctx, SHADOW.tray, () => {
      fillRoundGrad(ctx, trayX, y, trayW, trayH, R.tray, ui.trayTop, ui.trayBottom);
    });
    roundRect(ctx, trayX, y, trayW, trayH, R.tray);
    ctx.strokeStyle = hexA(ui.accent, 0.3);
    ctx.lineWidth = 1;
    ctx.stroke();

    const sx = trayX + PAD;
    for (let i = 0; i < slots.length; i++) {
      this._drawSlot(ctx, slots[i], ui, deviceType, sx + i * (TILE + GAP), y + PAD, time);
    }

    if (opts.label) {
      text(ctx, opts.label, x, y + trayH + S(22), {
        size: S(13), color: hexA(ui.accent, 0.85), align: 'center', weight: 800,
      });
    }
  }

  _drawSlot(ctx, slot, ui, deviceType, x, y, time) {
    const remaining = slot.max > 0 ? clamp(slot.cd / slot.max, 0, 1) : 0;
    const ready = slot.cd <= 0;
    const cx = x + TILE / 2;
    const cy = y + TILE / 2;
    const charged = slot.ultimate && ready;

    ctx.save();

    // ---- tile
    withShadow(ctx, SHADOW.tile, () => {
      if (!ready) {
        fillRoundGrad(ctx, x, y, TILE, TILE, R.tile, ui.cdTop, ui.cdBottom);
      } else if (slot.active) {
        fillRoundGrad(ctx, x, y, TILE, TILE, R.tile, hexA(ui.accent, 0.42), ui.tileBottom);
      } else {
        fillRoundGrad(ctx, x, y, TILE, TILE, R.tile, ui.tileTop, ui.tileBottom);
      }
    });

    if (ready) insetHighlight(ctx, x, y, TILE, TILE, R.tile, ui.tileInset);

    roundRect(ctx, x, y, TILE, TILE, R.tile);
    ctx.strokeStyle = !ready ? hexA(ui.accent, 0.22)
      : slot.active ? '#ffffff'
        : charged ? hexA(ui.bright, 0.7 + 0.3 * Math.sin(time * 5))
          : hexA(ui.accent, 0.5);
    ctx.lineWidth = slot.active || charged ? 2 : 1;
    ctx.stroke();

    // A charged ultimate has to read as "you are holding something big" from
    // the other side of the screen, so it gets a slow breathing wash.
    if (charged) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.08 + 0.07 * Math.sin(time * 5);
      roundRect(ctx, x, y, TILE, TILE, R.tile);
      ctx.fillStyle = ui.bright;
      ctx.fill();
      ctx.restore();
    }

    // ---- glyph
    const id = ABILITY_ICON[slot.key] || slot.key;
    if (ready) {
      drawIcon(ctx, id, cx, cy, ICON, ui.icon, hexA(ui.accent, 0.5), S(7));
    } else {
      drawIcon(ctx, id, cx, cy, ICON, UI.disabledIcon);
    }

    // ---- cooldown ring: drawn arc is the time *left*, so it empties
    if (remaining > 0) {
      ctx.save();
      ctx.lineWidth = RING_W;
      ctx.strokeStyle = hexA(ui.accent, 0.12);
      ctx.beginPath();
      ctx.arc(cx, cy, RING_R, 0, TAU);
      ctx.stroke();

      ctx.strokeStyle = ui.accent;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(cx, cy, RING_R, -Math.PI / 2, -Math.PI / 2 + TAU * remaining);
      ctx.stroke();
      ctx.restore();

      const secs = slot.cd >= 10 ? String(Math.ceil(slot.cd)) : slot.cd.toFixed(1);
      text(ctx, secs, cx, cy + S(6), {
        size: S(17), weight: 900, font: FONT_DISPLAY, color: UI.textCooldown,
        align: 'center', outline: S(4), outlineColor: 'rgba(0,0,0,.8)',
      });
    }

    // ---- key cap
    const label = labelFor(deviceType, slot.key);
    const capOpts = { size: CAP_SIZE, weight: 900, tracking: 0.1, font: FONT_UI };
    const kw = Math.round(measure(ctx, label, capOpts) + CAP_PAD * 2);
    const kx = Math.round(cx - kw / 2);
    const ky = y + TILE + COL_GAP;
    roundRect(ctx, kx, ky, kw, CAP_H, R.bar);
    ctx.fillStyle = ready ? ui.accent : hexA(ui.accent, 0.14);
    ctx.fill();
    text(ctx, label, cx, ky + CAP_H / 2 + CAP_SIZE * 0.36, {
      ...capOpts, color: ready ? ui.on : UI.disabledKeyText, align: 'center', shadow: false,
    });

    ctx.restore();
  }

  static width() {
    return ABILITY_SLOTS.length * TILE + (ABILITY_SLOTS.length - 1) * GAP + PAD * 2;
  }

  static height() { return PAD * 2 + TILE + COL_GAP + CAP_H; }
}

/**
 * Standalone glyph draw, used by the controls screen.
 * Kept on the ability-bar's key vocabulary so callers don't need to know the
 * icon ids.
 */
export function drawAbilityGlyph(ctx, kind, cx, cy, r, color) {
  drawIcon(ctx, ABILITY_ICON[kind] || kind, cx, cy, r * 2, color);
}
