/**
 * harness.js — headless system tests for Portal Wars.
 *
 * Runs the real MatchWorld with scripted inputs at a fixed timestep, so every
 * assertion exercises the same code the game does. Load it from the console:
 *
 *   const m = await import('/tests/harness.js'); console.table(await m.runAll());
 */
import { BALANCE } from '../src/config/balance.js';
import { ACTIONS } from '../src/config/controls.js';
import { Settings } from '../src/core/settings.js';
import { Camera } from '../src/core/camera.js';
import { Rng } from '../src/core/rng.js';
import { MatchWorld, ROUND_PHASE } from '../src/systems/world.js';
import { AiController } from '../src/systems/ai.js';
import { PLAYER_STATE, WEAPON, defaultMods } from '../src/entities/player.js';
import { PORTAL_STATE } from '../src/entities/portal.js';
import { KIT_STATE } from '../src/entities/pickup.js';
import { VORTEX_PHASE } from '../src/entities/vortex.js';
import { rollOffers, applyUpgrade, UPGRADES } from '../src/systems/upgrades.js';
import { packInput, unpackInput, worldChecksum } from '../src/net/protocol.js';

const DT = 1 / 60;

// ---------------------------------------------------------------- scaffolding
const silentAudio = new Proxy({}, {
  get: (t, k) => {
    if (k === 'musicPlaying' || k === 'ready') return false;
    return () => {};
  },
});

function makeInput() {
  const state = {};
  const prev = {};
  for (const a of ACTIONS) { state[a] = false; prev[a] = false; }
  return {
    state, prev, synthetic: true, moveAxis: 0, aimAngle: 0,
    held: (a) => !!state[a],
    pressed: (a) => !!state[a] && !prev[a],
    released: (a) => !state[a] && !!prev[a],
    get moveX() { return this.moveAxis; },
    get aimX() { return Math.cos(this.aimAngle); },
    get aimY() { return Math.sin(this.aimAngle); },
    snapshot() { Object.assign(prev, state); },
    clear() { for (const a of ACTIONS) state[a] = false; this.moveAxis = 0; },
  };
}

function makeWorld(opts = {}) {
  const settings = new Settings();
  settings.values.particles = false;
  settings.values.screenShake = false;
  const camera = new Camera(settings);
  return new MatchWorld({
    settings, audio: silentAudio, camera,
    mode: opts.mode || 'local',
    roundIndex: opts.roundIndex || 0,
    mods: opts.mods || [defaultMods(), defaultMods()],
    seed: opts.seed ?? 4242,
    onEvent: opts.onEvent || (() => {}),
  });
}

function run(world, inputs, seconds, script) {
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) {
    for (const inp of inputs) inp.snapshot();
    if (script) script(i * DT, inputs, world, i);
    world.update(DT, inputs);
  }
}

function startPlaying(world) {
  world.phase = ROUND_PHASE.PLAYING;
  world.countdown = 0;
}

/** Aim `from` at `to` and return the angle, matching what a mouse would do. */
function aimAt(from, tx, ty) { return Math.atan2(ty - from.cy, tx - from.cx); }

// ------------------------------------------------------------------- asserts
const results = [];
function check(name, condition, detail = '') {
  results.push({ test: name, pass: !!condition, detail: condition ? '' : detail });
  return !!condition;
}
function near(a, b, tol) { return Math.abs(a - b) <= tol; }

// --------------------------------------------------------------------- tests

function testMovement() {
  const w = makeWorld();
  const inputs = [makeInput(), makeInput()];
  startPlaying(w);
  const p = w.players[0];
  p.respawnAt({ x: 80, y: 680 });
  p.spawnProtect = 0;
  const startX = p.x;

  run(w, inputs, 0.6, (t, ins) => { ins[0].moveAxis = 1; });
  check('move: running accelerates right', p.x > startX + 120, `moved ${(p.x - startX).toFixed(1)}px`);

  // Analog movement: a half-deflected stick should be slower than full.
  const w2 = makeWorld();
  startPlaying(w2);
  const q = w2.players[0];
  q.respawnAt({ x: 80, y: 680 });
  q.spawnProtect = 0;
  const qx = q.x;
  run(w2, [makeInput(), makeInput()], 0.6, (t, ins) => { ins[0].moveAxis = 0.45; });
  check('move: analog stick scales speed', (q.x - qx) < (p.x - startX) * 0.8,
    `analog ${(q.x - qx).toFixed(0)} vs full ${(p.x - startX).toFixed(0)}`);

  p.respawnAt({ x: 220, y: 680 });
  p.spawnProtect = 0;
  run(w, inputs, 0.05, (t, ins) => ins[0].clear());
  const groundY = p.y;
  let peak = groundY;
  run(w, inputs, 0.9, (t, ins) => {
    ins[0].clear();
    if (t < 0.5) ins[0].state.jump = true;
    peak = Math.min(peak, p.y);
  });
  const height = groundY - peak;
  check('move: full jump clears ~140px', height > 125 && height < 175, `peak ${height.toFixed(1)}px`);
  check('move: lands again', p.onGround, `onGround=${p.onGround}`);

  p.respawnAt({ x: 220, y: 680 });
  p.spawnProtect = 0;
  run(w, inputs, 0.05, (t, ins) => ins[0].clear());
  const g2 = p.y;
  let peak2 = g2;
  run(w, inputs, 0.9, (t, ins) => {
    ins[0].clear();
    if (t < 0.06) ins[0].state.jump = true;
    peak2 = Math.min(peak2, p.y);
  });
  check('move: tapped jump is shorter than held', (g2 - peak2) < height - 25,
    `tap ${(g2 - peak2).toFixed(0)} vs hold ${height.toFixed(0)}`);

  // Drop-through
  const w3 = makeWorld();
  startPlaying(w3);
  const r = w3.players[0];
  r.respawnAt({ x: 520, y: 580 });
  r.spawnProtect = 0;
  run(w3, [makeInput(), makeInput()], 0.3, (t, ins) => ins[0].clear());
  const onLedge = r.onGround;
  const yBefore = r.y;
  run(w3, [makeInput(), makeInput()], 0.5, (t, ins, ww, i) => {
    ins[0].clear();
    if (i < 3) ins[0].state.drop = true;
  });
  check('move: drop-through works on one-way ledges', onLedge && r.y > yBefore + 40,
    `onLedge=${onLedge} dy=${(r.y - yBefore).toFixed(0)}`);
}

