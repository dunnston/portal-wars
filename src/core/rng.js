/**
 * rng.js — seeded pseudo-random numbers.
 *
 * Anything that affects the simulation MUST draw from a seeded `Rng` so two
 * machines running the same inputs produce the same match. Purely cosmetic
 * randomness (particles, cloud drift, portal crack shapes) may keep using
 * `Math.random` — it never feeds back into game state.
 *
 * mulberry32: tiny, fast, and good enough for gameplay jitter.
 */
export class Rng {
  constructor(seed = 1) {
    this.seed(seed);
  }

  seed(s) {
    this.s = (s >>> 0) || 0x9e3779b9;
    this.calls = 0;
    return this;
  }

  next() {
    this.calls++;
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  range(a = 1, b) {
    if (b === undefined) { b = a; a = 0; }
    return a + this.next() * (b - a);
  }

  int(a, b) { return Math.floor(this.range(a, b + 1)); }
  chance(p) { return this.next() < p; }
  pick(arr) { return arr[Math.floor(this.next() * arr.length)]; }
  sign() { return this.next() < 0.5 ? -1 : 1; }

  /** Derive an independent stream (e.g. per-AI) from this one. */
  fork(salt = 0) {
    return new Rng((this.s ^ (Math.imul(salt + 1, 0x85ebca6b))) >>> 0);
  }
}

/** A shared instance for menus and anything outside the simulation. */
export const uiRng = new Rng(Date.now() & 0xffffffff);

export function randomSeed() {
  return (Math.floor(Math.random() * 0xffffffff) ^ (Date.now() & 0xffffffff)) >>> 0;
}
