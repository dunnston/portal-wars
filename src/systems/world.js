import { BALANCE, ARENA_W, ARENA_H } from '../config/balance.js';
import { TEAMS, PALETTE } from '../config/theme.js';
import { createArena, collectColliders } from '../world/arena.js';
import { drawSky, drawBackdrop, drawBlocks } from '../world/render.js';
import { Player, PLAYER_STATE, WEAPON, defaultMods } from '../entities/player.js';
import { Portal } from '../entities/portal.js';
import { ProjectilePool } from '../entities/projectile.js';
import { TempPlatform } from '../entities/tempPlatform.js';
import { Vortex, VORTEX_PHASE } from '../entities/vortex.js';
import { RepairKit, HealthPack, KIT_STATE, drawVoidHaze } from '../entities/pickup.js';
import { ParticleSystem } from '../engine/particles.js';
import { isClear, overlap } from '../engine/physics.js';
import { segmentRect, clamp, sampleCurve, rand, TAU, dist, sign } from '../core/util.js';
import { Rng } from '../core/rng.js';
import { hexA, text, roundRect } from '../engine/draw.js';

export const ROUND_PHASE = { COUNTDOWN: 'countdown', PLAYING: 'playing', ENDING: 'ending', OVER: 'over' };

/**
 * MatchWorld — one round of Portal Wars.
 *
 * Owns every live entity and is the single object player code calls back into
 * (`world.spawnProjectile`, `world.killPlayer`, …). A new instance is built per
 * round, which is what makes "reset the map" and rematches trivially clean:
 * throw the old world away.
 *
 * Determinism: every simulation-affecting random draw goes through `this.rng`,
 * seeded per round. Cosmetic randomness (particles, decor, crack shapes) still
 * uses `Math.random` because it never feeds back into state — that keeps
 * lockstep netplay in sync even if two machines run different effect settings.
 */
export class MatchWorld {
  constructor(opts) {
    this.settings = opts.settings;
    this.audio = opts.audio;
    this.camera = opts.camera;
    this.mode = opts.mode || 'local';
    this.roundIndex = opts.roundIndex || 0;
    this.onEvent = opts.onEvent || (() => {});
    this.seed = (opts.seed ?? 12345) >>> 0;
    this.rng = new Rng(this.seed ^ (this.roundIndex * 0x9e3779b9));

    this.arena = createArena();
    this.particles = new ParticleSystem(this.settings);
    this.projectiles = new ProjectilePool(200);
    this.platforms = [];
    this.vortices = [];

    const mods = opts.mods || [defaultMods(), defaultMods()];
    this.players = [new Player(0, mods[0]), new Player(1, mods[1])];
    this.portals = [
      new Portal(0, this.arena.portalSpots[0], mods[0].portalBonusHp),
      new Portal(1, this.arena.portalSpots[1], mods[1].portalBonusHp),
    ];
    for (let i = 0; i < 2; i++) this.players[i].reset(this.arena.spawnPoints[i]);

    this.kit = new RepairKit(this.arena.kitSpawn);
    this.kit.state = KIT_STATE.GONE;
    this.kitTimer = BALANCE.repairKit.firstSpawnDelay;

    this.healthPacks = this.arena.healthSpots.map(
      (s, i) => new HealthPack(s, BALANCE.healthPack.firstSpawnDelay + i * 4),
    );

    this.time = 0;
    this.roundTime = 0;
    this.frame = 0;
    this.phase = ROUND_PHASE.COUNTDOWN;
    this.countdown = BALANCE.match.countdown;
    this.lastCountdownBeep = 99;

    this.overtime = false;
    this.overtimeT = 0;
    this.overtimeWarned = false;
    this.voidY = this.arena.baseVoidY;

    this.result = null;
    this.endTimer = 0;
    this.timeScale = 1;
    this.slowMoT = 0;
    this.hitStop = 0;

    this.colliders = collectColliders(this.arena, this.platforms);
    this.banner = null;
  }

  // ------------------------------------------------------------- accessors
  portalOf(player) { return this.portals[player.index]; }
  enemyOf(player) { return this.players[1 - player.index]; }
  enemyPortalOf(player) { return this.portals[1 - player.index]; }

  get knockbackBonus() {
    if (!this.overtime) return 1;
    const k = clamp(this.overtimeT / BALANCE.overtime.instabilityRampTime, 0, 1);
    return 1 + BALANCE.knockback.overtimeBonusMax * k;
  }

  get overtimeK() {
    if (!this.overtime) return 0;
    return clamp(this.overtimeT / 60, 0, 1);
  }

  showBanner(str, sub, color, duration = 2.6) {
    this.banner = { text: str, sub, color, t: duration, max: duration };
  }

  // ------------------------------------------------------------------ update
  update(dt, inputs) {
    this.frame++;

    if (this.hitStop > 0) {
      this.hitStop -= dt;
      this.camera.update(dt);
      return;
    }

    if (this.slowMoT > 0) {
      this.slowMoT -= dt;
      this.timeScale += (BALANCE.match.slowMoScale - this.timeScale) * Math.min(1, dt * 14);
    } else {
      this.timeScale += (1 - this.timeScale) * Math.min(1, dt * 3);
    }
    const sdt = dt * this.timeScale;

    this.time += sdt;
    if (this.banner) {
      this.banner.t -= dt;
      if (this.banner.t <= 0) this.banner = null;
    }

    if (this.phase === ROUND_PHASE.COUNTDOWN) {
      this.countdown -= dt;
      const whole = Math.ceil(this.countdown);
      if (whole < this.lastCountdownBeep && whole >= 0) {
        this.lastCountdownBeep = whole;
        this.audio.play('countdown', { final: whole === 0 });
      }
      if (this.countdown <= 0) {
        this.phase = ROUND_PHASE.PLAYING;
        this.showBanner('FIGHT', null, '#ffffff', 1.1);
      }
      this.updateCosmetic(sdt);
      return;
    }

    if (this.phase === ROUND_PHASE.PLAYING) {
      this.roundTime += sdt;
      this.updateOvertime(sdt);
    }

    this.colliders = collectColliders(this.arena, this.platforms);

    for (let i = 0; i < 2; i++) {
      const p = this.players[i];
      p.update(sdt, inputs[i], this);
      if (p.readyPings && p.readyPings.length) this.audio.play('cooldownReady');
    }

    this.updateProjectiles(sdt);
    this.updatePlatforms(sdt);
    this.updateVortices(sdt);
    this.updateItems(sdt, inputs);
    this.updateVoidDeaths();
    this.updatePortals(sdt);

    this.particles.update(sdt);
    this.camera.update(dt);

    if (this.phase === ROUND_PHASE.ENDING) {
      this.endTimer -= dt;
      if (this.endTimer <= 0) this.phase = ROUND_PHASE.OVER;
    }
  }