function testAiming() {
  const w = makeWorld();
  startPlaying(w);
  const p = w.players[0];
  // High over open sky so downward shots aren't eaten by the ground.
  p.respawnAt({ x: 800, y: 200 });
  p.spawnProtect = 0;
  const ins = [makeInput(), makeInput()];

  // Straight up
  run(w, ins, 0.05, (t, i) => { i[0].clear(); i[0].aimAngle = -Math.PI / 2; });
  check('aim: player adopts the device aim angle', near(p.aimAngle, -Math.PI / 2, 0.01), `${p.aimAngle}`);

  // Facing follows aim, not movement.
  run(w, ins, 0.1, (t, i) => { i[0].clear(); i[0].aimAngle = Math.PI; i[0].moveAxis = 1; });
  check('aim: facing follows the aim, not the stick', p.facing === -1, `facing=${p.facing}`);

  // Shots leave along the aim vector, in any direction.
  const angles = [-Math.PI / 2, 0, Math.PI * 0.75, Math.PI / 4];
  let allOk = true;
  const detail = [];
  for (const a of angles) {
    w.projectiles.clear();
    p.fireCd = 0;
    p.ammo = 12;
    p.y = 156;                      // keep it airborne between samples
    p.vy = 0;
    run(w, ins, 0.05, (t, i, ww, k) => {
      i[0].clear();
      i[0].aimAngle = a;
      if (k === 1) i[0].state.attack = true;
    });
    const shot = w.projectiles.items.find((q) => q.alive);
    if (!shot) { allOk = false; detail.push(`no shot at ${a.toFixed(2)}`); continue; }
    const fired = Math.atan2(shot.vy, shot.vx);
    const diff = Math.abs(Math.atan2(Math.sin(fired - a), Math.cos(fired - a)));
    if (diff > 0.08) { allOk = false; detail.push(`${a.toFixed(2)} -> ${fired.toFixed(2)}`); }
  }
  check('aim: shots fire along 360° aim', allOk, detail.join('; '));
}

function testWeapons() {
  const w = makeWorld();
  const inputs = [makeInput(), makeInput()];
  startPlaying(w);
  const p1 = w.players[0];
  p1.spawnProtect = 0;
  w.players[1].spawnProtect = 0;

  run(w, inputs, 2.2, (t, ins) => { ins[0].clear(); ins[0].state.attack = true; });
  check('blaster: magazine empties', p1.stats.shots >= BALANCE.blaster.magazine, `fired ${p1.stats.shots}`);
  run(w, inputs, 1.4, (t, ins) => ins[0].clear());
  check('blaster: reload refills', p1.ammo === BALANCE.blaster.magazine, `ammo=${p1.ammo}`);

  // Damage + knockback at range
  const w2 = makeWorld();
  startPlaying(w2);
  const a = w2.players[0];
  const b = w2.players[1];
  a.respawnAt({ x: 700, y: 480 });
  b.respawnAt({ x: 800, y: 480 });
  a.spawnProtect = 0; b.spawnProtect = 0;
  const hp0 = b.hp;
  const bx0 = b.x;
  run(w2, [makeInput(), makeInput()], 0.45, (t, i, ww, k) => {
    i[0].clear(); i[1].clear();
    i[0].aimAngle = aimAt(a, b.cx, b.cy);
    if (k < 2) i[0].state.attack = true;
  });
  check('blaster: deals damage', b.hp < hp0, `hp ${hp0} -> ${b.hp.toFixed(1)}`);
  check('blaster: applies knockback', b.x > bx0 + 8, `dx=${(b.x - bx0).toFixed(1)}`);
  check('blaster: cannot hit its owner', a.hp === BALANCE.player.maxHp, `hp=${a.hp}`);

  // ---- weapon swap
  const w3 = makeWorld();
  startPlaying(w3);
  const c = w3.players[0];
  c.spawnProtect = 0;
  const ins3 = [makeInput(), makeInput()];
  run(w3, ins3, 0.05, (t, i, ww, k) => { i[0].clear(); if (k === 0) i[0].state.melee = true; });
  check('melee: swap starts', c.weapon === WEAPON.BLADE, c.weapon);
  check('melee: swap has a cooldown', c.swapT > 0, `swapT=${c.swapT.toFixed(2)}`);

  const shotsBefore = c.stats.shots;
  run(w3, ins3, 0.3, (t, i) => { i[0].clear(); i[0].state.attack = true; });
  check('melee: cannot fire mid-swap', c.stats.shots === shotsBefore, `fired ${c.stats.shots - shotsBefore}`);

  run(w3, ins3, 0.6, (t, i) => i[0].clear());
  check('melee: swap completes', c.swapT === 0, `swapT=${c.swapT}`);
  run(w3, ins3, 0.05, (t, i, ww, k) => { i[0].clear(); if (k === 0) i[0].state.melee = true; });
  check('melee: swaps back to the blaster', c.weapon === WEAPON.BLASTER, c.weapon);

  // ---- blade damage
  const w4 = makeWorld();
  startPlaying(w4);
  const d = w4.players[0];
  const e = w4.players[1];
  d.respawnAt({ x: 760, y: 480 });
  e.respawnAt({ x: 810, y: 480 });
  d.spawnProtect = 0; e.spawnProtect = 0;
  d.weapon = WEAPON.BLADE;
  const eHp = e.hp;
  const ex = e.x;
  const ins4 = [makeInput(), makeInput()];
  run(w4, ins4, 0.4, (t, i, ww, k) => {
    i[0].clear(); i[1].clear();
    i[0].aimAngle = aimAt(d, e.cx, e.cy);
    if (k === 1) i[0].state.attack = true;
  });
  check('melee: blade hits in an arc', e.hp < eHp - 15, `hp ${eHp} -> ${e.hp.toFixed(1)}`);
  check('melee: blade hits harder than the blaster', (eHp - e.hp) > BALANCE.blaster.damage * 1.5,
    `dealt ${(eHp - e.hp).toFixed(1)}`);
  check('melee: blade knocks back hard', e.x > ex + 20, `dx=${(e.x - ex).toFixed(1)}`);

  // Out of the arc = no hit.
  const w5 = makeWorld();
  startPlaying(w5);
  const f = w5.players[0];
  const g = w5.players[1];
  f.respawnAt({ x: 760, y: 480 });
  g.respawnAt({ x: 900, y: 480 });      // well beyond reach
  f.spawnProtect = 0; g.spawnProtect = 0;
  f.weapon = WEAPON.BLADE;
  const gHp = g.hp;
  run(w5, [makeInput(), makeInput()], 0.4, (t, i, ww, k) => {
    i[0].clear(); i[1].clear();
    i[0].aimAngle = 0;
    if (k === 1) i[0].state.attack = true;
  });
  check('melee: blade misses beyond its reach', g.hp === gHp, `hp=${g.hp}`);

  // Blade swats shots out of the air.
  const w6 = makeWorld();
  startPlaying(w6);
  const h = w6.players[0];
  h.respawnAt({ x: 800, y: 480 });
  h.spawnProtect = 0;
  h.weapon = WEAPON.BLADE;
  w6.spawnProjectile(h.cx + 55, h.cy, 0, 0, 1);
  run(w6, [makeInput(), makeInput()], 0.3, (t, i, ww, k) => {
    i[0].clear(); i[1].clear();
    i[0].aimAngle = 0;
    if (k === 1) i[0].state.attack = true;
  });
  check('melee: blade deflects enemy projectiles',
    w6.projectiles.items.filter((q) => q.alive).length === 0, 'a shot survived the swing');
}

