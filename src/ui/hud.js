import { BALANCE, ARENA_W, ARENA_H } from '../config/balance.js';
import { TEAMS, PALETTE } from '../config/theme.js';
import { S, R, UI, UI_TEAMS, SHADOW, FONT_DISPLAY } from '../config/uiTheme.js';
import {
  hexA, roundRect, text, measure, fillRoundGrad, vGradient, withShadow, insetHighlight,
} from '../engine/draw.js';
import { clamp, TAU, formatTime } from '../core/util.js';
import { PLAYER_STATE, WEAPON } from '../entities/player.js';
import { PORTAL_STATE } from '../entities/portal.js';
import { AbilityBar } from './abilityBar.js';
import { DEVICE } from '../config/controls.js';

// Screen 1D metrics, in design px run through S().
const PLATE_W = S(520);
const PLATE_X = S(28);
const PLATE_Y = S(24);
const PAD_X = S(16);
const PAD_Y = S(14);
const ROW_GAP = S(10);

const H_NAME = S(26);
const H_HEALTH = S(20);
const H_PORTAL = S(15);
const H_PIP = S(7);
const H_CAPTION = S(9);
const PIP_GAP = S(4);

const PLATE_H = PAD_Y * 2 + H_NAME + H_HEALTH + H_PORTAL + H_PIP + H_CAPTION + ROW_GAP * 4;

const BAR_MARGIN = S(28);
const BAR_BOTTOM = S(24);

export class Hud {
  constructor() {
    this.ghost = [1, 1];
    this.portalGhost = [1, 1];
    this.bar = new AbilityBar();
  }

  update(dt, world) {
    for (let i = 0; i < 2; i++) {
      const p = world.players[i];
      this.ghost[i] += (p.hpFrac - this.ghost[i]) * Math.min(1, dt * 2.2);
      this.portalGhost[i] += (world.portals[i].frac - this.portalGhost[i]) * Math.min(1, dt * 1.8);
    }
  }

  /**
   * @param layout { localPlayers:number[], devices:string[], tags?:string[],
   *                 labels?:string[], history?:number[] }
   *        which players this machine controls, what they're holding, and who
   *        took each finished round.
   */
  draw(ctx, world, score, layout = { localPlayers: [0, 1], devices: [DEVICE.KBM, DEVICE.KBM] }) {
    this.drawPlate(ctx, world, 0, PLATE_X, false, layout, score);
    this.drawPlate(ctx, world, 1, ARENA_W - PLATE_X - PLATE_W, true, layout, score);
    this.drawCentre(ctx, world, score, layout);
    this.drawBars(ctx, world, layout);
    if (world.banner) this.drawBanner(ctx, world.banner);
    if (world.phase === 'countdown') this.drawCountdown(ctx, world);
  }

  // ------------------------------------------------------------ ability bars
  drawBars(ctx, world, layout) {
    const locals = layout.localPlayers || [0, 1];
    const y = ARENA_H - BAR_BOTTOM - AbilityBar.height();
    const half = AbilityBar.width() / 2;
    if (locals.length >= 2) {
      // Local versus: each bar sits in its own player's bottom corner, under
      // that player's status plate.
      this.bar.draw(ctx, world.players[0], layout.devices[0], BAR_MARGIN + half, y,
        { time: world.time, label: layout.labels?.[0] });
      this.bar.draw(ctx, world.players[1], layout.devices[1], ARENA_W - BAR_MARGIN - half, y,
        { time: world.time, label: layout.labels?.[1] });
    } else if (locals.length === 1) {
      const i = locals[0];
      this.bar.draw(ctx, world.players[i], layout.devices[i], ARENA_W / 2, y, { time: world.time });
    }
  }