  updateCosmetic(dt) {
    this.particles.update(dt);
    this.camera.update(dt);
    for (const p of this.portals) p.update(dt, false);
  }

  // --------------------------------------------------------------- overtime
  updateOvertime(dt) {
    const M = BALANCE.match;
    const O = BALANCE.overtime;

    if (!this.overtime) {
      if (!this.overtimeWarned && this.roundTime >= M.overtimeWarnAt) {
        this.overtimeWarned = true;
        this.audio.play('overtimeWarn');
        this.showBanner('THE RISING VOID', 'approaching…', PALETTE.voidGlow, 3.2);
        this.onEvent('overtimeWarning');
      }
      if (this.roundTime >= M.overtimeAt) {
        this.overtime = true;
        this.overtimeT = 0;
        this.audio.play('overtimeStart');
        this.audio.setIntensity(1);
        this.camera.shake(14);
        this.showBanner('OVERTIME', 'The void is rising — portals destabilising', PALETTE.voidGlow, 3.6);
        this.onEvent('overtimeStart');
      }
      return;
    }

    this.overtimeT += dt;
    const target = sampleCurve(O.voidCurve, this.overtimeT);
    this.voidY = Math.max(target, this.voidY - O.voidRiseSpeedCap * dt);

    for (const b of this.arena.blocks) {
      if (b.alive && b.y >= this.voidY) {
        b.alive = false;
        this.onBlockDrowned(b);
      }
    }
    for (const p of this.platforms) {
      if (p.alive && p.y >= this.voidY) p.kill();
    }

    const ramp = clamp(this.overtimeT / O.instabilityRampTime, 0, 1);
    const dps = O.portalInstabilityBase + (O.portalInstabilityMax - O.portalInstabilityBase) * ramp;
    for (const portal of this.portals) {
      if (portal.destroyed) continue;
      const before = portal.hp;
      portal.hp = Math.max(0, portal.hp - dps * dt);
      if (Math.random() < dt * 5) {
        this.particles.spawn({
          x: portal.cx + rand(-30, 30), y: portal.cy + rand(-45, 45),
          vx: rand(-20, 20), vy: rand(-50, -10),
          life: 0.7, size: 2.6, color: PALETTE.voidGlow,
        });
      }
      if (before > 0 && portal.hp <= 0) this.destroyPortal(portal, -1, 'instability');
      if (portal.drownIfSubmerged(this.voidY)) this.destroyPortal(portal, -1, 'void');
    }

    this.audio.setIntensity(0.6 + 0.4 * clamp(this.overtimeT / 60, 0, 1));
  }

  onBlockDrowned(b) {
    this.camera.shake(3);
    this.audio.play('platformBreak', { volume: 0.5 });
    for (let i = 0; i < 14; i++) {
      this.particles.spawn({
        x: b.x + rand(0, b.w), y: b.y + rand(0, 12),
        vx: rand(-70, 70), vy: rand(-160, -40),
        life: rand(0.5, 1.1), size: rand(2, 5),
        color: PALETTE.voidGlow, grav: 700,
      });
    }
  }

  // ------------------------------------------------------------ projectiles
  updateProjectiles(dt) {
    this.projectiles.forEachActive((p) => {
      p.life -= dt;
      p.age += dt;
      if (p.life <= 0) { p.alive = false; return; }

      p.px = p.x; p.py = p.y;
      const nx = p.x + p.vx * dt;
      const ny = p.y + p.vy * dt;

      let best = null;

      for (const c of this.colliders) {
        const t = segmentRect(p.px, p.py, nx, ny, c);
        if (t >= 0 && t <= 1 && (!best || t < best.t)) best = { t, kind: 'block', target: c };
      }
      const enemy = this.players[1 - p.owner];
      if (enemy.alive) {
        const t = segmentRect(p.px, p.py, nx, ny, expand(enemy.rect, p.r));
        if (t >= 0 && t <= 1 && (!best || t < best.t)) best = { t, kind: 'player', target: enemy };
      }
      const portal = this.portals[1 - p.owner];
      if (!portal.destroyed) {
        const t = segmentRect(p.px, p.py, nx, ny, expand(portal.rect, p.r * 0.5));
        if (t >= 0 && t <= 1 && (!best || t < best.t)) best = { t, kind: 'portal', target: portal };
      }
      // The ultimate shreds anything that flies into it, friend or foe.
      if (BALANCE.vortex.projectileShred) {
        for (const v of this.vortices) {
          if (!v.alive || v.phase === VORTEX_PHASE.TELEGRAPH) continue;
          if (v.contains(nx, ny) && (!best || best.t > 0.99)) best = { t: 0.99, kind: 'wind', target: v };
        }
      }

      if (!best) { p.x = nx; p.y = ny; return; }

      p.x = p.px + (nx - p.px) * best.t;
      p.y = p.py + (ny - p.py) * best.t;
      this.resolveProjectileHit(p, best);
      p.alive = false;
    });
  }