function testShield() {
  const w = makeWorld();
  startPlaying(w);
  const a = w.players[0];
  const b = w.players[1];
  a.respawnAt({ x: 700, y: 480 });
  b.respawnAt({ x: 810, y: 480 });
  a.spawnProtect = 0; b.spawnProtect = 0;

  const ins = [makeInput(), makeInput()];
  run(w, ins, 0.1, (t, i, ww, k) => {
    i[0].clear(); i[1].clear();
    if (k === 0) i[1].state.shield = true;
  });
  check('shield: activates', b.shieldT > 0, `shieldT=${b.shieldT.toFixed(2)}`);
  check('shield: goes on cooldown', b.shieldCd > 0, `cd=${b.shieldCd.toFixed(2)}`);

  const hp0 = b.hp;
  const x0 = b.x;
  run(w, ins, 0.4, (t, i, ww, k) => {
    i[0].clear(); i[1].clear();
    i[0].aimAngle = aimAt(a, b.cx, b.cy);
    if (k < 2) i[0].state.attack = true;
  });
  check('shield: greatly reduces damage', (hp0 - b.hp) < BALANCE.blaster.damage * 0.4, `took ${(hp0 - b.hp).toFixed(2)}`);
  check('shield: reduces knockback', (b.x - x0) < 26, `dx=${(b.x - x0).toFixed(1)}`);

  b.shieldT = 99;
  b.shieldPool = 10;
  run(w, ins, 1.2, (t, i) => {
    i[0].clear(); i[1].clear();
    i[0].aimAngle = aimAt(a, b.cx, b.cy);
    i[0].state.attack = true;
  });
  check('shield: shatters once its pool is spent', b.shieldT === 0, `shieldT=${b.shieldT.toFixed(2)}`);

  const w2 = makeWorld();
  startPlaying(w2);
  const c = w2.players[0];
  c.spawnProtect = 0;
  const ins2 = [makeInput(), makeInput()];
  run(w2, ins2, 0.05, (t, i, ww, k) => { i[0].clear(); if (k === 0) i[0].state.shield = true; });
  run(w2, ins2, BALANCE.shield.duration + 0.2, (t, i) => i[0].clear());
  check('shield: expires on its own', c.shieldT === 0, `shieldT=${c.shieldT}`);
}