  // ------------------------------------------------------------ status plate
  drawPlate(ctx, world, i, x, mirrored, layout, score) {
    const p = world.players[i];
    const portal = world.portals[i];
    const team = TEAMS[i];
    const ui = UI_TEAMS[i];
    const y = PLATE_Y;

    ctx.save();

    withShadow(ctx, SHADOW.plate, () => {
      fillRoundGrad(ctx, x, y, PLATE_W, PLATE_H, R.plate, ui.plateTop, ui.plateBottom);
    });
    insetHighlight(ctx, x, y, PLATE_W, PLATE_H, R.plate, 0.08);
    roundRect(ctx, x, y, PLATE_W, PLATE_H, R.plate);
    ctx.strokeStyle = hexA(ui.accent, 0.42);
    ctx.lineWidth = 1;
    ctx.stroke();

    const inX = x + PAD_X;
    const inW = PLATE_W - PAD_X * 2;
    // "outer" is the screen edge this plate hugs; the mirrored plate reads
    // outwards-in, so every label swaps sides with it.
    const outer = mirrored ? inX + inW : inX;
    const inner = mirrored ? inX : inX + inW;
    const align = mirrored ? 'right' : 'left';
    const rAlign = mirrored ? 'left' : 'right';
    const dir = mirrored ? -1 : 1;

    let ry = y + PAD_Y;

    // ---- header: name, tag, status, round dots
    chrome(ctx, team.name, outer, ry + H_NAME * 0.82, {
      size: H_NAME, weight: 800, font: FONT_DISPLAY, color: ui.bright, align,
      glow: hexA(ui.accent, 0.5), glowBlur: S(14),
    });
    const nameW = measure(ctx, team.name, { size: H_NAME, weight: 800, font: FONT_DISPLAY });
    const tag = layout.tags?.[i] || team.tag;
    chrome(ctx, tag, outer + dir * (nameW + S(10)), ry + H_NAME * 0.78, {
      size: S(11), weight: 800, tracking: 0.16, color: ui.dim, align,
    });

    const status = plateStatus(p);
    if (status) {
      const tagW = measure(ctx, tag, { size: S(11), weight: 800, tracking: 0.16 });
      chrome(ctx, status.text, outer + dir * (nameW + tagW + S(24)), ry + H_NAME * 0.78, {
        size: S(11), weight: 800, tracking: 0.12, color: status.color, align,
      });
    }

    this.drawRoundDots(ctx, inner, ry + H_NAME * 0.5, mirrored, ui, score ? score[i] : 0);
    ry += H_NAME + ROW_GAP;

    // ---- health
    this.drawBar(ctx, {
      x: inX, y: ry, w: inW, h: H_HEALTH, radius: S(6), mirrored, ui,
      value: p.hpFrac, ghost: this.ghost[i],
      top: ui.fillLight, bottom: ui.fillDark, borderAlpha: 0.28,
    });
    const hpLabel = `${Math.ceil(Math.max(0, p.hp))} / ${BALANCE.player.maxHp}`;
    chrome(ctx, hpLabel, mirrored ? outer - S(10) : outer + S(10), ry + H_HEALTH * 0.72, {
      size: S(12), weight: 900, tracking: 0.06, align,
      color: onFill(ctx, hpLabel, { size: S(12), weight: 900, tracking: 0.06 }, S(10), inW, p.hpFrac)
        ? ui.on : UI.textBright,
    });
    ry += H_HEALTH + ROW_GAP;

    // ---- portal integrity
    if (portal.destroyed) {
      roundRect(ctx, inX, ry, inW, H_PORTAL, R.bar);
      ctx.fillStyle = 'rgba(58,10,20,.92)';
      ctx.fill();
      roundRect(ctx, inX, ry, inW, H_PORTAL, R.bar);
      ctx.strokeStyle = hexA(UI.danger, 0.6);
      ctx.lineWidth = 1;
      ctx.stroke();
      chrome(ctx, 'PORTAL DESTROYED — FINAL LIFE', inX + inW / 2, ry + H_PORTAL * 0.76, {
        size: S(9), weight: 800, tracking: 0.14, color: UI.dangerSoft, align: 'center',
      });
    } else {
      const critical = portal.state === PORTAL_STATE.CRITICAL;
      const damaged = portal.state === PORTAL_STATE.DAMAGED;
      const top = critical ? '#ff8b95' : damaged ? '#ffd08a' : hexA(ui.fillLight, 0.8);
      const bottom = critical ? '#c8232f' : damaged ? '#e08a1e' : hexA(ui.fillDark, 0.8);
      this.drawBar(ctx, {
        x: inX, y: ry, w: inW, h: H_PORTAL, radius: R.bar, mirrored, ui,
        value: portal.frac, ghost: this.portalGhost[i],
        top, bottom, borderAlpha: 0.22,
        borderColor: critical ? UI.danger : ui.accent,
      });
      const onBar = critical ? '#2a0206' : ui.on;
      const capOpts = { size: S(9), weight: 800, tracking: 0.14 };
      const valOpts = { size: S(9), weight: 800, tracking: 0.06 };
      const value = `${Math.ceil(portal.hp)} / ${portal.maxHp}`;
      chrome(ctx, 'PORTAL INTEGRITY', mirrored ? outer - S(9) : outer + S(9), ry + H_PORTAL * 0.74, {
        ...capOpts, align,
        color: onFill(ctx, 'PORTAL INTEGRITY', capOpts, S(9), inW, portal.frac) ? onBar : UI.textBright,
      });
      // The value sits at the far end of the bar, so it is the first label the
      // draining fill abandons — it has to flip to a light colour when it does.
      chrome(ctx, value, mirrored ? inner + S(9) : inner - S(9), ry + H_PORTAL * 0.74, {
        ...valOpts, align: rAlign,
        color: portal.frac >= 1 - (measure(ctx, value, valOpts) + S(9)) / inW ? onBar : UI.textBright,
      });
    }
    ry += H_PORTAL + ROW_GAP;

    // ---- ammo / weapon
    this.drawWeaponRow(ctx, p, inX, ry, inW, mirrored, ui, outer, inner, align, rAlign);

    ctx.restore();
  }