  resolveProjectileHit(p, hit) {
    const B = BALANCE.blaster;
    const shooter = this.players[p.owner];
    const dirX = sign(p.vx) || shooter.facing;

    switch (hit.kind) {
      case 'block': {
        const c = hit.target;
        if (c.temp && c.temp.alive) {
          if (c.temp.damage(B.platformDamage * p.damageMult)) {
            this.audio.play('platformBreak');
            this.burstPlatformDebris(c.temp);
          }
        }
        this.impactBurst(p.x, p.y, p.color, 8);
        this.audio.play('impact', { volume: 0.55 });
        break;
      }
      case 'player': {
        const victim = hit.target;
        const dealt = victim.takeDamage(
          B.damage * p.damageMult, p.owner,
          dirX * B.knockbackX, B.knockbackY, this,
        );
        if (dealt > 0) {
          shooter.stats.hits++;
          shooter.stats.damageDealt += dealt;
          this.particles.text(victim.cx, victim.y - 6, `-${Math.round(dealt)}`, '#ffe9a8', { kind: 'damage' });
        }
        this.impactBurst(p.x, p.y, p.color, 14);
        this.camera.shake(BALANCE.feel.shakeOnHit * (dealt > 0 ? 1 : 0.4));
        break;
      }
      case 'portal': {
        const portal = hit.target;
        const r = portal.damage(B.portalDamage * p.damageMult);
        shooter.stats.portalDamage += B.portalDamage * p.damageMult;
        this.audio.play('portalHit');
        this.camera.shake(BALANCE.feel.shakeOnPortalHit);
        this.impactBurst(p.x, p.y, TEAMS[portal.owner].portalCore, 16);
        this.particles.text(p.x, p.y - 10, `-${Math.round(B.portalDamage * p.damageMult)}`, '#ffd0d6', { kind: 'damage' });
        if (r.destroyed) this.destroyPortal(portal, p.owner, 'combat');
        else if (r.stateChanged) this.onPortalStateChange(portal);
        break;
      }
      case 'wind':
        this.impactBurst(p.x, p.y, '#ffffff', 10);
        break;
      default: break;
    }
  }

  impactBurst(x, y, color, n) {
    this.particles.burst(x, y, n, {
      speed: 210, life: 0.32, size: 2.8, color, shape: 'spark', drag: 5,
    });
    this.particles.spawn({ x, y, life: 0.22, size: 5, color, shape: 'ring' });
  }

  burstPlatformDebris(pl) {
    for (let i = 0; i < 16; i++) {
      this.particles.spawn({
        x: pl.x + rand(0, pl.w), y: pl.y + rand(0, pl.h),
        vx: rand(-150, 150), vy: rand(-240, -40),
        life: rand(0.4, 0.9), size: rand(2, 5),
        color: TEAMS[pl.owner].accent, grav: 900, shape: 'square', spin: rand(-8, 8),
      });
    }
  }

  // ------------------------------------------------------------------ melee
  resolveMeleeSwing(p) {
    const M = BALANCE.melee;
    const ox = p.cx;
    const oy = p.cy - 2;
    let connected = false;

    const inArc = (tx, ty, pad = 0) => {
      const dx = tx - ox;
      const dy = ty - oy;
      const d = Math.hypot(dx, dy);
      if (d > M.reach + pad) return false;
      if (d < 1) return true;
      let a = Math.atan2(dy, dx) - p.swingAngle;
      a = Math.atan2(Math.sin(a), Math.cos(a));       // wrap to [-PI, PI]
      // Nearby targets need less angular precision than distant ones.
      return Math.abs(a) <= M.halfAngle + Math.min(0.9, pad / Math.max(d, 12));
    };

    // Enemy player
    const enemy = this.enemyOf(p);
    if (enemy.alive && inArc(enemy.cx, enemy.cy, enemy.w * 0.6)) {
      const dealt = enemy.takeDamage(
        M.damage, p.index,
        Math.cos(p.swingAngle) * M.knockbackX,
        M.knockbackY, this,
      );
      if (dealt > 0) {
        p.stats.damageDealt += dealt;
        p.stats.melee++;
        connected = true;
        this.particles.text(enemy.cx, enemy.y - 6, `-${Math.round(dealt)}`, '#ffffff', { kind: 'damage', size: 22 });
        this.camera.shake(BALANCE.feel.shakeOnHit * 1.5);
        this.hitStop = 0.05;
      }
    }

    // Enemy portal
    const portal = this.enemyPortalOf(p);
    if (!portal.destroyed && inArc(portal.cx, portal.cy, portal.w * 0.5)) {
      const r = portal.damage(M.portalDamage);
      p.stats.portalDamage += M.portalDamage;
      connected = true;
      this.audio.play('portalHit');
      this.camera.shake(BALANCE.feel.shakeOnPortalHit);
      this.particles.text(portal.cx, portal.cy - 40, `-${M.portalDamage}`, '#ffd0d6', { kind: 'damage' });
      if (r.destroyed) this.destroyPortal(portal, p.index, 'combat');
      else if (r.stateChanged) this.onPortalStateChange(portal);
    }

    // Platforms
    for (const pl of this.platforms) {
      if (!pl.alive) continue;
      if (!inArc(pl.x + pl.w / 2, pl.y + pl.h / 2, pl.w * 0.5)) continue;
      if (pl.damage(M.platformDamage)) {
        this.audio.play('platformBreak');
        this.burstPlatformDebris(pl);
        connected = true;
      }
    }

    // Swat incoming shots out of the air — the blade's defensive value.
    this.projectiles.forEachActive((proj) => {
      if (proj.owner === p.index) return;
      if (dist(proj.x, proj.y, ox, oy) > M.deflectRadius) return;
      if (!inArc(proj.x, proj.y, 14)) return;
      proj.alive = false;
      connected = true;
      this.impactBurst(proj.x, proj.y, '#ffffff', 10);
      this.audio.play('shieldHit', { volume: 0.7 });
    });

    // Arc flourish
    const t = TEAMS[p.index];
    for (let i = 0; i < 14; i++) {
      const a = p.swingAngle - M.halfAngle + (M.halfAngle * 2 * i) / 13;
      const d = M.reach * rand(0.6, 1);
      this.particles.spawn({
        x: ox + Math.cos(a) * d, y: oy + Math.sin(a) * d,
        vx: Math.cos(a) * 90, vy: Math.sin(a) * 90 - 40,
        life: 0.22, size: 3, color: i % 2 ? '#ffffff' : t.accent, drag: 6,
      });
    }
    if (connected) this.audio.play('meleeHit');
  }