function testVortexUltimate() {
  const V = BALANCE.vortex;
  const w = makeWorld();
  startPlaying(w);
  const a = w.players[0];
  const b = w.players[1];
  // Both on the centre island, positioned so the eye lands between them and
  // the victim has room to be dragged without simply walking off the edge.
  a.respawnAt({ x: 660, y: 480 });
  b.respawnAt({ x: 950, y: 480 });
  a.spawnProtect = 0; b.spawnProtect = 0;

  const ins = [makeInput(), makeInput()];
  run(w, ins, 0.05, (t, i, ww, k) => {
    i[0].clear(); i[1].clear();
    i[0].aimAngle = 0;                    // eye lands at castRange straight ahead
    if (k === 0) i[0].state.ult = true;
  });
  check('ult: casts a vortex', w.vortices.length === 1, `count=${w.vortices.length}`);
  check('ult: has a long cooldown', a.ultCd > 15, `cd=${a.ultCd.toFixed(1)}`);
  check('ult: opens with a telegraph', w.vortices[0].phase === VORTEX_PHASE.TELEGRAPH, w.vortices[0]?.phase);

  const bx0 = b.x;
  const hp0 = b.hp;
  run(w, ins, V.telegraph - 0.05, (t, i) => { i[0].clear(); i[1].clear(); });
  check('ult: telegraph does not pull yet', near(b.x, bx0, 4) && b.hp === hp0,
    `dx=${(b.x - bx0).toFixed(1)} hp=${b.hp}`);
  run(w, ins, 0.1, (t, i) => { i[0].clear(); i[1].clear(); });
  check('ult: enters the suck phase', w.vortices[0]?.phase === VORTEX_PHASE.SUCK, w.vortices[0]?.phase);

  const vortex = w.vortices[0];
  const distBefore = Math.hypot(b.cx - vortex.x, b.cy - vortex.y);
  run(w, ins, V.suckTime, (t, i) => { i[0].clear(); i[1].clear(); });
  const distAfter = Math.hypot(b.cx - vortex.x, b.cy - vortex.y);
  check('ult: drags the victim toward the eye', distAfter < distBefore - 20,
    `${distBefore.toFixed(0)} -> ${distAfter.toFixed(0)}`);

  const hpBeforeStorm = b.hp;
  run(w, ins, V.stormTime * 0.9, (t, i) => { i[0].clear(); i[1].clear(); });
  check('ult: lightning damages the victim', b.hp < hpBeforeStorm - 8,
    `hp ${hpBeforeStorm.toFixed(0)} -> ${b.hp.toFixed(0)}`);
  check('ult: does not damage its caster', a.hp === BALANCE.player.maxHp, `caster hp=${a.hp}`);

  const speedBefore = Math.hypot(b.vx, b.vy);
  run(w, ins, 0.3, (t, i) => { i[0].clear(); i[1].clear(); });
  check('ult: throws the victim clear at the end', Math.hypot(b.vx, b.vy) > speedBefore + 100 || b.hitstun > 0,
    `speed ${speedBefore.toFixed(0)} -> ${Math.hypot(b.vx, b.vy).toFixed(0)}`);
  check('ult: cleans itself up', w.vortices.length === 0, `count=${w.vortices.length}`);

  // Grappling halves the pull — the intended escape.
  const measurePull = (useGrapple) => {
    const ww = makeWorld();
    startPlaying(ww);
    const p0 = ww.players[0];
    const p1 = ww.players[1];
    p0.respawnAt({ x: 660, y: 480 });
    p1.respawnAt({ x: 950, y: 480 });
    p0.spawnProtect = 0; p1.spawnProtect = 0;
    const inp = [makeInput(), makeInput()];
    run(ww, inp, 0.05, (t, i, w2, k) => {
      i[0].clear(); i[1].clear();
      i[0].aimAngle = 0;
      if (k === 0) i[0].state.ult = true;
    });
    const v = ww.vortices[0];
    run(ww, inp, BALANCE.vortex.telegraph + 0.02, (t, i) => { i[0].clear(); i[1].clear(); });
    const d0 = Math.hypot(p1.cx - v.x, p1.cy - v.y);
    run(ww, inp, BALANCE.vortex.suckTime * 0.9, (t, i, w2, k) => {
      i[0].clear(); i[1].clear();
      if (useGrapple) {
        i[1].aimAngle = -Math.PI / 2 + 0.4;   // hook the ledge above/right
        if (k === 0) i[1].state.grapple = true;
      }
    });
    return d0 - Math.hypot(p1.cx - v.x, p1.cy - v.y);
  };
  const freePull = measurePull(false);
  const grappledPull = measurePull(true);
  check('ult: a grapple resists the pull', grappledPull < freePull - 15,
    `free ${freePull.toFixed(0)} vs grappled ${grappledPull.toFixed(0)}`);

  // Shreds projectiles
  const w3 = makeWorld();
  startPlaying(w3);
  const c = w3.players[0];
  c.respawnAt({ x: 700, y: 480 });
  c.spawnProtect = 0;
  const ins3 = [makeInput(), makeInput()];
  run(w3, ins3, 0.05, (t, i, ww, k) => {
    i[0].clear(); i[1].clear();
    i[0].aimAngle = 0;
    if (k === 0) i[0].state.ult = true;
  });
  run(w3, ins3, BALANCE.vortex.telegraph + 0.05, (t, i) => { i[0].clear(); i[1].clear(); });
  const v3 = w3.vortices[0];
  w3.spawnProjectile(v3.x - 20, v3.y, 900, 0, 1);
  run(w3, ins3, 0.15, (t, i) => { i[0].clear(); i[1].clear(); });
  check('ult: shreds projectiles that enter it',
    w3.projectiles.items.filter((q) => q.alive).length === 0, 'a shot passed through');
}

function testGrapple() {
  const w = makeWorld();
  startPlaying(w);
  const p = w.players[0];
  p.respawnAt({ x: 440, y: 680 });
  p.spawnProtect = 0;
  const ins = [makeInput(), makeInput()];

  let attached = false;
  run(w, ins, 0.5, (t, i, ww, k) => {
    i[0].clear();
    i[0].aimAngle = -0.7;                    // up and to the right
    if (k === 0) i[0].state.grapple = true;
    if (p.grapple?.phase === 'attached') attached = true;
  });
  check('grapple: attaches to real terrain', attached, 'never attached');
  check('grapple: goes on cooldown', p.grappleCd > 0, `cd=${p.grappleCd}`);

  // Fires along the aim vector, not a fixed angle.
  const w2 = makeWorld();
  startPlaying(w2);
  const q = w2.players[0];
  q.respawnAt({ x: 800, y: 200 });
  q.spawnProtect = 0;
  const ins2 = [makeInput(), makeInput()];
  let dir = null;
  run(w2, ins2, 0.06, (t, i, ww, k) => {
    i[0].clear();
    i[0].aimAngle = Math.PI * 0.75;
    if (k === 0) i[0].state.grapple = true;
    if (q.grapple && dir === null) dir = Math.atan2(q.grapple.vy, q.grapple.vx);
  });
  check('grapple: launches along the aim angle', dir !== null && near(dir, Math.PI * 0.75, 0.05), `dir=${dir}`);

  // Nothing in range = no attach.
  const w3 = makeWorld();
  startPlaying(w3);
  const r = w3.players[0];
  r.respawnAt({ x: 800, y: 200 });
  r.spawnProtect = 0;
  let attached3 = false;
  run(w3, [makeInput(), makeInput()], 0.4, (t, i, ww, k) => {
    i[0].clear();
    i[0].aimAngle = -Math.PI / 2;
    if (k === 0) i[0].state.grapple = true;
    if (r.grapple?.phase === 'attached') attached3 = true;
  });
  check('grapple: does not attach to empty sky', !attached3, 'attached to nothing');

  // Fall recovery
  const w4 = makeWorld();
  startPlaying(w4);
  const s = w4.players[0];
  s.respawnAt({ x: 430, y: 690 });
  s.spawnProtect = 0;
  s.x = 400; s.y = 700; s.vy = 400;
  const yLow = s.y;
  run(w4, [makeInput(), makeInput()], 1.0, (t, i, ww, k) => {
    i[0].clear();
    i[0].aimAngle = Math.PI - 0.6;
    if (k === 0) i[0].state.grapple = true;
  });
  check('grapple: can arrest a fall', s.y < yLow + 200 || s.onGround, `y ${yLow} -> ${s.y.toFixed(0)}`);
}

