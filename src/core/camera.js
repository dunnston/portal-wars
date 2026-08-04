import { clamp } from './util.js';

/**
 * The arena is authored to fit one screen, so the camera never scrolls for
 * framing — it only carries trauma-based shake and a slight punch zoom used for
 * portal destruction and final eliminations.
 */
export class Camera {
  constructor(settings) {
    this.settings = settings;
    this.trauma = 0;
    this.shakeX = 0;
    this.shakeY = 0;
    this.rot = 0;
    this.zoom = 1;
    this.zoomTarget = 1;
    this.t = 0;
  }

  reset() {
    this.trauma = 0; this.shakeX = 0; this.shakeY = 0; this.rot = 0;
    this.zoom = 1; this.zoomTarget = 1;
  }

  shake(amount) {
    if (!this.settings.get('screenShake')) return;
    this.trauma = clamp(this.trauma + amount / 30, 0, 1);
  }

  punch(zoom = 1.03, ) { this.zoomTarget = zoom; }

  update(dt) {
    this.t += dt;
    this.trauma = Math.max(0, this.trauma - dt * 1.5);
    const s = this.trauma * this.trauma;
    if (s > 0.0001) {
      // Layered sine noise reads smoother than pure random jitter.
      const t = this.t * 46;
      this.shakeX = (Math.sin(t * 1.13) + Math.sin(t * 2.71) * 0.5) * 22 * s;
      this.shakeY = (Math.sin(t * 1.71 + 2) + Math.sin(t * 3.13 + 1) * 0.5) * 18 * s;
      this.rot = Math.sin(t * 0.9) * 0.012 * s;
    } else {
      this.shakeX = this.shakeY = this.rot = 0;
    }
    this.zoomTarget += (1 - this.zoomTarget) * Math.min(1, dt * 3.2);
    this.zoom += (this.zoomTarget - this.zoom) * Math.min(1, dt * 12);
  }

  /** Apply to a context already scaled to logical arena space. */
  apply(ctx, w, h) {
    ctx.translate(w / 2 + this.shakeX, h / 2 + this.shakeY);
    if (this.rot) ctx.rotate(this.rot);
    if (this.zoom !== 1) ctx.scale(this.zoom, this.zoom);
    ctx.translate(-w / 2, -h / 2);
  }
}
