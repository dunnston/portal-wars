/**
 * balance-probe.js — plays N AI-vs-AI rounds and reports pacing statistics.
 * Used to sanity-check round length, overtime frequency and side bias.
 *
 *   const p = await import('/tests/balance-probe.js'); console.log(await p.probe(12));
 */
import { MatchWorld, ROUND_PHASE } from '../src/systems/world.js';
import { AiController } from '../src/systems/ai.js';
import { Settings } from '../src/core/settings.js';
import { Camera } from '../src/core/camera.js';
import { ACTIONS } from '../src/config/controls.js';
import { defaultMods } from '../src/entities/player.js';

const silent = new Proxy({}, { get: () => () => {} });

function mkInput() {
  const st = {}; const pv = {};
  for (const a of ACTIONS) { st[a] = false; pv[a] = false; }
  return {
    state: st, prev: pv, synthetic: true, moveAxis: 0, aimAngle: 0,
    held: (a) => !!st[a], pressed: (a) => !!st[a] && !pv[a], released: (a) => !st[a] && !!pv[a],
    get moveX() { return this.moveAxis; },
    get aimX() { return Math.cos(this.aimAngle); },
    get aimY() { return Math.sin(this.aimAngle); },
    snapshot() { Object.assign(pv, st); },
    clear() { for (const a of ACTIONS) st[a] = false; this.moveAxis = 0; },
  };
}

export function playRound(difficulty = 2, seed = 1) {
  const s = new Settings();
  s.values.particles = false;
  s.values.screenShake = false;
  const w = new MatchWorld({
    settings: s, audio: silent, camera: new Camera(s), mode: 'local',
    mods: [defaultMods(), defaultMods()], seed,
  });
  w.phase = ROUND_PHASE.PLAYING;
  w.countdown = 0;
  const ins = [mkInput(), mkInput()];
  const ais = [new AiController(0, difficulty, seed), new AiController(1, difficulty, seed)];
  let k = 0;
  while (w.phase !== ROUND_PHASE.OVER && k < 60 * 400) {
    ins[0].snapshot(); ins[1].snapshot();
    ais[0].update(1 / 60, w, ins[0]);
    ais[1].update(1 / 60, w, ins[1]);
    w.update(1 / 60, ins);
    k++;
  }
  return {
    secs: Math.round(w.roundTime),
    overtime: w.overtime,
    winner: w.result ? w.result.winner : -2,
    portalDamage: [Math.round(w.players[0].stats.portalDamage), Math.round(w.players[1].stats.portalDamage)],
    deaths: [w.players[0].stats.deaths, w.players[1].stats.deaths],
    repairs: [w.players[0].stats.repairs, w.players[1].stats.repairs],
    platforms: [w.players[0].stats.platforms, w.players[1].stats.platforms],
    melee: [w.players[0].stats.melee, w.players[1].stats.melee],
    ults: [w.players[0].stats.ults, w.players[1].stats.ults],
  };
}

export function probe(n = 12, difficulty = 2) {
  const rounds = [];
  // Vary the seed per round, otherwise every round is byte-identical.
  for (let i = 0; i < n; i++) rounds.push(playRound(difficulty, 1000 + i * 7919));
  const secs = rounds.map((r) => r.secs).sort((a, b) => a - b);
  const wins = [0, 0, 0];
  for (const r of rounds) wins[r.winner === -1 ? 2 : r.winner]++;
  return {
    rounds: n,
    medianSecs: secs[Math.floor(n / 2)],
    minSecs: secs[0],
    maxSecs: secs[n - 1],
    overtimeRate: +(rounds.filter((r) => r.overtime).length / n).toFixed(2),
    wins: { p1: wins[0], p2: wins[1], draws: wins[2] },
    avgPortalDamage: +(rounds.reduce((a, r) => a + r.portalDamage[0] + r.portalDamage[1], 0) / n / 2).toFixed(0),
    avgDeaths: +(rounds.reduce((a, r) => a + r.deaths[0] + r.deaths[1], 0) / n / 2).toFixed(1),
    totalRepairs: rounds.reduce((a, r) => a + r.repairs[0] + r.repairs[1], 0),
    avgPlatforms: +(rounds.reduce((a, r) => a + r.platforms[0] + r.platforms[1], 0) / n / 2).toFixed(1),
    avgMelee: +(rounds.reduce((a, r) => a + r.melee[0] + r.melee[1], 0) / n / 2).toFixed(1),
    avgUlts: +(rounds.reduce((a, r) => a + r.ults[0] + r.ults[1], 0) / n / 2).toFixed(1),
    detail: rounds,
  };
}