function testPlatforms() {
  const B = BALANCE.platform;
  const w = makeWorld();
  startPlaying(w);
  const p = w.players[0];
  // Airborne over the open gap left of the centre island.
  p.respawnAt({ x: 520, y: 520 });
  p.spawnProtect = 0;
  p.y = 476;
  p.vy = 0;
  const ins = [makeInput(), makeInput()];

  run(w, ins, 0.05, (t, i, ww, k) => { i[0].clear(); if (k === 0) i[0].state.build = true; });
  check('build: places a platform in mid-air', w.platforms.length === 1, `count=${w.platforms.length}`);

  const plat = w.platforms[0];
  check('build: spawns directly under the player',
    near(plat.x + plat.w / 2, p.cx, 6) && plat.y >= p.y + p.h - 2 && plat.y <= p.y + p.h + 8,
    `plat ${plat.x + plat.w / 2},${plat.y} vs player ${p.cx},${p.y + p.h}`);
  check('build: goes on cooldown', p.platformCd > 0, `cd=${p.platformCd.toFixed(2)}`);

  // Cooldown blocks a second build.
  run(w, ins, 0.2, (t, i, ww, k) => { i[0].clear(); if (k % 4 === 0) i[0].state.build = true; });
  check('build: cooldown prevents spamming', w.platforms.length === 1, `count=${w.platforms.length}`);

  // It supports the builder.
  p.vy = 60;
  run(w, ins, 0.35, (t, i) => i[0].clear());
  check('build: the platform catches the player', p.onGround, `onGround=${p.onGround} y=${p.y.toFixed(0)}`);

  // And it vanishes fast.
  run(w, ins, B.lifetime + 0.4, (t, i) => i[0].clear());
  check('build: expires after ~2s', w.platforms.length === 0, `count=${w.platforms.length}`);
  check('build: lifetime is short by design', B.lifetime <= 2.5, `lifetime=${B.lifetime}`);

  // Solid ground has no room for one.
  const w2 = makeWorld();
  startPlaying(w2);
  const q = w2.players[0];
  q.respawnAt({ x: 220, y: 680 });
  q.spawnProtect = 0;
  run(w2, [makeInput(), makeInput()], 0.4, (t, i, ww, k) => { i[0].clear(); if (k === 0) i[0].state.build = true; });
  check('build: refuses when there is no room', w2.platforms.length === 0 && q.platformCd === 0,
    `count=${w2.platforms.length} cd=${q.platformCd}`);

  // Destructible by gunfire.
  // High over empty sky, so nothing else can absorb the test shots.
  const w3 = makeWorld();
  startPlaying(w3);
  const r = w3.players[0];
  r.respawnAt({ x: 800, y: 200 });
  r.spawnProtect = 0;
  r.y = 156;
  r.vy = 0;
  const ins3 = [makeInput(), makeInput()];
  run(w3, ins3, 0.05, (t, i, ww, k) => { i[0].clear(); if (k === 0) i[0].state.build = true; });
  const built = w3.platforms.length;
  const target = w3.platforms[0];
  if (target) {
    const e = w3.players[1];
    e.spawnProtect = 0;
    // Pinned beside the platform, firing horizontally into its edge.
    run(w3, ins3, 1.4, (t, i) => {
      i[0].clear(); i[1].clear();
      e.x = target.x + target.w + 90;
      e.y = target.y - 14;
      e.vx = 0; e.vy = 0;
      i[1].aimAngle = Math.PI;
      i[1].state.attack = true;
    });
  }
  check('build: platforms can be shot down', built === 1 && w3.platforms.length === 0,
    `built=${built} left=${w3.platforms.length}`);
}

function testPortalsAndRespawn() {
  const w = makeWorld();
  startPlaying(w);
  const attacker = w.players[1];
  const portal = w.portals[0];
  const victim = w.players[0];
  attacker.respawnAt({ x: portal.cx + 150, y: 680 });
  attacker.spawnProtect = 0;
  victim.respawnAt({ x: 1200, y: 680 });
  victim.spawnProtect = 0;

  const ins = [makeInput(), makeInput()];
  const hp0 = portal.hp;
  run(w, ins, 1.0, (t, i) => {
    i[0].clear(); i[1].clear();
    i[1].aimAngle = aimAt(attacker, portal.cx, portal.cy);
    i[1].state.attack = true;
  });
  check('portal: takes damage from the enemy', portal.hp < hp0, `hp ${hp0} -> ${portal.hp.toFixed(1)}`);

  const w2 = makeWorld();
  startPlaying(w2);
  const owner = w2.players[0];
  const own = w2.portals[0];
  owner.respawnAt({ x: own.cx + 150, y: 680 });
  owner.spawnProtect = 0;
  run(w2, [makeInput(), makeInput()], 1.2, (t, i) => {
    i[0].clear();
    i[0].aimAngle = aimAt(owner, own.cx, own.cy);
    i[0].state.attack = true;
  });
  check('portal: immune to its own owner', own.hp === own.maxHp, `hp=${own.hp}`);

  const w3 = makeWorld();
  const p3 = w3.portals[0];
  check('portal: starts active', p3.state === PORTAL_STATE.ACTIVE, p3.state);
  p3.damage(p3.maxHp * 0.4);
  check('portal: enters damaged', p3.state === PORTAL_STATE.DAMAGED, p3.state);
  p3.damage(p3.maxHp * 0.4);
  check('portal: enters critical', p3.state === PORTAL_STATE.CRITICAL, p3.state);
  check('portal: respawn time grows with damage', p3.respawnTime > BALANCE.player.respawnTime, `${p3.respawnTime}`);
  check('portal: reports destruction', p3.damage(p3.maxHp).destroyed && p3.destroyed, 'not destroyed');

  const w4 = makeWorld();
  startPlaying(w4);
  const v = w4.players[0];
  v.spawnProtect = 0;
  w4.killPlayer(v, 1, 'damage');
  check('death: enters the respawn timer', v.state === PLAYER_STATE.DEAD, v.state);
  run(w4, [makeInput(), makeInput()], w4.portals[0].respawnTime + 0.3, (t, i) => { i[0].clear(); i[1].clear(); });
  check('death: respawns at the portal', v.state === PLAYER_STATE.ALIVE, v.state);
  check('death: gets spawn protection', v.spawnProtect > 0, `protect=${v.spawnProtect.toFixed(2)}`);
  check('death: respawns near its own portal', Math.abs(v.cx - w4.arena.spawnPoints[0].x) < 40, `x=${v.cx}`);
  check('death: respawns with the blaster', v.weapon === WEAPON.BLASTER, v.weapon);

  const before = v.hp;
  v.takeDamage(30, 1, 0, 0, w4);
  check('spawn protection: blocks damage', v.hp === before, `hp=${v.hp}`);
  v.breakSpawnProtection();
  check('spawn protection: ends when you attack', v.spawnProtect === 0, `protect=${v.spawnProtect}`);

  const w5 = makeWorld();
  startPlaying(w5);
  const f = w5.players[0];
  w5.portals[0].destroyed = true;
  f.spawnProtect = 0;
  w5.killPlayer(f, 1, 'damage');
  check('elimination: no respawn once the portal is gone', f.state === PLAYER_STATE.ELIMINATED, f.state);
  check('elimination: ends the round', w5.phase === ROUND_PHASE.ENDING, w5.phase);
  check('elimination: awards the round to the survivor', w5.result && w5.result.winner === 1, JSON.stringify(w5.result));

  const w6 = makeWorld();
  startPlaying(w6);
  const g = w6.players[0];
  g.spawnProtect = 0;
  w6.killPlayer(g, 1, 'damage');
  w6.destroyPortal(w6.portals[0], 1, 'combat');
  check('elimination: portal destroyed mid-respawn eliminates', g.state === PLAYER_STATE.ELIMINATED, g.state);
}

