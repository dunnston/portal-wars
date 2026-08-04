import { BALANCE, ARENA_W, ARENA_H } from '../config/balance.js';
import { TEAMS, PALETTE } from '../config/theme.js';
import { hexA, roundRect, text, meter, star } from '../engine/draw.js';
import { clamp, TAU, formatTime } from '../core/util.js';
import { PLAYER_STATE, WEAPON } from '../entities/player.js';
import { PORTAL_STATE } from '../entities/portal.js';
import { AbilityBar } from './abilityBar.js';
import { DEVICE } from '../config/controls.js';

const PANEL_W = 372;
const MARGIN = 22;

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
   * @param layout { localPlayers:number[], devices:string[], labels?:string[] }
   *        which players this machine controls, and what they're holding.
   */
  draw(ctx, world, score, layout = { localPlayers: [0, 1], devices: [DEVICE.KBM, DEVICE.KBM] }) {
    this.drawPanel(ctx, world, 0, MARGIN, false, layout);
    this.drawPanel(ctx, world, 1, ARENA_W - MARGIN - PANEL_W, true, layout);
    this.drawCentre(ctx, world, score);
    this.drawBars(ctx, world, layout);
    if (world.banner) this.drawBanner(ctx, world.banner);
    if (world.phase === 'countdown') this.drawCountdown(ctx, world);
  }

  // ------------------------------------------------------------ ability bars
  drawBars(ctx, world, layout) {
    const locals = layout.localPlayers || [0, 1];
    const y = ARENA_H - AbilityBar.height() - 8;
    if (locals.length >= 2) {
      // Local versus: one bar per side, under that player's own panel.
      this.bar.draw(ctx, world.players[0], layout.devices[0], 320, y, { time: world.time, label: layout.labels?.[0] });
      this.bar.draw(ctx, world.players[1], layout.devices[1], ARENA_W - 320, y, { time: world.time, label: layout.labels?.[1] });
    } else if (locals.length === 1) {
      const i = locals[0];
      this.bar.draw(ctx, world.players[i], layout.devices[i], ARENA_W / 2, y, { time: world.time });
    }
  }

  // ------------------------------------------------------------------ panel
  drawPanel(ctx, world, i, x, mirrored, layout) {
    const p = world.players[i];
    const portal = world.portals[i];
    const t = TEAMS[i];
    const y = MARGIN;
    const H = 120;

    ctx.save();

    roundRect(ctx, x - 10, y - 8, PANEL_W + 20, H, 14);
    ctx.fillStyle = 'rgba(8,13,30,0.52)';
    ctx.fill();
    ctx.strokeStyle = hexA(t.primary, 0.28);
    ctx.lineWidth = 1.6;
    ctx.stroke();

    const align = mirrored ? 'right' : 'left';
    const nameX = mirrored ? x + PANEL_W : x;

    text(ctx, t.name, nameX, y + 16, {
      size: 22, color: t.primary, align, glow: hexA(t.primary, 0.7), glowBlur: 12,
    });
    const tag = layout.tags?.[i] || t.tag;
    text(ctx, tag, mirrored ? nameX - 92 : x + 92, y + 16, {
      size: 13, color: 'rgba(210,228,255,0.6)', align,
    });

    // ---- health
    meter(ctx, x, y + 26, PANEL_W, 20, p.hpFrac, this.ghost[i], t.primary, {
      radius: 5, border: hexA(t.primary, 0.45),
    });
    text(ctx, `${Math.ceil(p.hp)}`, mirrored ? x + PANEL_W - 8 : x + 8, y + 41, {
      size: 14, color: '#eaf4ff', align: mirrored ? 'right' : 'left',
    });
    if (p.state === PLAYER_STATE.DEAD) {
      text(ctx, `RESPAWN ${p.respawnT.toFixed(1)}s`, mirrored ? x + PANEL_W - 60 : x + 60, y + 41,
        { size: 13, color: '#ffd36e', align: mirrored ? 'right' : 'left' });
    } else if (p.state === PLAYER_STATE.ELIMINATED) {
      text(ctx, 'ELIMINATED', mirrored ? x + PANEL_W - 60 : x + 60, y + 41,
        { size: 13, color: '#ff5f6d', align: mirrored ? 'right' : 'left' });
    } else if (p.spawnProtect > 0) {
      text(ctx, 'PROTECTED', mirrored ? x + PANEL_W - 60 : x + 60, y + 41,
        { size: 13, color: '#9fe9ff', align: mirrored ? 'right' : 'left' });
    }

    // ---- portal
    const pIcon = mirrored ? x + PANEL_W - 12 : x + 12;
    this.drawPortalGlyph(ctx, pIcon, y + 62, 11, portal, t, world.time);
    const barX = mirrored ? x : x + 28;
    const barW = PANEL_W - 28;
    if (portal.destroyed) {
      roundRect(ctx, barX, y + 53, barW, 17, 5);
      ctx.fillStyle = 'rgba(40,12,20,0.85)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,95,109,0.6)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      text(ctx, 'PORTAL DESTROYED — FINAL LIFE', barX + barW / 2, y + 66,
        { size: 12, color: '#ff8b95', align: 'center' });
    } else {
      const critical = portal.state === PORTAL_STATE.CRITICAL;
      meter(ctx, barX, y + 53, barW, 17, portal.frac, this.portalGhost[i],
        critical ? '#ff5f6d' : portal.state === PORTAL_STATE.DAMAGED ? '#ffb24a' : t.portalCore,
        { radius: 5, border: hexA(critical ? '#ff5f6d' : t.primary, 0.4) });
      text(ctx, `PORTAL ${Math.ceil(portal.hp)}/${portal.maxHp}`,
        mirrored ? barX + barW - 8 : barX + 8, y + 66,
        { size: 12, color: 'rgba(225,238,255,0.9)', align: mirrored ? 'right' : 'left' });
    }

    // ---- weapon / ammo
    this.drawWeaponRow(ctx, p, x, y + 78, PANEL_W, mirrored, t);

    ctx.restore();
  }

  drawPortalGlyph(ctx, x, y, r, portal, t, time) {
    ctx.save();
    ctx.translate(x, y);
    if (portal.destroyed) {
      ctx.strokeStyle = 'rgba(120,60,80,0.9)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-r * 0.7, -r * 0.7); ctx.lineTo(r * 0.7, r * 0.7);
      ctx.moveTo(r * 0.7, -r * 0.7); ctx.lineTo(-r * 0.7, r * 0.7);
      ctx.stroke();
    } else {
      const flick = portal.state === PORTAL_STATE.CRITICAL
        ? 0.4 + 0.6 * Math.abs(Math.sin(time * 13))
        : portal.state === PORTAL_STATE.DAMAGED ? 0.75 + 0.25 * Math.sin(time * 6) : 1;
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 1.6);
      g.addColorStop(0, hexA(t.portalCore, 0.95 * flick));
      g.addColorStop(1, hexA(t.primary, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.6, 0, TAU);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = hexA(t.accent, 0.95 * flick);
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.72, r, 0, 0, TAU);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawWeaponRow(ctx, p, x, y, w, mirrored, t) {
    const B = BALANCE.blaster;

    if (p.carryingKit) {
      text(ctx, '🔧 CARRYING REPAIR KIT — WEAPONS STOWED', mirrored ? x + w : x, y + 14,
        { size: 13, color: '#7dffcf', align: mirrored ? 'right' : 'left' });
      return;
    }

    if (p.weapon === WEAPON.BLADE) {
      const ready = p.swingCd <= 0 && p.swapT <= 0;
      text(ctx, 'BLADE', mirrored ? x + w : x, y + 14,
        { size: 15, color: ready ? '#ffffff' : 'rgba(200,215,245,0.55)', align: mirrored ? 'right' : 'left' });
      const bx = mirrored ? x + w - 150 : x + 66;
      const k = 1 - clamp(p.swingCd / BALANCE.melee.swingCooldown, 0, 1);
      roundRect(ctx, bx, y + 4, 84, 8, 4);
      ctx.fillStyle = 'rgba(8,14,30,0.85)';
      ctx.fill();
      roundRect(ctx, bx, y + 4, 84 * k, 8, 4);
      ctx.fillStyle = t.accent;
      ctx.fill();
      return;
    }

    const mag = B.magazine;
    const pipW = 15;
    const pipGap = 3.4;
    const totalW = mag * pipW + (mag - 1) * pipGap;
    const sx = mirrored ? x + w - totalW : x;

    if (p.reloadT > 0) {
      const k = 1 - p.reloadT / (B.reloadTime * p.mods.reloadMult);
      roundRect(ctx, sx, y, totalW, 9, 4);
      ctx.fillStyle = 'rgba(8,14,30,0.8)';
      ctx.fill();
      roundRect(ctx, sx, y, totalW * k, 9, 4);
      ctx.fillStyle = '#ffd36e';
      ctx.fill();
      text(ctx, 'RELOADING', mirrored ? sx + totalW : sx, y + 22,
        { size: 12, color: '#ffd36e', align: mirrored ? 'right' : 'left' });
      return;
    }

    for (let i = 0; i < mag; i++) {
      roundRect(ctx, sx + i * (pipW + pipGap), y, pipW, 9, 3);
      ctx.fillStyle = i < p.ammo ? hexA(t.accent, 0.95) : 'rgba(255,255,255,0.11)';
      ctx.fill();
    }
  }

  // ----------------------------------------------------------------- centre
  drawCentre(ctx, world, score) {
    const cx = ARENA_W / 2;

    const needed = BALANCE.match.roundsToWin;
    for (let side = 0; side < 2; side++) {
      const t = TEAMS[side];
      for (let i = 0; i < needed; i++) {
        const dir = side === 0 ? -1 : 1;
        const px = cx + dir * (44 + i * 26);
        ctx.save();
        if (score[side] > i) {
          ctx.shadowColor = hexA(t.primary, 0.9);
          ctx.shadowBlur = 12;
          ctx.fillStyle = t.primary;
        } else {
          ctx.fillStyle = 'rgba(255,255,255,0.16)';
        }
        star(ctx, px, 34, 5, 10, 4.4);
        ctx.fill();
        ctx.restore();
      }
    }

    text(ctx, `ROUND ${world.roundIndex + 1}`, cx, 24, {
      size: 14, color: 'rgba(200,220,255,0.75)', align: 'center',
    });

    const timeLeft = Math.max(0, BALANCE.match.overtimeAt - world.roundTime);
    const label = world.overtime ? 'OVERTIME' : formatTime(timeLeft);
    const warn = !world.overtime && world.roundTime >= BALANCE.match.overtimeWarnAt;
    const col = world.overtime ? PALETTE.voidGlow : warn ? '#ff5f6d' : '#eaf4ff';
    const pulse = warn || world.overtime ? 1 + 0.06 * Math.sin(world.time * 8) : 1;

    ctx.save();
    ctx.translate(cx, 62);
    ctx.scale(pulse, pulse);
    text(ctx, label, 0, 0, {
      size: 30, color: col, align: 'center',
      glow: warn || world.overtime ? col : null, glowBlur: 16,
    });
    ctx.restore();

    if (world.overtime) {
      const rise = clamp((world.arena.baseVoidY - world.voidY) / (world.arena.baseVoidY - 280), 0, 1);
      const bw = 200;
      roundRect(ctx, cx - bw / 2, 74, bw, 7, 3.5);
      ctx.fillStyle = 'rgba(10,6,24,0.8)';
      ctx.fill();
      roundRect(ctx, cx - bw / 2, 74, bw * rise, 7, 3.5);
      ctx.fillStyle = PALETTE.voidGlow;
      ctx.fill();
      text(ctx, 'VOID RISING', cx, 96, { size: 12, color: hexA(PALETTE.voidGlow, 0.95), align: 'center' });
    } else if (warn) {
      text(ctx, 'THE RISING VOID APPROACHES', cx, 88, {
        size: 13, color: '#ff8b95', align: 'center',
        alpha: 0.6 + 0.4 * Math.sin(world.time * 7),
      });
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
      size: 42, color: b.color, align: 'center', glow: b.color, glowBlur: 26, outline: 6,
    });
    if (b.sub) text(ctx, b.sub, 0, 30, { size: 18, color: 'rgba(230,242,255,0.9)', align: 'center' });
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
      size: 96, color: '#ffffff', align: 'center', baseline: 'middle',
      glow: '#7fd0ff', glowBlur: 30, outline: 8,
    });
    ctx.restore();
  }
}
