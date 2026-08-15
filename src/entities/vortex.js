import { BALANCE } from '../config/balance.js';
import { TEAMS } from '../config/theme.js';
import { hexA } from '../engine/draw.js';
import { drawFrame } from '../engine/sprites.js';
import { TAU, clamp } from '../core/util.js';

export const VORTEX_PHASE = { TELEGRAPH: 'telegraph', SUCK: 'suck', STORM: 'storm', DONE: 'done' };

// ------------------------------------------------------------- funnel art
const FUNNEL_SPRITE = ['tornadoBlue', 'tornadoRed'];
const SPIN_FRAMES = 5;          // sheet cells 0-4; cell 5 is the lightning strike
const STRIKE_FRAME = 5;

/**
 * The funnel is drawn as wide as the pull is: the sprite's width is the
 * diameter that `contains()` tests, so what you see is the thing that grabs
 * you. It runs taller than that circle — cloud above, tip below — which is
 * what makes it read as a tornado passing through the point rather than a
 * disc painted on the sky.
 */
const FUNNEL_WIDTH = 2.06;      // × radius

/**
 * The nine reference frames are variants rather than a registered cycle — up
 * to a quarter of the silhouette moves between any two of them. Cutting
 * between them flickers; cross-dissolving turns the same difference into the
 * churn a storm should have. Frames are ordered on the sheet by similarity so
 * each dissolve is the shortest one available.
 */
const SPIN_FPS = { suck: 7, storm: 11 };

/**
 * Where in each frame's slot the dissolve happens. Held flat for the first
 * two thirds and crossed quickly at the end: a dissolve running the whole slot
 * leaves two clouds visible at once for most of the cycle, which reads as a
 * double exposure rather than motion.
 */
const DISSOLVE_FROM = 0.66;

/** Part of the funnel is drawn over the players, so victims look enveloped. */
const FRONT_ALPHA = 0.34;

/**
 * The tornado ultimate.
 *
 * A three-beat ability rather than a push: it drags victims into the eye, holds
 * them there while lightning arcs through them, then throws them clear. The
 * grapple is the intended answer — hooking terrain halves the pull, so a player
 * who reacts fast can fight their way out or at least steer where they land.
 */
export class Vortex {
  constructor(x, y, ownerIndex, rng) {
    const V = BALANCE.vortex;
    this.x = x;
    this.y = y;
    this.owner = ownerIndex;
    this.r = V.radius;
    this.phase = VORTEX_PHASE.TELEGRAPH;
    this.t = 0;
    this.alive = true;
    this.spin = 0;
    this.anim = 0;              // frame cursor into the spin cycle
    this.strike = 0;            // 1 on a bolt, decays — flashes the strike frame
    this.boltT = 0;
    this.bolts = [];            // cosmetic lightning arcs
    this.caught = new Set();    // player indices currently inside the eye
    this.rng = rng;

    this.motes = [];
    for (let i = 0; i < 46; i++) {
      this.motes.push({
        a: Math.random() * TAU,
        dist: 0.35 + Math.random() * 0.75,
        speed: 1.6 + Math.random() * 2.8,
        size: 1.4 + Math.random() * 3.2,
        drift: 0.25 + Math.random() * 0.6,
      });
    }
  }

  get phaseDuration() {
    const V = BALANCE.vortex;
    if (this.phase === VORTEX_PHASE.TELEGRAPH) return V.telegraph;
    if (this.phase === VORTEX_PHASE.SUCK) return V.suckTime;
    if (this.phase === VORTEX_PHASE.STORM) return V.stormTime;
    return 1;
  }

  get phaseK() { return clamp(this.t / this.phaseDuration, 0, 1); }

  /** Radius currently exerting pull; grows in as the funnel spins up. */
  get activeRadius() {
    if (this.phase === VORTEX_PHASE.TELEGRAPH) return 0;
    if (this.phase === VORTEX_PHASE.SUCK) return this.r * (0.55 + 0.45 * this.phaseK);
    return this.r;
  }