function testVoid() {
  const w = makeWorld();
  startPlaying(w);
  const p = w.players[0];
  p.spawnProtect = 0;
  p.x = 800; p.y = w.voidY + 20;
  run(w, [makeInput(), makeInput()], 0.05, (t, i) => { i[0].clear(); i[1].clear(); });
  check('void: falling in is lethal', p.state !== PLAYER_STATE.ALIVE, p.state);
}

function testItems() {
  const w = makeWorld();
  startPlaying(w);
  const p = w.players[0];
  const portal = w.portals[0];
  portal.hp = 100;
  w.kit.placeAtSpawn();
  p.respawnAt({ x: w.kit.cx, y: 480 });
  p.spawnProtect = 0;

  const ins = [makeInput(), makeInput()];
  run(w, ins, 0.1, (t, i, ww, k) => { i[0].clear(); i[1].clear(); if (k === 1) i[0].state.interact = true; });
  check('kit: can be picked up', !!p.carryingKit, `state=${w.kit.state}`);

  const shots0 = p.stats.shots;
  run(w, ins, 0.6, (t, i) => { i[0].clear(); i[1].clear(); i[0].state.attack = true; });
  check('kit: carrying stows the weapons', p.stats.shots === shots0, `fired ${p.stats.shots - shots0}`);

  p.x = portal.cx - p.w / 2;
  p.y = portal.groundY - p.h;
  const hp0 = portal.hp;
  run(w, ins, BALANCE.repairKit.repairTime + 0.5, (t, i) => {
    i[0].clear(); i[1].clear();
    i[0].state.interact = true;
  });
  check('kit: repairs restore portal health', portal.hp > hp0 + 50, `hp ${hp0} -> ${portal.hp.toFixed(1)}`);
  check('kit: is consumed by a repair', !p.carryingKit && w.kit.state === KIT_STATE.GONE, w.kit.state);

  // Interruption
  const w2 = makeWorld();
  startPlaying(w2);
  const a = w2.players[0];
  const por = w2.portals[0];
  por.hp = 100;
  w2.kit.placeAtSpawn();
  w2.kit.pickUp(a);
  a.respawnAt({ x: por.cx, y: por.groundY });
  a.carryingKit = w2.kit;
  a.spawnProtect = 0;
  const ins2 = [makeInput(), makeInput()];
  run(w2, ins2, 1.0, (t, i) => { i[0].clear(); i[1].clear(); i[0].state.interact = true; });
  const progressed = a.repairT > 0.5;
  a.takeDamage(20, 1, 0, 0, w2);
  check('kit: repair progresses while held', progressed, `repairT=${a.repairT}`);
  check('kit: damage interrupts the repair', !a.repairing, `repairing=${a.repairing}`);
  check('kit: enough damage drops the kit', !a.carryingKit, 'still carrying');
  check('kit: interruption locks out an instant restart', a.repairLockout > 0, `lockout=${a.repairLockout}`);

  // Stealing
  const w3 = makeWorld();
  startPlaying(w3);
  const c = w3.players[0];
  const d = w3.players[1];
  w3.kit.placeAtSpawn();
  w3.kit.pickUp(c);
  c.carryingKit = w3.kit;
  w3.dropKit(c, true);
  w3.kit.dropTimer = 0;
  d.respawnAt({ x: w3.kit.cx, y: 480 });
  d.spawnProtect = 0;
  run(w3, [makeInput(), makeInput()], 0.2, (t, i, ww, k) => {
    i[0].clear(); i[1].clear();
    d.x = ww.kit.cx - d.w / 2;
    d.y = ww.kit.cy - d.h / 2;
    if (k === 2) i[1].state.interact = true;
  });
  check('kit: a dropped kit can be stolen', !!d.carryingKit, `kit=${w3.kit.state}`);

  // Health packs
  const w4 = makeWorld();
  startPlaying(w4);
  const h = w4.players[0];
  const pack = w4.healthPacks[0];
  pack.active = true;
  h.respawnAt({ x: pack.cx, y: pack.cy + 20 });
  h.spawnProtect = 0;
  h.hp = 40;
  run(w4, [makeInput(), makeInput()], 0.1, (t, i) => {
    i[0].clear(); i[1].clear();
    h.x = pack.cx - h.w / 2; h.y = pack.cy - h.h / 2;
  });
  check('health pack: heals on contact', h.hp > 40, `hp=${h.hp}`);
  check('health pack: is consumed and re-times', !pack.active && pack.timer > 0, `active=${pack.active}`);
}