  // ------------------------------------------------------------- ultimate
  castVortex(player) {
    const V = BALANCE.vortex;
    // Placed along the aim vector, clamped to the cast range.
    const x = clamp(player.cx + player.aimX * V.castRange, 40, this.arena.w - 40);
    const y = clamp(player.cy + player.aimY * V.castRange, 60, this.arena.h - 60);
    const v = new Vortex(x, y, player.index, this.rng);
    this.vortices.push(v);
    this.audio.play('ultCast');
    this.camera.shake(5);
    this.showBanner(`${TEAMS[player.index].name} ULTIMATE`, null, TEAMS[player.index].primary, 1.2);
    this.onEvent('ult', player.index);
  }

  updateVortices(dt) {
    const V = BALANCE.vortex;

    for (let i = this.vortices.length - 1; i >= 0; i--) {
      const v = this.vortices[i];
      const ended = v.update(dt);

      if (v.phase === VORTEX_PHASE.SUCK || v.phase === VORTEX_PHASE.STORM) {
        this.applyVortexPull(v, dt);
        this.emitVortexParticles(v, dt);
      }

      if (v.phase === VORTEX_PHASE.STORM) {
        v.boltT -= dt;
        if (v.boltT <= 0) {
          v.boltT = V.boltInterval;
          for (const idx of v.caught) {
            const victim = this.players[idx];
            if (!victim.alive) continue;
            v.addBolt(victim.cx, victim.cy);
            victim.takeDamage(V.boltDamage, v.owner, 0, 0, this, { stunScale: 0.2, cause: 'lightning' });
            const owner = this.players[v.owner];
            owner.stats.damageDealt += V.boltDamage;
            this.audio.play('lightning');
            this.camera.shake(3);
            this.particles.burst(victim.cx, victim.cy, 12, {
              speed: 260, life: 0.3, size: 3, color: '#cfe9ff', drag: 4, shape: 'spark',
            });
          }
        }
      }

      if (ended === 'eject') this.ejectFromVortex(v);

      if (!v.alive) {
        for (const idx of v.caught) {
          if (this.players[idx].vortexHold === v) this.players[idx].vortexHold = null;
        }
        this.vortices.splice(i, 1);
      }
    }
  }

  applyVortexPull(v, dt) {
    const V = BALANCE.vortex;
    v.caught.clear();

    for (const p of this.players) {
      if (!p.alive) continue;
      if (p.index === v.owner) continue;            // your own storm ignores you
      if (p.spawnProtect > 0) continue;
      if (!v.contains(p.cx, p.cy)) { if (p.vortexHold === v) p.vortexHold = null; continue; }

      v.caught.add(p.index);
      p.interruptRepair(this);
      p.windT = Math.max(p.windT, 0.12);

      const dx = v.x - p.cx;
      const dy = v.y - p.cy;
      const d = Math.hypot(dx, dy) || 1;

      // A grappled player resists the pull — that is the intended escape.
      const resist = p.grappleAttached ? V.grappleResist : 1;
      const shieldK = p.shielded ? 1 - BALANCE.shield.knockbackReduction * 0.5 : 1;

      if (v.phase === VORTEX_PHASE.STORM) {
        // Anyone inside the funnel is held in a slow orbit for the whole storm
        // so the lightning reliably connects. Driven through velocity, not by
        // teleporting: if the eye happens to sit against terrain the victim
        // pins to the surface instead of being squeezed out by the collider.
        p.vortexHold = v;
        const orbit = v.t * 5.5;
        const tx = v.x + V.holdRadius * Math.cos(orbit);
        const ty = v.y + V.holdRadius * Math.sin(orbit);
        p.vx = clamp((tx - p.cx) * 12, -520, 520);
        p.vy = clamp((ty - p.cy) * 12, -520, 520);
      } else {
        const accel = V.suckAccel * resist * shieldK;
        p.vx += (dx / d) * accel * dt;
        p.vy += (dy / d) * accel * dt;
        // Damp hard near the eye. Without this the victim accelerates through
        // the centre and slingshots straight out the far side, which reads as
        // the ultimate flinging people to safety instead of trapping them.
        const closeness = 1 - clamp(d / V.radius, 0, 1);
        const damp = Math.exp(-(V.suckDamping * closeness + 1.1) * dt);
        p.vx *= damp;
        p.vy *= damp;
        const sp = Math.hypot(p.vx, p.vy);
        if (sp > V.maxSuckSpeed) {
          p.vx = (p.vx / sp) * V.maxSuckSpeed;
          p.vy = (p.vy / sp) * V.maxSuckSpeed;
        }
      }
    }

    // Loose items get dragged in too.
    if (this.kit.state === KIT_STATE.LOOSE) {
      const dx = v.x - this.kit.cx;
      const dy = v.y - this.kit.cy;
      const d = Math.hypot(dx, dy) || 1;
      if (d < v.activeRadius) {
        this.kit.vx += (dx / d) * 1400 * dt;
        this.kit.vy += (dy / d) * 1400 * dt;
      }
    }
  }