  /** Filled bar with a lagging damage ghost. Mirrored plates fill from the right. */
  drawBar(ctx, o) {
    const { x, y, w, h, radius, mirrored, ui } = o;
    roundRect(ctx, x, y, w, h, radius);
    ctx.fillStyle = ui.track;
    ctx.fill();

    const inner = radius - 1;
    const paint = (frac, style) => {
      if (frac <= 0) return;
      const fw = Math.max(2, (w - 2) * clamp(frac, 0, 1));
      const fx = mirrored ? x + 1 + (w - 2 - fw) : x + 1;
      roundRect(ctx, fx, y + 1, fw, h - 2, inner);
      ctx.fillStyle = style;
      ctx.fill();
    };

    if (o.ghost > o.value) paint(o.ghost, 'rgba(255,120,120,.55)');
    paint(o.value, vGradient(ctx, x, y + 1, w, h - 2, o.top, o.bottom));

    roundRect(ctx, x, y, w, h, radius);
    ctx.strokeStyle = hexA(o.borderColor || ui.accent, o.borderAlpha);
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  /** Round-win dots, pushed to the plate's inner edge. */
  drawRoundDots(ctx, edgeX, cy, mirrored, ui, won) {
    const needed = BALANCE.match.roundsToWin;
    const r = S(9) / 2;
    const gap = S(5);
    const step = r * 2 + gap;
    for (let k = 0; k < needed; k++) {
      const idx = mirrored ? k : needed - 1 - k;
      const cx = edgeX + (mirrored ? 1 : -1) * (r + idx * step);
      ctx.save();
      if (k < won) {
        ctx.shadowColor = hexA(ui.accent, 0.9);
        ctx.shadowBlur = S(8);
        ctx.fillStyle = ui.accent;
      } else {
        ctx.fillStyle = hexA(ui.accent, 0.22);
      }
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  }

  /**
   * The ammo row. The design specs loaded/spent pips; the game also has a blade
   * mode, a reload, and a stowed-weapons repair-kit carry, so those reuse the
   * same strip rather than growing the plate.
   */
  drawWeaponRow(ctx, p, x, y, w, mirrored, ui, outer, inner, align, rAlign) {
    const B = BALANCE.blaster;
    const capY = y + H_PIP + ROW_GAP + H_CAPTION * 0.85;
    const caption = (left, right, color) => {
      chrome(ctx, left, outer, capY, { size: S(9), weight: 800, tracking: 0.16, color, align });
      if (right) {
        chrome(ctx, right, inner, capY, {
          size: S(9), weight: 800, tracking: 0.06, color, align: rAlign,
        });
      }
    };

    if (p.carryingKit) {
      this.drawStrip(ctx, x, y, w, 1, UI.statPositive, mirrored);
      caption('CARRYING REPAIR KIT', 'WEAPONS STOWED', UI.statPositive);
      return;
    }

    if (p.weapon === WEAPON.BLADE) {
      const k = 1 - clamp(p.swingCd / BALANCE.melee.swingCooldown, 0, 1);
      this.drawStrip(ctx, x, y, w, k, ui.accent, mirrored);
      caption('BLADE', p.swingCd > 0 ? 'RECOVERING' : 'READY',
        p.swingCd > 0 ? ui.dim : hexA(ui.accent, 0.9));
      return;
    }

    if (p.reloadT > 0) {
      const k = 1 - p.reloadT / (B.reloadTime * p.mods.reloadMult);
      this.drawStrip(ctx, x, y, w, k, '#ffd36e', mirrored);
      caption('RELOADING', `${Math.ceil(p.reloadT * 10) / 10}s`, '#ffd36e');
      return;
    }

    const mag = B.magazine;
    const pipW = (w - (mag - 1) * PIP_GAP) / mag;
    for (let i = 0; i < mag; i++) {
      const idx = mirrored ? mag - 1 - i : i;
      roundRect(ctx, x + idx * (pipW + PIP_GAP), y, pipW, H_PIP, R.pip);
      ctx.fillStyle = i < p.ammo ? ui.accent : hexA(ui.accent, 0.2);
      ctx.fill();
    }
    caption('AMMO', `${p.ammo} / ${mag}`, ui.dim);
  }

  /** A single continuous bar occupying the pip strip's slot. */
  drawStrip(ctx, x, y, w, frac, color, mirrored) {
    roundRect(ctx, x, y, w, H_PIP, R.pip);
    ctx.fillStyle = 'rgba(255,255,255,.1)';
    ctx.fill();
    const fw = Math.max(0, w * clamp(frac, 0, 1));
    if (fw <= 0) return;
    roundRect(ctx, mirrored ? x + w - fw : x, y, fw, H_PIP, R.pip);
    ctx.fillStyle = color;
    ctx.fill();
  }

  // ----------------------------------------------------------------- centre
  drawCentre(ctx, world, score, layout) {
    const cx = ARENA_W / 2;
    let y = S(22);

    chrome(ctx, `ROUND ${world.roundIndex + 1}`, cx, y + S(9), {
      size: S(10), weight: 800, tracking: 0.26, color: UI.textMuted, align: 'center',
    });
    y += S(10) + S(6);

    const timeLeft = Math.max(0, BALANCE.match.overtimeAt - world.roundTime);
    const label = world.overtime ? 'OVERTIME' : formatTime(timeLeft);
    const warn = !world.overtime && world.roundTime >= BALANCE.match.overtimeWarnAt;
    const col = world.overtime ? PALETTE.voidGlow : warn ? UI.danger : UI.textPrimary;
    const pulse = warn || world.overtime ? 1 + 0.05 * Math.sin(world.time * 8) : 1;

    ctx.save();
    ctx.translate(cx, y + S(40) * 0.82);
    ctx.scale(pulse, pulse);
    chrome(ctx, label, 0, 0, {
      size: S(40), weight: 800, font: FONT_DISPLAY, color: col, align: 'center',
      glow: warn || world.overtime ? col : 'rgba(140,190,255,.45)', glowBlur: S(22),
    });
    ctx.restore();
    y += S(40) + S(6);

    this.drawRoundTrack(ctx, cx, y + S(5), world, score, layout);
    y += S(10) + S(10);

    if (world.overtime) {
      const rise = clamp((world.arena.baseVoidY - world.voidY) / (world.arena.baseVoidY - 280), 0, 1);
      const bw = S(200);
      roundRect(ctx, cx - bw / 2, y, bw, S(7), R.pip);
      ctx.fillStyle = 'rgba(10,6,24,.8)';
      ctx.fill();
      roundRect(ctx, cx - bw / 2, y, bw * rise, S(7), R.pip);
      ctx.fillStyle = PALETTE.voidGlow;
      ctx.fill();
      chrome(ctx, 'VOID RISING', cx, y + S(24), {
        size: S(10), weight: 800, tracking: 0.16, color: hexA(PALETTE.voidGlow, 0.95), align: 'center',
      });
    } else if (warn) {
      chrome(ctx, 'THE RISING VOID APPROACHES', cx, y + S(12), {
        size: S(10), weight: 800, tracking: 0.16, color: UI.dangerSoft, align: 'center',
        alpha: 0.6 + 0.4 * Math.sin(world.time * 7),
      });
    }
  }

  /**
   * One diamond per round in the match. Finished rounds carry the winner's
   * accent; the round being played pulses in white.
   */
  drawRoundTrack(ctx, cx, cy, world, score, layout) {
    const total = BALANCE.match.roundsToWin * 2 - 1;
    const size = S(10);
    const gap = S(8);
    const step = size + gap;
    const x0 = cx - ((total - 1) * step) / 2;
    const history = layout.history || [];

    for (let i = 0; i < total; i++) {
      const winner = history[i];
      const playing = i === world.roundIndex;
      ctx.save();
      ctx.translate(x0 + i * step, cy);
      ctx.rotate(Math.PI / 4);
      if (winner === 0 || winner === 1) {
        const ui = UI_TEAMS[winner];
        ctx.shadowColor = hexA(ui.accent, 0.9);
        ctx.shadowBlur = S(10);
        ctx.fillStyle = ui.accent;
      } else if (playing) {
        ctx.fillStyle = `rgba(235,244,255,${0.55 + 0.35 * Math.sin(world.time * 4)})`;
      } else {
        ctx.fillStyle = 'rgba(180,200,235,.25)';
      }
      roundRect(ctx, -size / 2, -size / 2, size, size, S(2));
      ctx.fill();
      ctx.restore();
    }
  }

  drawBanner(ctx, b) {
    const k = clamp(b.t / b.max, 0, 1);
    const a = Math.min(clamp((1 - k) * 6, 0, 1), clamp(k * 4, 0, 1));
    const inK = clamp((1 - k) * 6, 0, 1);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(ARENA_W / 2, 190);
    ctx.scale(1 + (1 - inK) * 0.25, 1 + (1 - inK) * 0.25);
    text(ctx, b.text, 0, 0, {
      size: S(42), weight: 800, font: FONT_DISPLAY, color: b.color, align: 'center',
      glow: b.color, glowBlur: S(26), outline: 6,
    });
    if (b.sub) {
      text(ctx, b.sub, 0, S(30), {
        size: S(17), weight: 700, color: 'rgba(230,242,255,.9)', align: 'center',
      });
    }
    ctx.restore();
  }

  drawCountdown(ctx, world) {
    const n = Math.ceil(world.countdown);
    const frac = world.countdown - Math.floor(world.countdown);
    ctx.save();
    ctx.globalAlpha = clamp(frac * 2.2, 0, 1);
    ctx.translate(ARENA_W / 2, 340);
    const s = 1 + (1 - frac) * 0.5;
    ctx.scale(s, s);
    text(ctx, n <= 0 ? 'GO!' : String(n), 0, 0, {
      size: S(96), weight: 800, font: FONT_DISPLAY, color: '#ffffff',
      align: 'center', baseline: 'middle', glow: '#7fd0ff', glowBlur: S(30), outline: 8,
    });
    ctx.restore();
  }
}

/**
 * Plate and centre chrome.
 *
 * `text()` strokes a dark outline by default, which is right for anything
 * floating over the arena and wrong for everything sitting on a solid HUD fill
 * — at 9–12px it eats most of the glyph and the label turns to mud.
 */
function chrome(ctx, str, x, y, opts) {
  text(ctx, str, x, y, { shadow: false, ...opts });
}

/**
 * Is a label anchored `inset` from the bar's filled end still sitting on the
 * fill? Bars always grow from the plate's outer edge, so this is a width test.
 * Dark-on-fill text over an emptied track is invisible, and a health plate that
 * goes unreadable exactly when health is low is the worst time for it.
 */
function onFill(ctx, str, opts, inset, barW, frac) {
  return frac >= (measure(ctx, str, opts) + inset) / barW;
}

/** Short status chip for the plate header, or null when nothing is worth saying. */
function plateStatus(p) {
  if (p.state === PLAYER_STATE.DEAD) return { text: `RESPAWN ${p.respawnT.toFixed(1)}s`, color: '#ffd36e' };
  if (p.state === PLAYER_STATE.ELIMINATED) return { text: 'ELIMINATED', color: UI.danger };
  if (p.spawnProtect > 0) return { text: 'PROTECTED', color: '#9fe9ff' };
  return null;
}

export { PLATE_H };