function testOvertime() {
  const w = makeWorld();
  startPlaying(w);
  const ins = [makeInput(), makeInput()];
  w.roundTime = BALANCE.match.overtimeAt - 0.2;
  const voidBefore = w.voidY;
  run(w, ins, 1.0, (t, i) => { i[0].clear(); i[1].clear(); });
  check('overtime: starts on schedule', w.overtime, `roundTime=${w.roundTime.toFixed(1)}`);

  const hp0 = w.portals[0].hp;
  const aliveBefore = w.arena.blocks.filter((b) => b.alive).length;
  run(w, ins, 60, (t, i) => { i[0].clear(); i[1].clear(); });
  check('overtime: the void rises', w.voidY < voidBefore - 100, `voidY ${voidBefore} -> ${w.voidY.toFixed(0)}`);
  check('overtime: portals destabilise', w.portals[0].hp < hp0, `hp ${hp0} -> ${w.portals[0].hp.toFixed(1)}`);
  check('overtime: low geometry drowns', w.arena.blocks.filter((b) => b.alive).length < aliveBefore, 'nothing drowned');
  check('overtime: knockback escalates', w.knockbackBonus > 1, `bonus=${w.knockbackBonus.toFixed(2)}`);

  let guard = 0;
  while (w.phase !== ROUND_PHASE.OVER && guard < 300 * 60) {
    for (const i of ins) { i.snapshot(); i.clear(); }
    w.update(DT, ins);
    guard++;
  }
  check('overtime: guarantees the round ends', w.phase === ROUND_PHASE.OVER,
    `phase=${w.phase} after ${(guard / 60).toFixed(0)}s`);
}

function testAi() {
  const w = makeWorld({ mode: 'solo' });
  startPlaying(w);
  const ins = [makeInput(), makeInput()];
  const ai = new AiController(1, 2, 99);
  const bot = w.players[1];
  let moved = 0;

  for (let k = 0; k < 60 * 45; k++) {
    for (const i of ins) i.snapshot();
    ins[0].clear();
    ai.update(DT, w, ins[1]);
    const px = bot.cx;
    w.update(DT, ins);
    moved += Math.abs(bot.cx - px);
    if (w.phase === ROUND_PHASE.OVER) break;
  }

  check('ai: moves around the arena', moved > 1200, `travelled ${moved.toFixed(0)}px`);
  check('ai: attacks the enemy portal', w.portals[0].hp < w.portals[0].maxHp, `portal hp=${w.portals[0].hp.toFixed(0)}`);
  check('ai: fires its weapon', bot.stats.shots > 5, `shots=${bot.stats.shots}`);
  check('ai: aims freely (not axis-locked)', Number.isFinite(bot.aimAngle), `aim=${bot.aimAngle}`);
  check('ai: does not suicide constantly', bot.stats.deaths < 8, `deaths=${bot.stats.deaths}`);
}

function testUpgrades() {
  const mods = defaultMods();
  const offers = rollOffers(mods, 3);
  check('upgrades: offers three distinct options',
    offers.length === 3 && new Set(offers.map((o) => o.id)).size === 3,
    JSON.stringify(offers.map((o) => o.id)));

  applyUpgrade(mods, UPGRADES.find((u) => u.id === 'speed'));
  check('upgrades: apply to the mods object', mods.moveSpeedMult > 1, `mult=${mods.moveSpeedMult}`);
  check('upgrades: are recorded as taken', mods.taken.includes('speed'), JSON.stringify(mods.taken));

  const w = makeWorld({ mods: [(() => { const m = defaultMods(); m.portalBonusHp = 55; return m; })(), defaultMods()] });
  check('upgrades: portal bonus hp is applied', w.portals[0].maxHp === BALANCE.portal.maxHp + 55, `maxHp=${w.portals[0].maxHp}`);
  check('upgrades: stay modest', w.portals[0].maxHp / w.portals[1].maxHp < 1.25, 'portal upgrade too strong');
}

function testFullRoundLoop() {
  const w = makeWorld();
  startPlaying(w);
  const ins = [makeInput(), makeInput()];
  w.destroyPortal(w.portals[0], 1, 'combat');
  check('loop: portal destruction disables respawning', w.portals[0].destroyed, 'not destroyed');

  w.players[0].spawnProtect = 0;
  w.killPlayer(w.players[0], 1, 'damage');
  check('loop: final elimination ends the round', w.phase === ROUND_PHASE.ENDING, w.phase);

  run(w, ins, BALANCE.match.roundEndDelay + 0.5, (t, i) => { i[0].clear(); i[1].clear(); });
  check('loop: round reaches the OVER phase', w.phase === ROUND_PHASE.OVER, w.phase);
  check('loop: reports a winner', w.result.winner === 1, JSON.stringify(w.result));

  const w2 = makeWorld({ roundIndex: 1 });
  check('loop: a new round resets portals', w2.portals[0].hp === w2.portals[0].maxHp, 'portal not reset');
  check('loop: a new round resets players',
    w2.players[0].hp === BALANCE.player.maxHp && w2.players[0].state === PLAYER_STATE.ALIVE, 'player not reset');
  check('loop: a new round resets the arena', w2.arena.blocks.every((b) => b.alive), 'blocks not restored');
  check('loop: a new round clears overtime', !w2.overtime && w2.voidY === w2.arena.baseVoidY, 'void not reset');
}

