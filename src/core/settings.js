const KEY = 'portalwars.settings.v1';

const DEFAULTS = {
  masterVolume: 0.75,
  musicVolume: 0.5,
  sfxVolume: 0.85,
  screenShake: true,
  particles: true,          // "extra effects"
  showDamageNumbers: true,
  aiDifficulty: 1,          // 0 easy, 1 normal, 2 hard
  upgradesEnabled: true,    // between-round upgrade picks
};

function sanitize(raw) {
  const out = { ...DEFAULTS };
  if (!raw || typeof raw !== 'object') return out;
  for (const k of Object.keys(DEFAULTS)) {
    const v = raw[k];
    if (v === undefined || v === null) continue;
    if (typeof DEFAULTS[k] === 'boolean') out[k] = !!v;
    else if (typeof DEFAULTS[k] === 'number' && Number.isFinite(Number(v))) {
      out[k] = Math.max(0, Math.min(k === 'aiDifficulty' ? 2 : 1, Number(v)));
    }
  }
  return out;
}

export class Settings {
  constructor() {
    this.values = { ...DEFAULTS };
    this.load();
  }

  load() {
    try {
      const raw = localStorage.getItem(KEY);
      this.values = sanitize(raw ? JSON.parse(raw) : null);
    } catch {
      // Private-browsing / storage disabled — fall back to defaults silently.
      this.values = { ...DEFAULTS };
    }
  }

  save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.values));
    } catch { /* non-fatal */ }
  }

  get(k) { return this.values[k]; }

  set(k, v) {
    if (!(k in DEFAULTS)) return;
    this.values[k] = typeof DEFAULTS[k] === 'boolean' ? !!v : v;
    this.save();
  }

  toggle(k) { this.set(k, !this.values[k]); return this.values[k]; }

  nudge(k, delta, min = 0, max = 1) {
    const v = Math.max(min, Math.min(max, Math.round((this.values[k] + delta) * 100) / 100));
    this.set(k, v);
    return v;
  }

  resetAll() {
    this.values = { ...DEFAULTS };
    this.save();
  }
}

export const AI_DIFFICULTY_NAMES = ['Rookie', 'Standard', 'Ruthless'];