  ejectFromVortex(v) {
    const V = BALANCE.vortex;
    for (const idx of v.caught) {
      const p = this.players[idx];
      if (!p.alive) continue;
      const dx = p.cx - v.x;
      const dy = p.cy - v.y;
      const d = Math.hypot(dx, dy);
      // Sitting exactly in the eye leaves no outward direction, so throw them
      // up and away from the caster instead of dividing by ~zero.
      const ang = d > 8
        ? Math.atan2(dy, dx)
        : -Math.PI / 2 + (v.owner === 0 ? 0.5 : -0.5);
      const scale = p.knockbackScale * this.knockbackBonus * (p.shielded ? 0.55 : 1);
      p.vx = Math.cos(ang) * V.ejectSpeed * scale;
      p.vy = V.ejectUp * scale + Math.sin(ang) * 120;
      p.vortexHold = null;
      p.hitstun = Math.max(p.hitstun, BALANCE.player.hitstunMax);
      p.detachGrapple(false);
      this.particles.text(p.cx, p.cy - 30, 'THROWN!', TEAMS[v.owner].accent, { size: 20 });
    }
    this.audio.play('ultEject');
    this.camera.shake(10);
    this.camera.punch(1.03);
    this.particles.spawn({ x: v.x, y: v.y, life: 0.6, size: 34, color: TEAMS[v.owner].accent, shape: 'ring' });
    for (let i = 0; i < 40; i++) {
      const a = rand(0, TAU);
      this.particles.spawn({
        x: v.x, y: v.y,
        vx: Math.cos(a) * rand(200, 620), vy: Math.sin(a) * rand(200, 620),
        life: rand(0.3, 0.8), size: rand(2, 5),
        color: i % 3 === 0 ? '#ffffff' : TEAMS[v.owner].accent, drag: 2.2,
      });
    }
  }

  emitVortexParticles(v, dt) {
    if (Math.random() > dt * 42) return;
    const a = rand(0, TAU);
    const d = v.activeRadius * rand(0.7, 1.1);
    this.particles.spawn({
      x: v.x + Math.cos(a) * d, y: v.y + Math.sin(a) * d,
      vx: -Math.cos(a) * 320, vy: -Math.sin(a) * 320,
      life: 0.4, size: rand(1.6, 3.6), color: TEAMS[v.owner].accent, drag: 1.2,
    });
  }

  // -------------------------------------------------------------- platforms
  updatePlatforms(dt) {
    for (let i = this.platforms.length - 1; i >= 0; i--) {
      const pl = this.platforms[i];
      pl.update(dt);
      if (!pl.alive) {
        this.burstPlatformDebris(pl);
        this.platforms.splice(i, 1);
      }
    }
  }

  /** Drops a platform straight under the builder's feet. */
  tryBuildPlatform(player) {
    const B = BALANCE.platform;
    const mine = this.platforms.filter((p) => p.owner === player.index && p.alive);
    if (mine.length >= B.maxActive) return false;

    const x = Math.round((player.cx - B.w / 2) / 4) * 4;
    const y = Math.round((player.y + player.h + B.spawnGap) / 4) * 4;
    const rect = { x, y, w: B.w, h: B.h };

    if (y > this.voidY - 16) return false;
    if (x < -40 || x + B.w > this.arena.w + 40) return false;
    // Overlapping a one-way ledge is harmless (you pass through it anyway);
    // only solid geometry and other platforms actually block placement.
    const blocking = this.colliders.filter((c) => !c.oneWay || c.kind === 'temp');
    if (!isClear(rect, blocking)) return false;

    const plat = new TempPlatform(x, y, player.index);
    this.platforms.push(plat);
    this.colliders = collectColliders(this.arena, this.platforms);
    this.audio.play('build');
    this.particles.burst(x + B.w / 2, y + B.h / 2, 16, {
      speed: 210, life: 0.35, size: 3, color: TEAMS[player.index].accent, drag: 6,
    });
    return true;
  }

  // ------------------------------------------------------------------ items
  updateItems(dt, inputs) {
    const K = BALANCE.repairKit;

    if (this.kit.state === KIT_STATE.GONE) {
      const mult = this.overtime ? BALANCE.overtime.kitSpawnMultiplier : 1;
      this.kitTimer -= dt / mult;
      if (this.kitTimer <= 0 && this.arena.blocks.some((b) => b.alive && b.kind === 'island')) {
        this.kit.placeAtSpawn();
        this.audio.play('pickup', { volume: 0.5 });
        this.particles.burst(this.kit.cx, this.kit.cy, 22, {
          speed: 220, life: 0.6, size: 3, color: '#7dffcf', drag: 4,
        });
        this.showBanner('REPAIR KIT', 'available at the centre', '#7dffcf', 2.0);
      }
    }
    this.kit.update(dt, this.colliders, this.voidY);
    if (this.kit.state === KIT_STATE.GONE && this.kit.carrier === null && this.kitTimer <= 0) {
      this.kitTimer = BALANCE.repairKit.dropRespawnDelay;
    }

    for (const hp of this.healthPacks) hp.update(dt, this.voidY);

    for (let i = 0; i < 2; i++) {
      const p = this.players[i];
      if (!p.alive) continue;
      const input = inputs[i];

      for (const pack of this.healthPacks) {
        if (!pack.active) continue;
        if (dist(p.cx, p.cy, pack.cx, pack.cy) > BALANCE.healthPack.pickupRadius + 14) continue;
        if (p.hp >= BALANCE.player.maxHp) continue;
        const before = p.hp;
        p.hp = Math.min(BALANCE.player.maxHp, p.hp + BALANCE.healthPack.heal);
        pack.consume();
        this.audio.play('pickup');
        this.particles.text(p.cx, p.y - 10, `+${Math.round(p.hp - before)}`, '#7dffb0');
        this.particles.burst(pack.cx, pack.cy, 18, {
          speed: 190, life: 0.5, size: 3, color: '#ff96a8', drag: 5,
        });
      }

      this.handleInteract(p, input, dt);
    }
  }

