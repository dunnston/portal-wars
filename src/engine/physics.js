import { segmentRect } from '../core/util.js';

/**
 * Axis-separated AABB movement.
 *
 * Solid colliders block from every direction. One-way colliders only stop a
 * body that is falling and whose feet were above the surface at the start of
 * the step — which is what makes "jump up through, drop down out of" work.
 */

const SKIN = 0.01;
const ONEWAY_TOLERANCE = 4;   // px of forgiveness on landing

export function moveBody(body, colliders, dt, opts = {}) {
  const res = {
    hitLeft: false, hitRight: false, hitCeiling: false, grounded: false,
    ground: null, landedSpeed: 0,
  };

  const dropping = (body.dropTimer || 0) > 0;
  const wasFalling = body.vy;

  // ------------------------------------------------------------------ X axis
  body.x += body.vx * dt;
  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    if (c.oneWay) continue;                 // one-ways never block horizontally
    if (!overlap(body, c)) continue;
    if (body.vx > 0) {
      body.x = c.x - body.w - SKIN;
      res.hitRight = true;
    } else if (body.vx < 0) {
      body.x = c.x + c.w + SKIN;
      res.hitLeft = true;
    } else {
      // Pushed into geometry with no velocity (e.g. by wind) — eject the short way.
      const fromLeft = (body.x + body.w) - c.x;
      const fromRight = (c.x + c.w) - body.x;
      if (fromLeft < fromRight) { body.x = c.x - body.w - SKIN; res.hitRight = true; }
      else { body.x = c.x + c.w + SKIN; res.hitLeft = true; }
    }
    if (res.hitLeft || res.hitRight) body.vx = 0;
  }

  // ------------------------------------------------------------------ Y axis
  const prevBottom = body.y + body.h;
  body.y += body.vy * dt;

  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    if (!overlap(body, c)) continue;

    if (c.oneWay) {
      if (body.vy < 0) continue;                          // rising through
      if (dropping && !c.neverDrop) continue;             // deliberately dropping
      if (prevBottom > c.y + ONEWAY_TOLERANCE) continue;  // came from the side/below
      body.y = c.y - body.h - SKIN;
      res.grounded = true;
      res.ground = c;
      res.landedSpeed = Math.max(res.landedSpeed, wasFalling);
      body.vy = 0;
    } else {
      if (body.vy > 0) {
        body.y = c.y - body.h - SKIN;
        res.grounded = true;
        res.ground = c;
        res.landedSpeed = Math.max(res.landedSpeed, wasFalling);
        body.vy = 0;
      } else if (body.vy < 0) {
        body.y = c.y + c.h + SKIN;
        res.hitCeiling = true;
        body.vy = 0;
      }
    }
  }

  // Standing still on a one-way: vy is 0 so the sweep above cannot detect it.
  // A tiny downward probe keeps `grounded` stable frame to frame.
  if (!res.grounded && body.vy >= 0) {
    const probe = { x: body.x, y: body.y + 1.5, w: body.w, h: body.h };
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (!overlap(probe, c)) continue;
      if (c.oneWay) {
        if (dropping && !c.neverDrop) continue;
        if (prevBottom > c.y + ONEWAY_TOLERANCE) continue;
      }
      res.grounded = true;
      res.ground = c;
      break;
    }
  }

  if (opts.carryGroundVelocity && res.ground && res.ground.vx) {
    body.x += res.ground.vx * dt;
  }

  return res;
}

export function overlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

/**
 * Sweep a point (projectile / grapple hook) against colliders.
 * Returns the nearest hit: { t, collider, x, y, normal } or null.
 */
export function raycast(x1, y1, x2, y2, colliders, filter) {
  let best = null;
  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    if (filter && !filter(c)) continue;
    const t = segmentRect(x1, y1, x2, y2, c);
    if (t < 0 || t > 1) continue;
    if (!best || t < best.t) {
      const hx = x1 + (x2 - x1) * t;
      const hy = y1 + (y2 - y1) * t;
      best = { t, collider: c, x: hx, y: hy, normal: surfaceNormal(hx, hy, c) };
    }
  }
  return best;
}

function surfaceNormal(x, y, c) {
  const dl = Math.abs(x - c.x);
  const dr = Math.abs(x - (c.x + c.w));
  const dt = Math.abs(y - c.y);
  const db = Math.abs(y - (c.y + c.h));
  const m = Math.min(dl, dr, dt, db);
  if (m === dt) return { x: 0, y: -1 };
  if (m === db) return { x: 0, y: 1 };
  if (m === dl) return { x: -1, y: 0 };
  return { x: 1, y: 0 };
}

/** Is a rect free of every collider in the list? */
export function isClear(rect, colliders) {
  for (let i = 0; i < colliders.length; i++) {
    if (overlap(rect, colliders[i])) return false;
  }
  return true;
}