  contains(px, py) {
    const rr = this.activeRadius;
    if (rr <= 0) return false;
    const dx = px - this.x;
    const dy = py - this.y;
    return dx * dx + dy * dy < rr * rr;
  }

  /** @returns {'eject'|null} 'eject' on the frame the storm ends. */
  update(dt) {
    this.t += dt;
    const storm = this.phase === VORTEX_PHASE.STORM;
    this.spin += dt * (storm ? 15 : 9);
    this.anim += dt * (storm ? SPIN_FPS.storm : SPIN_FPS.suck);
    this.strike = Math.max(0, this.strike - dt * 5);

    for (let i = this.bolts.length - 1; i >= 0; i--) {
      this.bolts[i].life -= dt;
      if (this.bolts[i].life <= 0) this.bolts.splice(i, 1);
    }

    if (this.t < this.phaseDuration) return null;

    this.t = 0;
    if (this.phase === VORTEX_PHASE.TELEGRAPH) { this.phase = VORTEX_PHASE.SUCK; return null; }
    if (this.phase === VORTEX_PHASE.SUCK) { this.phase = VORTEX_PHASE.STORM; return null; }
    if (this.phase === VORTEX_PHASE.STORM) { this.phase = VORTEX_PHASE.DONE; this.alive = false; return 'eject'; }
    this.alive = false;
    return null;
  }

  addBolt(tx, ty) {
    const pts = [];
    const steps = 6;
    for (let i = 0; i <= steps; i++) {
      const k = i / steps;
      const jitter = i === 0 || i === steps ? 0 : (Math.random() - 0.5) * 40;
      pts.push({
        x: this.x + (tx - this.x) * k + jitter,
        y: this.y + (ty - this.y) * k + (Math.random() - 0.5) * 26,
      });
    }
    this.bolts.push({ pts, life: 0.16, max: 0.16 });
    this.strike = 1;
  }

  // --------------------------------------------------------------- drawing
  /**
   * How far the funnel has spun up. The art appears small and faint the
   * instant the suck starts and reaches full size as the pull does, so the
   * silhouette is always telling the truth about how much of it is live.
   */
  get _funnel() {
    const storm = this.phase === VORTEX_PHASE.STORM;
    if (storm) {
      return { scale: 1, alpha: 1 - this.phaseK * 0.12, storm };
    }
    const k = this.phaseK;
    return { scale: 0.52 + 0.48 * k, alpha: Math.min(1, k * 2.6), storm };
  }

  /**
   * The funnel, cross-dissolved between two frames of the cycle. Called twice
   * a frame — once under the players and once over them at low alpha — so a
   * victim held in the eye reads as inside the column rather than pasted on
   * top of it or hidden behind it.
   */
  _drawFunnel(ctx, alphaMult, composite) {
    const { scale, alpha } = this._funnel;
    const w = this.r * FUNNEL_WIDTH * scale;
    const a = alpha * alphaMult;
    if (a <= 0.01) return;

    const base = Math.floor(this.anim) % SPIN_FRAMES;
    const next = (base + 1) % SPIN_FRAMES;
    const raw = clamp((this.anim - Math.floor(this.anim) - DISSOLVE_FROM) / (1 - DISSOLVE_FROM), 0, 1);
    const mix = raw * raw * (3 - 2 * raw);        // smoothstep
    // A slow lean, so a funnel sitting still on screen still feels alive.
    const rotate = Math.sin(this.spin * 0.22) * 0.045;

    const o = { composite, rotate };
    const name = FUNNEL_SPRITE[this.owner];
    if (!drawFrame(ctx, name, base, this.x, this.y, w, { ...o, alpha: a })) {
      this._drawFallbackEye(ctx, a);
      return;
    }
    drawFrame(ctx, name, next, this.x, this.y, w, { ...o, alpha: a * mix });

    // The strike cell, punched in additively while a bolt is live.
    if (this.strike > 0.01) {
      drawFrame(ctx, FUNNEL_SPRITE[this.owner], STRIKE_FRAME, this.x, this.y, w, {
        rotate, composite: 'lighter', alpha: this.strike * 0.5 * alphaMult,
      });
    }
  }