  handleInteract(p, input, dt) {
    const K = BALANCE.repairKit;
    const portal = this.portalOf(p);
    const nearOwnPortal = !portal.destroyed
      && Math.abs(p.cx - portal.cx) < portal.w * 0.9 + 26
      && Math.abs(p.cy - portal.cy) < portal.h * 0.85 + 30;

    if (p.carryingKit) {
      // "At the repair station" is separate from "may repair right now": during
      // the post-interruption lockout you should not accidentally throw the kit
      // away by tapping interact again.
      const atRepairStation = nearOwnPortal && portal.hp < portal.maxHp;
      const canRepair = atRepairStation && p.repairLockout <= 0;
      if (canRepair && input.held('interact')) {
        if (!p.repairing) { p.repairing = true; p.repairT = 0; }
        p.repairT += dt / p.mods.repairSpeedMult;
        this.audio.play('repairTick', { progress: p.repairT / K.repairTime });
        if (Math.random() < dt * 30) {
          this.particles.spawn({
            x: portal.cx + rand(-32, 32), y: portal.groundY - rand(4, 100),
            vx: rand(-20, 20), vy: rand(-70, -20),
            life: 0.6, size: 3, color: '#7dffcf',
          });
        }
        if (p.repairT >= K.repairTime) this.completeRepair(p, portal);
      } else {
        if (p.repairing) {
          p.repairing = false;
          p.repairT = 0;
          this.audio.play('repairFail', { volume: 0.6 });
        }
        if (input.pressed('interact') && !atRepairStation) this.dropKit(p, false);
      }
      return;
    }

    p.repairing = false;

    if (input.pressed('interact')) {
      const k = this.kit;
      const pickable = (k.state === KIT_STATE.IDLE || k.state === KIT_STATE.LOOSE) && k.dropTimer <= 0;
      if (pickable && dist(p.cx, p.cy, k.cx, k.cy) < K.pickupRadius + 20) {
        k.pickUp(p);
        p.carryingKit = k;
        p.kitDamageTaken = 0;
        p.weapon = WEAPON.BLASTER;
        p.swingT = 0;
        p.startReload(this);
        this.audio.play('kitPickup');
        this.particles.burst(k.cx, k.cy, 14, { speed: 170, life: 0.4, size: 3, color: '#7dffcf', drag: 5 });
        this.onEvent('kitPickup', p.index);
      }
    }
  }

  completeRepair(p, portal) {
    const K = BALANCE.repairKit;
    const amount = this.overtime ? K.repairAmountOvertime : K.repairAmount;
    const healed = portal.repair(amount);
    p.stats.repairs++;
    p.repairing = false;
    p.repairT = 0;
    p.carryingKit = null;
    this.kit.state = KIT_STATE.GONE;
    this.kit.carrier = null;
    this.kitTimer = K.respawnDelay;

    this.audio.play('repairDone');
    this.camera.shake(4);
    this.particles.text(portal.cx, portal.cy - 60, `+${Math.round(healed)}`, '#7dffcf', { size: 26 });
    this.particles.burst(portal.cx, portal.cy, 40, {
      speed: 300, life: 0.8, size: 3.4, color: '#7dffcf', drag: 3,
    });
    this.showBanner(`${TEAMS[p.index].name} PORTAL REPAIRED`, `+${Math.round(healed)} integrity`, '#7dffcf', 2.0);
    this.onEvent('repair', p.index);
  }

  dropKit(p, forced) {
    if (!p.carryingKit) return;
    const k = p.carryingKit;
    k.drop(p, p.facing, !forced);
    p.carryingKit = null;
    p.kitDamageTaken = 0;
    p.repairing = false;
    p.repairT = 0;
    this.audio.play('kitDrop');
    if (forced) this.particles.text(p.cx, p.y - 24, 'KIT DROPPED!', '#ffd36e', { size: 17 });
  }

  // ----------------------------------------------------------------- portals
  updatePortals(dt) {
    for (const portal of this.portals) {
      portal.update(dt, this.overtime);
      if (portal.destroyed) continue;
      if (portal.state === 'critical' && Math.random() < dt * 8) {
        this.particles.spawn({
          x: portal.cx + rand(-36, 36), y: portal.cy + rand(-52, 52),
          vx: rand(-60, 60), vy: rand(-90, -20),
          life: 0.5, size: 2.6, color: '#ff5f6d',
        });
      }
    }
  }

  onPortalStateChange(portal) {
    const t = TEAMS[portal.owner];
    if (portal.state === 'critical') {
      this.audio.play('portalCritical');
      this.showBanner(`${t.name} PORTAL CRITICAL`, 'one more push', '#ff5f6d', 2.4);
      this.onEvent('portalCritical', portal.owner);
    } else if (portal.state === 'damaged') {
      this.showBanner(`${t.name} PORTAL DAMAGED`, null, '#ffb24a', 1.8);
    }
  }

  destroyPortal(portal, byIndex, reason) {
    const t = TEAMS[portal.owner];
    portal.destroyed = true;
    portal.hp = 0;
    this.audio.play('portalDestroy');
    this.camera.shake(BALANCE.feel.shakeOnPortalDestroy);
    this.camera.punch(1.045);
    this.hitStop = 0.12;

    for (let i = 0; i < 70; i++) {
      this.particles.spawn({
        x: portal.cx + rand(-30, 30), y: portal.cy + rand(-50, 50),
        vx: rand(-420, 420), vy: rand(-520, 180),
        life: rand(0.6, 1.6), size: rand(2, 6),
        color: i % 3 === 0 ? '#ffffff' : t.portalCore,
        grav: 620, drag: 1.4,
      });
    }
    this.particles.spawn({ x: portal.cx, y: portal.cy, life: 0.7, size: 30, color: t.portalCore, shape: 'ring' });

    const owner = this.players[portal.owner];
    if (owner.state === PLAYER_STATE.DEAD) {
      owner.state = PLAYER_STATE.ELIMINATED;
      this.checkRoundEnd(owner);
    }

    this.showBanner(`${t.name} PORTAL DESTROYED`, `${t.name} is on their final life!`, '#ff5f6d', 3.4);
    this.onEvent('portalDestroyed', portal.owner);
  }