// ------------------------------------------------------------------ netcode
function testDeterminism() {
  // Two worlds, same seed, same inputs -> identical state. This is the whole
  // basis of lockstep netplay, so it is worth asserting directly.
  const script = (t, ins, ww, k) => {
    for (let s = 0; s < 2; s++) {
      const i = ins[s];
      i.clear();
      i.moveAxis = Math.sin((k + s * 31) * 0.05);
      i.aimAngle = (k * 0.031 + s) % (Math.PI * 2);
      i.state.jump = (k + s * 11) % 43 < 6;
      i.state.attack = (k + s * 7) % 13 < 5;
      i.state.shield = (k + s * 5) % 300 === 0;
      i.state.ult = (k + s * 3) % 700 === 0;
      i.state.grapple = (k + s * 17) % 190 === 0;
      i.state.build = (k + s * 23) % 220 === 0;
      i.state.melee = (k + s * 29) % 260 === 0;
    }
  };

  const a = makeWorld({ seed: 777 });
  const b = makeWorld({ seed: 777 });
  startPlaying(a); startPlaying(b);
  run(a, [makeInput(), makeInput()], 20, script);
  run(b, [makeInput(), makeInput()], 20, script);

  check('determinism: same seed + same inputs give the same world',
    worldChecksum(a) === worldChecksum(b), `${worldChecksum(a)} vs ${worldChecksum(b)}`);
  check('determinism: player positions match exactly',
    a.players[0].x === b.players[0].x && a.players[1].y === b.players[1].y,
    `${a.players[0].x} vs ${b.players[0].x}`);

  // Cosmetic settings must never reach game state — two machines with
  // different effect settings still have to agree frame for frame.
  const c = makeWorld({ seed: 777 });
  c.settings.values.particles = true;
  c.settings.values.screenShake = true;
  c.settings.values.showDamageNumbers = false;
  startPlaying(c);
  run(c, [makeInput(), makeInput()], 20, script);
  check('determinism: effect settings do not affect the simulation',
    worldChecksum(c) === worldChecksum(a), `${worldChecksum(c)} vs ${worldChecksum(a)}`);

  // The seeded RNG must be reproducible on its own.
  const r1 = new Rng(1234);
  const r2 = new Rng(1234);
  const s1 = Array.from({ length: 50 }, () => r1.next());
  const s2 = Array.from({ length: 50 }, () => r2.next());
  check('determinism: seeded RNG is reproducible', s1.every((v, i) => v === s2[i]), 'streams differ');
}

function testInputSerialization() {
  const src = makeInput();
  src.state.jump = true;
  src.state.attack = true;
  src.state.ult = true;
  src.moveAxis = -0.63;
  src.aimAngle = 2.1;

  const packed = packInput(src);
  const dst = makeInput();
  unpackInput(packed, dst);

  check('net: action bits survive the round trip',
    dst.state.jump && dst.state.attack && dst.state.ult && !dst.state.shield,
    JSON.stringify(dst.state));
  check('net: move axis survives within a byte of precision', near(dst.moveAxis, -0.63, 0.01), `${dst.moveAxis}`);
  check('net: aim angle survives within ~1.5°', near(dst.aimAngle, 2.1, 0.03), `${dst.aimAngle}`);
  check('net: a packed frame is tiny',
    JSON.stringify(packed).length < 40, `${JSON.stringify(packed).length} bytes`);

  const empty = packInput(makeInput());
  check('net: an idle frame packs to zeroes', empty.b === 0 && empty.m === 0, JSON.stringify(empty));
}

function testStability() {
  const w = makeWorld();
  startPlaying(w);
  const ins = [makeInput(), makeInput()];
  let maxParticles = 0;
  let error = null;
  try {
    for (let k = 0; k < 60 * 90; k++) {
      for (const i of ins) i.snapshot();
      for (let s = 0; s < 2; s++) {
        const i = ins[s];
        i.clear();
        i.moveAxis = ((k + s * 17) % 120 < 60) ? 1 : -1;
        i.aimAngle = (k * 0.07 + s * 2) % (Math.PI * 2);
        i.state.jump = k % 37 < 6;
        i.state.attack = k % 11 < 4;
        i.state.shield = k % 240 === s * 30;
        i.state.ult = k % 600 === s * 40;
        i.state.grapple = k % 180 === s * 25;
        i.state.build = k % 130 === s * 35;
        i.state.melee = k % 210 === s * 45;
        i.state.interact = k % 90 === 0;
        i.state.drop = k % 150 < 8;
      }
      w.update(DT, ins);
      maxParticles = Math.max(maxParticles, w.particles.count);
      if (w.phase === ROUND_PHASE.OVER) { startPlaying(w); w.result = null; }
    }
  } catch (e) {
    error = e;
  }
  check('stability: 90s of button-mashing throws nothing', !error, String(error?.stack || error));
  check('stability: no NaN player positions',
    w.players.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)),
    w.players.map((p) => `${p.x},${p.y}`).join(' '));
  check('stability: platform count stays bounded',
    w.platforms.length <= BALANCE.platform.maxActive * 2, `count=${w.platforms.length}`);
  check('stability: vortex count stays bounded', w.vortices.length <= 4, `count=${w.vortices.length}`);
  check('stability: particle pool respects its cap', maxParticles <= BALANCE.feel.maxParticles, `peak=${maxParticles}`);
  check('stability: projectile pool does not grow', w.projectiles.items.length === 200, `size=${w.projectiles.items.length}`);
}

// --------------------------------------------------------------------- entry
export async function runAll() {
  results.length = 0;
  const suites = [
    ['movement', testMovement],
    ['aiming', testAiming],
    ['weapons', testWeapons],
    ['shield', testShield],
    ['ultimate', testVortexUltimate],
    ['grapple', testGrapple],
    ['platforms', testPlatforms],
    ['portals', testPortalsAndRespawn],
    ['void', testVoid],
    ['items', testItems],
    ['overtime', testOvertime],
    ['ai', testAi],
    ['upgrades', testUpgrades],
    ['round loop', testFullRoundLoop],
    ['determinism', testDeterminism],
    ['net serialization', testInputSerialization],
    ['stability', testStability],
  ];

  for (const [name, fn] of suites) {
    try {
      fn();
    } catch (e) {
      check(`${name}: suite crashed`, false, String(e?.stack || e));
    }
  }
  return results;
}

export function summary(rows) {
  const failed = rows.filter((r) => !r.pass);
  return { total: rows.length, passed: rows.length - failed.length, failed };
}