  /**
   * Used only if the funnel sheet never loaded. The motes and the lightning
   * still draw either way, but on their own they do not say where the pull
   * reaches — this puts the eye and its edge back.
   */
  _drawFallbackEye(ctx, a) {
    const t = TEAMS[this.owner];
    const rr = this.activeRadius;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(this.x, this.y, 0, this.x, this.y, rr);
    g.addColorStop(0, hexA('#ffffff', 0.4 * a));
    g.addColorStop(0.22, hexA(t.accent, 0.3 * a));
    g.addColorStop(0.7, hexA(t.primary, 0.16 * a));
    g.addColorStop(1, hexA(t.primary, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(this.x, this.y, rr, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = hexA(t.primary, 0.5 * a);
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
  }

  /** The column itself, under the fighters. */
  drawBehind(ctx) {
    if (this.phase === VORTEX_PHASE.TELEGRAPH || this.phase === VORTEX_PHASE.DONE) return;
    this._drawFunnel(ctx, 1, null);
  }

  draw(ctx, time) {
    const t = TEAMS[this.owner];
    if (this.phase === VORTEX_PHASE.TELEGRAPH) { this._drawTelegraph(ctx, t); return; }
    if (this.phase === VORTEX_PHASE.DONE) return;

    const { storm, alpha: fade } = this._funnel;
    const rr = this.activeRadius;

    // Front half of the column, over the fighters.
    this._drawFunnel(ctx, FRONT_ALPHA, null);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // Debris orbiting inward — the clearest read on where the pull reaches,
    // and the sprite alone does not show the boundary moving.
    for (const m of this.motes) {
      const ang = m.a + this.spin * m.speed;
      const d = rr * m.dist * (storm ? 0.55 + 0.25 * Math.sin(time * 6 + m.a) : 1);
      const px = this.x + Math.cos(ang) * d;
      const py = this.y + Math.sin(ang) * d * 0.92;
      ctx.fillStyle = hexA(m.dist > 0.75 ? t.accent : '#ffffff', 0.6 * fade);
      ctx.beginPath();
      ctx.arc(px, py, m.size, 0, TAU);
      ctx.fill();
    }

    // Lightning
    for (const b of this.bolts) {
      const k = b.life / b.max;
      ctx.globalAlpha = k;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(b.pts[0].x, b.pts[0].y);
      for (let i = 1; i < b.pts.length; i++) ctx.lineTo(b.pts[i].x, b.pts[i].y);
      ctx.stroke();
      ctx.strokeStyle = hexA('#9fd6ff', 0.85);
      ctx.lineWidth = 8;
      ctx.globalAlpha = k * 0.35;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    ctx.restore();
  }

  _drawTelegraph(ctx, t) {
    const k = this.phaseK;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // Closing target ring — the whole tell is "something lands here, soon".
    ctx.strokeStyle = hexA(t.accent, 0.35 + 0.45 * k);
    ctx.lineWidth = 2 + k * 3;
    ctx.setLineDash([10, 8]);
    ctx.lineDashOffset = -this.spin * 20;
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.r * (1.35 - k * 0.35), 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.strokeStyle = hexA('#ffffff', 0.25 + 0.5 * k);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.r * 0.25 * (1 + k), 0, TAU);
    ctx.stroke();

    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + this.spin;
      const d0 = this.r * (1.3 - k * 0.3);
      const d1 = d0 - 26 - k * 20;
      ctx.beginPath();
      ctx.moveTo(this.x + Math.cos(a) * d0, this.y + Math.sin(a) * d0);
      ctx.lineTo(this.x + Math.cos(a) * d1, this.y + Math.sin(a) * d1);
      ctx.stroke();
    }
    ctx.restore();
  }
}