  // ------------------------------------------------------------------ deaths
  updateVoidDeaths() {
    for (const p of this.players) {
      if (!p.alive) continue;
      if (p.y > this.voidY) this.killPlayer(p, p.lastAttacker, 'void');
    }
  }

  killPlayer(p, byIndex, cause) {
    if (!p.alive) return;
    const portal = this.portalOf(p);
    if (p.carryingKit) this.dropKit(p, true);
    p.stats.deaths++;
    p.deathT = 0;
    p.vx = 0; p.vy = 0;
    p.detachGrapple(false);
    p.shieldT = 0;
    p.vortexHold = null;

    if (byIndex >= 0 && byIndex !== p.index) this.players[byIndex].stats.kills++;

    const t = TEAMS[p.index];
    if (cause === 'void') {
      this.audio.play('voidDeath');
      this.particles.burst(p.cx, Math.min(p.cy, this.voidY), 26, {
        speed: 240, life: 0.8, size: 3.4, color: PALETTE.voidGlow, drag: 3,
      });
    } else {
      this.audio.play('death');
      this.particles.burst(p.cx, p.cy, 40, {
        speed: 340, life: 0.75, size: 3.6, color: t.primary, drag: 2.4,
      });
      this.particles.spawn({ x: p.cx, y: p.cy, life: 0.5, size: 22, color: t.accent, shape: 'ring' });
    }
    this.camera.shake(BALANCE.feel.shakeOnDeath);

    if (portal.destroyed) {
      p.state = PLAYER_STATE.ELIMINATED;
      this.checkRoundEnd(p);
    } else {
      p.state = PLAYER_STATE.DEAD;
      p.respawnT = portal.respawnTime;
      this.particles.text(p.cx, p.cy - 30, 'DOWN', t.accent, { size: 22 });
    }
  }

  respawnPlayer(p) {
    const portal = this.portalOf(p);
    if (portal.destroyed) { p.state = PLAYER_STATE.ELIMINATED; this.checkRoundEnd(p); return; }
    p.respawnAt(this.arena.spawnPoints[p.index]);
    this.audio.play('respawn');
    const t = TEAMS[p.index];
    this.particles.burst(p.cx, p.cy, 30, { speed: 260, life: 0.6, size: 3.2, color: t.accent, drag: 4 });
    this.particles.spawn({ x: p.cx, y: p.cy, life: 0.5, size: 20, color: t.primary, shape: 'ring' });
  }

  checkRoundEnd(justEliminated) {
    if (this.phase === ROUND_PHASE.ENDING || this.phase === ROUND_PHASE.OVER) return;
    const [a, b] = this.players;
    const aOut = a.state === PLAYER_STATE.ELIMINATED;
    const bOut = b.state === PLAYER_STATE.ELIMINATED;
    if (!aOut && !bOut) return;

    this.phase = ROUND_PHASE.ENDING;
    this.endTimer = BALANCE.match.roundEndDelay;
    this.slowMoT = BALANCE.match.slowMoOnFinalKill;
    this.hitStop = 0.2;
    this.camera.shake(18);
    this.camera.punch(1.06);

    if (aOut && bOut) {
      this.result = { draw: true, winner: -1, loser: -1, reason: 'double' };
      this.showBanner('DOUBLE ELIMINATION', 'round replayed', '#ffffff', 3);
      this.audio.play('defeat');
    } else {
      const winner = aOut ? 1 : 0;
      this.result = { draw: false, winner, loser: 1 - winner, reason: 'elimination' };
      this.showBanner(`${TEAMS[winner].name} WINS THE ROUND`, null, TEAMS[winner].primary, 3);
      this.audio.play('roundWin');
    }
    this.onEvent('roundEnd', this.result);
  }

  // ------------------------------------------------------------- feedback hooks
  spawnProjectile(x, y, vx, vy, owner) {
    this.projectiles.spawn(x, y, vx, vy, owner);
  }

  onShoot(p, m) {
    this.audio.play('shoot', { pitch: p.index === 0 ? 1 : 0.88 });
    this.camera.shake(BALANCE.feel.shakeOnShoot);
    this.particles.burst(m.x, m.y, 6, {
      speed: 220, life: 0.16, size: 3, color: p.team.accent,
      angle: Math.atan2(m.ay, m.ax), spreadAngle: 0.5, drag: 8,
    });
    this.particles.spawn({ x: m.x, y: m.y, life: 0.1, size: 7, color: '#ffffff', shape: 'ring' });
  }

  onMeleeSwing(p) {
    this.audio.play('meleeSwing');
    this.camera.shake(1.4);
  }
  onWeaponSwap(p) {
    this.audio.play('weaponSwap');
    this.particles.spawn({ x: p.cx, y: p.cy, life: 0.25, size: 14, color: p.team.accent, shape: 'ring' });
  }
  /**
   * Platforms only fit where there is open space under your feet, so on solid
   * ground the button legitimately does nothing — say so, or it reads as a
   * dropped input.
   */
  onBuildDenied(p) {
    this.audio.play('dryFire', { volume: 0.6 });
    this.particles.text(p.cx, p.y - 20, 'NO ROOM', '#ffd36e', { size: 15, life: 0.6 });
  }
  onReloadStart(p) { this.audio.play('reloadStart', { volume: 0.7 }); }
  onShieldUp(p) {
    this.audio.play('shieldOn');
    this.particles.spawn({ x: p.cx, y: p.cy, life: 0.35, size: 18, color: p.team.shield, shape: 'ring' });
  }
  onShieldHit(p) {
    this.audio.play('shieldHit');
    this.particles.burst(p.cx, p.cy, 8, { speed: 180, life: 0.3, size: 2.6, color: p.team.shield, drag: 5 });
  }
  onShieldBreak(p) {
    this.audio.play('shieldBreak');
    this.camera.shake(BALANCE.feel.shakeOnShieldBreak);
    this.particles.burst(p.cx, p.cy, 30, { speed: 320, life: 0.6, size: 3.4, color: p.team.shield, drag: 3, shape: 'square', spin: 6 });
    this.particles.text(p.cx, p.y - 20, 'SHIELD BROKEN', '#ffffff', { size: 16 });
  }
  onGrappleFire(p) { this.audio.play('grappleFire'); }
  onGrappleHit(p, x, y) {
    this.audio.play('grappleHit');
    this.particles.burst(x, y, 10, { speed: 190, life: 0.3, size: 2.6, color: p.team.accent, drag: 6 });
  }
  onPlayerJump(p) {
    this.audio.play('jump', { pitch: p.index === 0 ? 1 : 0.9 });
    this.particles.burst(p.cx, p.y + p.h, 6, {
      speed: 90, life: 0.28, size: 3, color: 'rgba(220,235,255,0.8)',
      additive: false, grav: 200, drag: 3,
    });
  }
  onPlayerLand(p, speed) {
    this.audio.play('land', { volume: clamp(speed / 900, 0.25, 1) });
    const n = Math.round(clamp(speed / 120, 3, 14));
    for (let i = 0; i < n; i++) {
      const dir = i % 2 === 0 ? 1 : -1;
      this.particles.spawn({
        x: p.cx + rand(-8, 8), y: p.y + p.h - 2,
        vx: dir * rand(40, 170), vy: rand(-70, -10),
        life: rand(0.25, 0.5), size: rand(2, 4.6),
        color: 'rgba(215,232,255,0.75)', additive: false, grav: 380, drag: 3,
      });
    }
    this.camera.shake(clamp(speed / 420, 0, 3));
  }
  onPlayerHurt(p, amount, from) {
    this.audio.play('hurt', { volume: clamp(amount / 14, 0.3, 1) });
    this.particles.burst(p.cx, p.cy, 10, {
      speed: 200, life: 0.4, size: 3, color: p.team.accent, drag: 4,
    });
  }
  onRepairInterrupted(p) {
    this.audio.play('repairFail');
    this.particles.text(p.cx, p.y - 24, 'REPAIR INTERRUPTED', '#ff9d5c', { size: 16 });
  }

  // ------------------------------------------------------------------- draw
  draw(ctx, localPlayers = []) {
    const w = this.arena.w;
    const h = this.arena.h;
    const otk = this.overtimeK;

    drawSky(ctx, w, h, this.time, otk);
    drawBackdrop(ctx, this.arena, this.time, otk);

    for (const portal of this.portals) {
      if (portal.destroyed) continue;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(portal.cx, portal.cy, 0, portal.cx, portal.cy, 260);
      g.addColorStop(0, hexA(TEAMS[portal.owner].primary, 0.16));
      g.addColorStop(1, hexA(TEAMS[portal.owner].primary, 0));
      ctx.fillStyle = g;
      ctx.fillRect(portal.cx - 260, portal.cy - 260, 520, 520);
      ctx.restore();
    }

    drawBlocks(ctx, this.arena, this.time, this.voidY);

    for (const portal of this.portals) portal.draw(ctx, this.time);
    for (const pl of this.platforms) pl.draw(ctx);

    this.kit.draw(ctx, this.time);
    for (const pack of this.healthPacks) pack.draw(ctx, this.time);

    this.projectiles.forEachActive((p) => p.draw(ctx));

    // The funnel straddles the fighters: column behind, a veil of it in front.
    for (const v of this.vortices) v.drawBehind(ctx);

    for (let i = 0; i < 2; i++) {
      const p = this.players[i];
      if (localPlayers.includes(i)) p.drawAimIndicator(ctx, this.time);
      p.draw(ctx, this.time);
      p.drawRespawnMarker(ctx, this.portals[i], this.time);
      if (p.repairing) this.drawRepairBar(ctx, p);
    }

    for (const v of this.vortices) v.draw(ctx, this.time);

    this.particles.draw(ctx);
    this.particles.drawTexts(ctx);

    drawVoidHaze(ctx, this.voidY, w, h, this.time, otk);

    if (this.overtime) this.drawOvertimeVignette(ctx, w, h, otk);
  }

  drawRepairBar(ctx, p) {
    const K = BALANCE.repairKit;
    const k = clamp(p.repairT / K.repairTime, 0, 1);
    const w = 92;
    const x = p.cx - w / 2;
    const y = p.y - 30;
    ctx.save();
    roundRect(ctx, x, y, w, 11, 5);
    ctx.fillStyle = 'rgba(6,12,26,0.85)';
    ctx.fill();
    roundRect(ctx, x + 2, y + 2, (w - 4) * k, 7, 3.5);
    ctx.fillStyle = '#7dffcf';
    ctx.fill();
    ctx.strokeStyle = 'rgba(160,255,225,0.6)';
    ctx.lineWidth = 1.4;
    roundRect(ctx, x, y, w, 11, 5);
    ctx.stroke();
    text(ctx, 'REPAIRING', p.cx, y - 6, { size: 12, align: 'center', color: '#c9fff0' });
    ctx.restore();
  }

  drawOvertimeVignette(ctx, w, h, k) {
    ctx.save();
    const g = ctx.createRadialGradient(w / 2, h / 2, h * 0.35, w / 2, h / 2, h * 0.85);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, `rgba(120,20,90,${0.22 + k * 0.24})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }
}

function expand(r, m) {
  return { x: r.x - m, y: r.y - m, w: r.w + m * 2, h: r.h + m * 2 };
}
