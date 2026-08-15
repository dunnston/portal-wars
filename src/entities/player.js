import { BALANCE } from '../config/balance.js';
import { TEAMS } from '../config/theme.js';
import { moveBody, raycast } from '../engine/physics.js';
import { hexA, roundRect } from '../engine/draw.js';
import { drawSprite } from '../engine/sprites.js';
import { clamp, approach, TAU, sign } from '../core/util.js';

// ------------------------------------------------------------ art metrics
// The fighters are a hovering bot head with a detached gloved hand holding the
// weapon. The art is drawn a little larger than the 30×44 collision box —
// standard practice, and the hitbox is the thing balance was tuned against, so
// it does not move.
const HEAD_H = 52;
const HEAD_SPRITE = ['voltHead', 'emberHead'];

/**
 * Weapons are anchored on the *glove*, not on the image: pivotX/pivotY are the
 * centre of the trigger glove as a fraction of the sprite, measured off the
 * art. The blaster is a two-handed pose and the *rear* hand is the anchor —
 * anchoring on the midpoint between its hands laid the rifle across the face.
 * Re-measure both if the art is re-exported.
 *
 * The two weapons are *sized* by different rules, because they are answerable
 * to different things:
 *
 *  - The blaster is sized off its glove, so the hand reads at a believable
 *    size next to the head. Nothing in the rules depends on how long the
 *    barrel looks; shots leave from `muzzle()` regardless.
 *  - The blade is sized off `melee.reach`, so the weapon spans the arc it
 *    actually hits in. Sizing it by its glove too made a knife barely longer
 *    than a fist that nonetheless cut things a body-length away — the swing
 *    landed nowhere near where the art said it would. Its art carries a far
 *    heavier gauntlet than the blaster's, so the fist does come out bigger;
 *    a blade you can believe is worth more than an identical hand.
 */
const HAND_PX = 7.5;
const WEAPON_ART = {
  blaster: { pivotX: 0.2715, pivotY: 0.6579, gloveH: 29 / 76 },
  blade: { pivotX: 0.3606, pivotY: 0.5617, tipX: 0.99, aspect: 208 / 81 },
};

/**
 * Distance from body centre out to the floating hand, along the aim vector.
 * Deliberately short: the hand sits over the middle of the head rather than out
 * in front of it, so the fighter reads as one shape instead of a head towing a
 * weapon around.
 */
const HAND_REACH = 8;

/**
 * How far below body centre the hand floats.
 *
 * The head sprite is mostly one big eye, and a weapon anchored on the body
 * centre sits straight across it. Dropping the hand carries the weapon down to
 * chest height, where a held weapon belongs anyway, and leaves the face
 * readable — which matters, because the eye is the only thing telling you which
 * way a fighter is looking.
 */
const HAND_DROP = 13;

/**
 * How much of the melee reach the blade spans while it is just being held, and
 * how much further the arm pushes out at the peak of a swing.
 *
 * Sized to the *full* reach the gauntlet is bigger than the fighter's head, so
 * the resting pose stops around half way and the lunge covers the rest — which
 * is the half that matters, because the arc is only live mid-swing. Together
 * they put the point at roughly three quarters of the reach at the instant the
 * hit lands, with the arc smear carrying the eye the rest of the way.
 */
const BLADE_COVERAGE = 0.52;
const BLADE_LUNGE = 18;

// Sprite width is h * aspect and the point sits (tipX - pivotX) along it, so
// this is just "solve for the height that puts the tip on the coverage".
const bladeReachH = (a) => (BALANCE.melee.reach * BLADE_COVERAGE - HAND_REACH)
  / ((a.tipX - a.pivotX) * a.aspect);

const WEAPON_H = {
  blaster: HAND_PX / WEAPON_ART.blaster.gloveH,
  blade: bladeReachH(WEAPON_ART.blade),
};

export const PLAYER_STATE = { ALIVE: 'alive', DEAD: 'dead', ELIMINATED: 'eliminated' };
export const WEAPON = { BLASTER: 'blaster', BLADE: 'blade' };

/** Per-player upgrade multipliers. Defaults are all no-ops. */
export function defaultMods() {
  return {
    cooldownMult: 1,
    extraPlatformCharges: 0,
    portalBonusHp: 0,
    repairSpeedMult: 1,
    shieldAbsorbBonus: 0,
    shieldRadiusBonus: 0,
    grappleRangeBonus: 0,
    reloadMult: 1,
    moveSpeedMult: 1,
    taken: [],
  };
}

export class Player {
  constructor(index, mods = defaultMods()) {
    const P = BALANCE.player;
    this.index = index;
    this.team = TEAMS[index];
    this.mods = mods;
    this.w = P.w;
    this.h = P.h;
    this.reset({ x: 0, y: 0 });
  }

  reset(spawn) {
    const P = BALANCE.player;
    const B = BALANCE.blaster;
    this.x = spawn.x - this.w / 2;
    this.y = spawn.y - this.h;
    this.vx = 0; this.vy = 0;
    this.facing = this.index === 0 ? 1 : -1;
    this.aimAngle = this.index === 0 ? 0 : Math.PI;
    this.hp = P.maxHp;
    this.ghostHp = 1;
    this.state = PLAYER_STATE.ALIVE;

    this.onGround = false;
    this.coyote = 0;
    this.jumpBuffer = 0;
    this.dropTimer = 0;
    this.jumpHeld = false;
    this.wasOnGround = false;

    this.weapon = WEAPON.BLASTER;
    this.swapT = 0;
    this.ammo = B.magazine;
    this.reloadT = 0;
    this.fireCd = 0;

    this.swingT = 0;
    this.swingCd = 0;
    this.swingAngle = 0;
    this.swingHit = false;

    this.shieldT = 0;
    this.shieldCd = 0;
    this.shieldPool = 0;

    this.ultCd = 0;

    this.grappleCd = 0;
    this.grapple = null;

    this.platformCd = 0;

    this.carryingKit = null;
    this.kitDamageTaken = 0;
    this.repairT = 0;
    this.repairing = false;
    this.repairLockout = 0;

    this.windT = 0;
    this.vortexHold = null;      // set while caught in an enemy ultimate

    this.hitstun = 0;
    this.invuln = 0;
    this.spawnProtect = 0;
    this.hitFlash = 0;
    this.respawnT = 0;

    this.squash = 1;
    this.runPhase = 0;
    this.trail = [];
    this.deathT = 0;
    this.lastAttacker = -1;
    this.readyPings = [];

    this.stats = { shots: 0, hits: 0, damageDealt: 0, portalDamage: 0, deaths: 0, kills: 0, repairs: 0, platforms: 0, melee: 0, ults: 0 };
  }

  /**
   * Return to play at the portal. Deliberately *not* `reset()` — round stats,
   * upgrade mods and ability cooldowns must survive a death.
   */
  respawnAt(spawn) {
    const P = BALANCE.player;
    this.x = spawn.x - this.w / 2;
    this.y = spawn.y - this.h;
    this.vx = 0; this.vy = 0;
    this.hp = P.maxHp;
    this.state = PLAYER_STATE.ALIVE;
    this.weapon = WEAPON.BLASTER;
    this.swapT = 0;
    this.ammo = BALANCE.blaster.magazine;
    this.reloadT = 0;
    this.fireCd = 0;
    this.swingT = 0;
    this.swingCd = 0;
    this.hitstun = 0;
    this.invuln = 0;
    this.spawnProtect = P.spawnProtection;
    this.shieldT = 0;
    this.grapple = null;
    this.repairing = false;
    this.repairT = 0;
    this.repairLockout = 0;
    this.carryingKit = null;
    this.kitDamageTaken = 0;
    this.windT = 0;
    this.vortexHold = null;
    this.onGround = false;
    this.coyote = 0;
    this.jumpBuffer = 0;
    this.dropTimer = 0;
    this.deathT = 0;
    this.squash = 1;
    this.trail.length = 0;
    this.facing = this.index === 0 ? 1 : -1;
    this.aimAngle = this.index === 0 ? 0 : Math.PI;
  }

  // ---------------------------------------------------------------- helpers
  get cx() { return this.x + this.w / 2; }
  get cy() { return this.y + this.h / 2; }
  get rect() { return { x: this.x, y: this.y, w: this.w, h: this.h }; }
  get alive() { return this.state === PLAYER_STATE.ALIVE; }
  get shielded() { return this.shieldT > 0; }
  get protectedFromDamage() { return this.invuln > 0 || this.spawnProtect > 0; }
  get hpFrac() { return clamp(this.hp / BALANCE.player.maxHp, 0, 1); }
  get busySwapping() { return this.swapT > 0; }
  get swinging() { return this.swingT > 0; }

  get knockbackScale() {
    const K = BALANCE.knockback;
    return K.scaleAtFullHp + (K.scaleAtZeroHp - K.scaleAtFullHp) * (1 - this.hpFrac);
  }

  get shieldRadius() { return BALANCE.shield.radius + this.mods.shieldRadiusBonus; }
  get grappleRange() { return BALANCE.grapple.range + this.mods.grappleRangeBonus; }

  cooldown(base) { return base * this.mods.cooldownMult; }

  get aimX() { return Math.cos(this.aimAngle); }
  get aimY() { return Math.sin(this.aimAngle); }

  muzzle() {
    return {
      x: this.cx + this.aimX * 24,
      y: this.cy - 2 + this.aimY * 24,
      ax: this.aimX,
      ay: this.aimY,
    };
  }

  // ------------------------------------------------------------------ update
  update(dt, input, world) {
    this.hitFlash = Math.max(0, this.hitFlash - dt * 6);

    if (this.state === PLAYER_STATE.DEAD) {
      this.deathT += dt;
      this.respawnT -= dt;
      this.tickCooldowns(dt);
      if (this.respawnT <= 0) world.respawnPlayer(this);
      return;
    }
    if (this.state === PLAYER_STATE.ELIMINATED) { this.deathT += dt; return; }

    // Aim comes straight from the device (mouse angle or right stick) and is
    // what everything else — shooting, grapple, blade arc, ult cast — reads.
    this.aimAngle = input.aimAngle;
    if (Math.abs(this.aimX) > 0.15) this.facing = sign(this.aimX);

    this.tickCooldowns(dt);

    const stunFactor = this.hitstun > 0
      ? clamp(1 - this.hitstun / (BALANCE.player.hitstunMax * BALANCE.player.hitstunControlLoss), 0, 1)
      : 1;

    this.handleAbilities(dt, input, world);
    this.handleAttack(dt, input, world);
    this.handleMovement(dt, input, world, stunFactor);
    this.updateTrail(dt);
  }

  tickCooldowns(dt) {
    const before = { s: this.shieldCd, u: this.ultCd, g: this.grappleCd, p: this.platformCd };

    this.fireCd = Math.max(0, this.fireCd - dt);
    this.swapT = Math.max(0, this.swapT - dt);
    this.swingCd = Math.max(0, this.swingCd - dt);
    this.shieldCd = Math.max(0, this.shieldCd - dt);
    this.ultCd = Math.max(0, this.ultCd - dt);
    this.grappleCd = Math.max(0, this.grappleCd - dt);
    this.platformCd = Math.max(0, this.platformCd - dt);
    this.hitstun = Math.max(0, this.hitstun - dt);
    this.invuln = Math.max(0, this.invuln - dt);
    this.spawnProtect = Math.max(0, this.spawnProtect - dt);
    this.shieldT = Math.max(0, this.shieldT - dt);
    this.windT = Math.max(0, this.windT - dt);
    this.repairLockout = Math.max(0, this.repairLockout - dt);

    if (this.swingT > 0) this.swingT = Math.max(0, this.swingT - dt);

    if (this.reloadT > 0) {
      this.reloadT -= dt;
      if (this.reloadT <= 0) {
        this.ammo = BALANCE.blaster.magazine;
        this.reloadT = 0;
      }
    }

    this.readyPings = [];
    if (before.s > 0 && this.shieldCd === 0) this.readyPings.push('shield');
    if (before.u > 0 && this.ultCd === 0) this.readyPings.push('ult');
    if (before.g > 0 && this.grappleCd === 0) this.readyPings.push('grapple');
    if (before.p > 0 && this.platformCd === 0) this.readyPings.push('build');
  }

  // ---------------------------------------------------------------- movement
  handleMovement(dt, input, world, stunFactor) {
    const P = BALANCE.player;
    const grappling = this.grapple && this.grapple.phase === 'attached';
    const held = !!this.vortexHold;

    let moveX = input.moveX * stunFactor;
    const speedMult = this.mods.moveSpeedMult * (this.carryingKit ? BALANCE.repairKit.carrySpeedMult : 1);
    const maxSpeed = P.maxRunSpeed * speedMult;
    const inWind = this.windT > 0 || held;

    // ---- horizontal
    if (this.repairing) moveX = 0;
    if (moveX !== 0) {
      // You can lean against the vortex, but you cannot simply walk out of it.
      const accel = (this.onGround ? P.groundAccel : P.airAccel) * (inWind ? 0.3 : 1);
      const target = moveX * maxSpeed;
      const turnBoost = sign(this.vx) !== 0 && sign(this.vx) !== moveX ? 1.7 : 1;
      this.vx = approach(this.vx, target, accel * turnBoost * dt);
    } else if (!grappling && !inWind) {
      const drag = this.onGround ? P.groundFriction : P.airDrag;
      this.vx = approach(this.vx, 0, drag * dt);
    }
    if (!inWind && Math.abs(this.vx) > maxSpeed && sign(this.vx) === moveX && this.onGround) {
      this.vx = approach(this.vx, maxSpeed * moveX, P.groundFriction * dt);
    }

    // ---- jump
    if (input.pressed('jump')) this.jumpBuffer = P.jumpBuffer;
    this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);
    this.coyote = Math.max(0, this.coyote - dt);

    const canJump = (this.onGround || this.coyote > 0) && this.hitstun <= 0 && !held;
    if (this.jumpBuffer > 0 && canJump && !this.repairing) {
      this.vy = P.jumpVelocity;
      this.jumpBuffer = 0;
      this.coyote = 0;
      this.onGround = false;
      this.jumpHeld = true;
      this.squash = 1.34;
      this.detachGrapple(false);
      world.onPlayerJump(this);
    }
    if (!input.held('jump') && this.vy < 0 && this.jumpHeld) {
      this.vy *= P.jumpCutMultiplier;
      this.jumpHeld = false;
    }
    if (this.vy >= 0) this.jumpHeld = false;

    // ---- drop through
    if (input.pressed('drop') && this.onGround) this.dropTimer = P.dropThroughTime;
    this.dropTimer = Math.max(0, this.dropTimer - dt);

    // ---- gravity
    if (held) {
      this.vy += P.gravity * 0.1 * dt;               // near-weightless in the eye
    } else if (!grappling) {
      const g = P.gravity * (this.vy > 0 ? P.fallGravityMult : 1);
      this.vy = Math.min(this.vy + g * dt, P.maxFallSpeed);
    } else {
      this.vy = Math.min(this.vy + P.gravity * 0.35 * dt, P.maxFallSpeed);
    }

    // ---- integrate
    const body = { x: this.x, y: this.y, w: this.w, h: this.h, vx: this.vx, vy: this.vy, dropTimer: this.dropTimer };
    const res = moveBody(body, world.colliders, dt);
    this.x = body.x; this.y = body.y; this.vx = body.vx; this.vy = body.vy;

    this.wasOnGround = this.onGround;
    this.onGround = res.grounded;
    this.groundBlock = res.ground;

    if (this.onGround) {
      this.coyote = P.coyoteTime;
      if (!this.wasOnGround) {
        const speed = res.landedSpeed;
        this.squash = clamp(1 - speed / 2600, 0.68, 1);
        if (speed > P.landingDustSpeed) world.onPlayerLand(this, speed);
        this.detachGrapple(false);
      }
    } else if (this.wasOnGround && this.vy >= 0) {
      this.coyote = P.coyoteTime;
    }

    if (this.x < -20) { this.x = -20; this.vx = Math.max(0, this.vx); }
    if (this.x + this.w > world.arena.w + 20) { this.x = world.arena.w + 20 - this.w; this.vx = Math.min(0, this.vx); }

    this.squash += (1 - this.squash) * Math.min(1, dt * 11);
    if (this.onGround && Math.abs(this.vx) > 20) this.runPhase += dt * (6 + Math.abs(this.vx) * 0.028);
    else this.runPhase = 0;
  }

  // --------------------------------------------------------------- abilities
  handleAbilities(dt, input, world) {
    const B = BALANCE;

    // ---- Shield (Q / B)
    if (input.pressed('shield') && this.shieldCd <= 0 && this.hitstun <= 0) {
      this.shieldT = B.shield.duration;
      this.shieldCd = this.cooldown(B.shield.cooldown);
      this.shieldPool = B.shield.absorb + this.mods.shieldAbsorbBonus;
      world.onShieldUp(this);
    }

    // ---- Weapon swap (E / RB)
    if (input.pressed('melee') && this.swapT <= 0 && !this.carryingKit) {
      this.weapon = this.weapon === WEAPON.BLASTER ? WEAPON.BLADE : WEAPON.BLASTER;
      this.swapT = B.melee.swapTime;
      this.swingT = 0;
      if (this.weapon === WEAPON.BLASTER && this.ammo <= 0) this.startReload(world);
      world.onWeaponSwap(this);
    }

    // ---- Tornado ultimate (R / Y)
    if (input.pressed('ult') && this.ultCd <= 0 && this.hitstun <= 0 && !this.repairing) {
      this.ultCd = this.cooldown(B.vortex.cooldown);
      this.stats.ults++;
      this.breakSpawnProtection();
      world.castVortex(this);
    }

    // ---- Grapple (F / X)
    if (input.pressed('grapple') && !this.repairing) {
      if (this.grapple) this.detachGrapple(true);
      else if (this.grappleCd <= 0 && this.hitstun <= 0) this.fireGrapple(world);
    }
    this.updateGrapple(dt, input, world);

    // ---- Build platform (RMB / LT)
    if (input.pressed('build') && this.platformCd <= 0 && !this.repairing) {
      if (world.tryBuildPlatform(this)) {
        this.platformCd = this.cooldown(B.platform.cooldown);
        this.stats.platforms++;
      } else {
        world.onBuildDenied(this);
      }
    }
  }

  fireGrapple(world) {
    const G = BALANCE.grapple;
    // Straight along the aim vector — wherever the stick or cursor points.
    this.grapple = {
      phase: 'flying',
      x: this.cx, y: this.cy,
      vx: this.aimX * G.hookSpeed, vy: this.aimY * G.hookSpeed,
      originX: this.cx, originY: this.cy,
      anchorX: 0, anchorY: 0,
      t: 0,
      attachedTo: null,
    };
    this.grappleCd = this.cooldown(G.cooldown);
    world.onGrappleFire(this);
  }

  updateGrapple(dt, input, world) {
    const g = this.grapple;
    if (!g) return;
    const G = BALANCE.grapple;
    g.t += dt;

    if (g.phase === 'flying') {
      const nx = g.x + g.vx * dt;
      const ny = g.y + g.vy * dt;
      // Only real geometry is grappleable — background decor has no collider.
      const hit = raycast(g.x, g.y, nx, ny, world.colliders, (c) => c.alive !== false);
      if (hit) {
        g.phase = 'attached';
        g.anchorX = hit.x;
        g.anchorY = hit.y;
        g.attachedTo = hit.collider;
        g.t = 0;
        // The catch itself arrests the fall — that is the whole point.
        this.vy = Math.min(this.vy, 170);
        world.onGrappleHit(this, hit.x, hit.y);
      } else {
        g.x = nx; g.y = ny;
        if (Math.hypot(g.x - g.originX, g.y - g.originY) > this.grappleRange) this.detachGrapple(false);
      }
      return;
    }

    if (g.attachedTo && g.attachedTo.alive === false) { this.detachGrapple(false); return; }
    if (g.t > G.maxAttachTime) { this.detachGrapple(true); return; }
    if (input.pressed('jump')) { this.detachGrapple(true); return; }

    const dx = g.anchorX - this.cx;
    const dy = g.anchorY - this.cy;
    const d = Math.hypot(dx, dy) || 1;
    if (d < G.releaseDistance && g.t > 0.14) { this.detachGrapple(true); return; }

    this.vx += (dx / d) * G.pullAccel * dt;
    this.vy += (dy / d) * G.pullAccel * dt;
    const sp = Math.hypot(this.vx, this.vy);
    if (sp > G.maxPullSpeed) {
      this.vx = (this.vx / sp) * G.maxPullSpeed;
      this.vy = (this.vy / sp) * G.maxPullSpeed;
    }
  }

  detachGrapple(withBoost) {
    if (!this.grapple) return;
    if (withBoost && this.grapple.phase === 'attached') {
      this.vx *= BALANCE.grapple.detachBoost;
      this.vy *= BALANCE.grapple.detachBoost;
    }
    this.grapple = null;
  }

  get grappleAttached() { return !!this.grapple && this.grapple.phase === 'attached'; }

  // ----------------------------------------------------------------- attack
  handleAttack(dt, input, world) {
    if (this.carryingKit) return;             // hands full
    if (this.swapT > 0) return;               // mid-swap

    if (this.weapon === WEAPON.BLADE) {
      this.updateSwing(world);
      if (input.pressed('attack') && this.swingCd <= 0 && this.hitstun <= 0 && !this.repairing) {
        this.swingT = BALANCE.melee.swingTime;
        this.swingCd = BALANCE.melee.swingCooldown;
        this.swingAngle = this.aimAngle;
        this.swingHit = false;
        this.breakSpawnProtection();
        world.onMeleeSwing(this);
      }
      return;
    }

    const B = BALANCE.blaster;
    if (input.pressed('attack') && this.ammo <= 0 && this.reloadT <= 0) this.startReload(world);
    if (input.held('attack') && this.fireCd <= 0 && this.reloadT <= 0 && this.hitstun <= 0 && !this.repairing) {
      if (this.ammo > 0) this.fire(world);
      else this.startReload(world);
    }
    if (this.ammo <= 0 && this.reloadT <= 0) this.startReload(world);
  }

  /** The arc lands partway through the animation, not on the press. */
  updateSwing(world) {
    if (this.swingT <= 0 || this.swingHit) return;
    const M = BALANCE.melee;
    const elapsed = M.swingTime - this.swingT;
    if (elapsed >= M.hitAt) {
      this.swingHit = true;
      world.resolveMeleeSwing(this);
    }
  }

  startReload(world) {
    if (this.reloadT > 0 || this.ammo >= BALANCE.blaster.magazine) return;
    if (this.weapon !== WEAPON.BLASTER) return;
    this.reloadT = BALANCE.blaster.reloadTime * this.mods.reloadMult;
    world.onReloadStart(this);
  }

  fire(world) {
    const B = BALANCE.blaster;
    const m = this.muzzle();
    const spread = (world.rng.next() - 0.5) * B.spread * 2;
    const a = this.aimAngle + spread;
    world.spawnProjectile(m.x, m.y, Math.cos(a) * B.projectileSpeed, Math.sin(a) * B.projectileSpeed, this.index);
    this.ammo--;
    this.fireCd = B.fireInterval;
    this.stats.shots++;
    this.vx -= m.ax * B.selfRecoil;
    this.breakSpawnProtection();
    world.onShoot(this, m);
  }

  breakSpawnProtection() {
    if (this.spawnProtect > 0) this.spawnProtect = 0;
  }

  // ---------------------------------------------------------------- combat
  /** @returns {number} damage actually applied. */
  takeDamage(amount, fromIndex, kbX, kbY, world, opts = {}) {
    if (!this.alive) return 0;
    if (this.protectedFromDamage && !opts.ignoreProtection) return 0;

    let applied = amount;
    let kbMult = 1;

    if (this.shieldT > 0) {
      const S = BALANCE.shield;
      applied = amount * (1 - S.damageReduction);
      kbMult = 1 - S.knockbackReduction;
      this.shieldPool -= amount;
      world.onShieldHit(this);
      if (this.shieldPool <= 0) {
        this.shieldT = 0;
        this.hitstun = Math.max(this.hitstun, S.breakStun);
        world.onShieldBreak(this);
      }
    }

    const scale = this.knockbackScale * world.knockbackBonus;
    if (kbX || kbY) {
      this.vx += kbX * scale * kbMult;
      if (kbY) this.vy = Math.min(this.vy, 0) + kbY * scale * kbMult;
      this.detachGrapple(false);
    }

    if (applied > 0) {
      this.hp = Math.max(0, this.hp - applied);
      this.hitFlash = 1;
      this.hitstun = Math.max(this.hitstun, BALANCE.player.hitstunMax * (opts.stunScale ?? 1));
      this.lastAttacker = fromIndex;
      this.interruptRepair(world);

      if (this.carryingKit) {
        this.kitDamageTaken += applied;
        if (this.kitDamageTaken >= BALANCE.repairKit.dropDamageThreshold) world.dropKit(this, true);
      }
      world.onPlayerHurt(this, applied, fromIndex);
      if (this.hp <= 0) world.killPlayer(this, fromIndex, opts.cause || 'damage');
    }
    return applied;
  }

  /**
   * Cancels an in-progress repair. The lockout matters: without it the player
   * is still holding the interact key, so the repair would silently restart on
   * the very next frame and the interruption would mean nothing.
   */
  interruptRepair(world) {
    if (this.repairing) {
      this.repairing = false;
      this.repairT = 0;
      this.repairLockout = 0.75;
      world.onRepairInterrupted(this);
    }
  }

  updateTrail(dt) {
    if (Math.hypot(this.vx, this.vy) > 430) {
      this.trail.push({ x: this.cx, y: this.cy, life: 0.24, max: 0.24 });
      if (this.trail.length > 14) this.trail.shift();
    }
    for (let i = this.trail.length - 1; i >= 0; i--) {
      this.trail[i].life -= dt;
      if (this.trail[i].life <= 0) this.trail.splice(i, 1);
    }
  }

  // ------------------------------------------------------------------- draw
  draw(ctx, time) {
    if (this.state === PLAYER_STATE.DEAD || this.state === PLAYER_STATE.ELIMINATED) return;
    const t = this.team;

    if (this.trail.length) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const p of this.trail) {
        ctx.globalAlpha = (p.life / p.max) * 0.32;
        ctx.fillStyle = t.primary;
        roundRect(ctx, p.x - this.w / 2, p.y - this.h / 2, this.w, this.h, 9);
        ctx.fill();
      }
      ctx.restore();
    }

    if (this.grapple) this.drawGrapple(ctx, t);

    const sx = 1 / this.squash;
    const sy = this.squash;
    const cx = this.cx;
    const footY = this.y + this.h;
    const flash = this.hitFlash;

    ctx.save();
    ctx.translate(cx, footY);
    ctx.scale(sx, sy);
    ctx.translate(-cx, -footY);

    this.drawHead(ctx, t, time, flash);

    ctx.restore();  // squash

    // Carrying a repair kit stows the weapons — the HUD has always said so, and
    // at this art size a rifle still in hand reads as a bug.
    if (!this.carryingKit) {
      if (this.weapon === WEAPON.BLADE) this.drawBlade(ctx, t, time);
      else this.drawBlaster(ctx, t);
    }

    if (this.carryingKit) this.drawCarriedKit(ctx, time);
    if (this.shieldT > 0) this.drawShield(ctx, time, t);
    if (this.spawnProtect > 0) this.drawSpawnProtection(ctx, time, t);
    if (this.reloadT > 0) this.drawReloadRing(ctx);
    if (this.swapT > 0) this.drawSwapRing(ctx, t);
  }

  /** The bot head, plus the ground glow and thruster wash that sell the hover. */
  drawHead(ctx, t, time, flash) {
    const cx = this.cx;
    // A small idle bob so a standing fighter still reads as hovering, damped
    // in the air where the arc is already doing that job.
    const bob = Math.sin(time * 3.1 + this.index * 1.7) * (this.onGround ? 1.6 : 0.7);
    const cy = this.y + this.h / 2 + bob;

    // Thruster wash on whatever is underneath.
    if (this.onGround) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(cx, this.y + this.h, 0, cx, this.y + this.h, 22);
      g.addColorStop(0, hexA(t.primary, 0.3));
      g.addColorStop(1, hexA(t.primary, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(cx, this.y + this.h, 22, 7, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    const drawn = drawSprite(ctx, HEAD_SPRITE[this.index], cx, cy, HEAD_H, {
      flipX: this.facing < 0,
      flash,
      glow: hexA(t.primary, 0.5),
      glowBlur: 14,
    });
    if (!drawn) this.drawFallbackBody(ctx, t, flash);
  }

  /** Used only if the sprite never loaded — keeps the game playable. */
  drawFallbackBody(ctx, t, flash) {
    const bodyH = this.h * 0.72;
    const bodyY = this.y + this.h - bodyH;
    ctx.save();
    const grad = ctx.createLinearGradient(0, bodyY, 0, bodyY + bodyH);
    grad.addColorStop(0, t.accent);
    grad.addColorStop(0.4, t.primary);
    grad.addColorStop(1, t.secondary);
    ctx.fillStyle = flash > 0.02 ? `rgba(255,255,255,${0.4 + flash * 0.6})` : grad;
    roundRect(ctx, this.x, bodyY, this.w, bodyH, 11);
    ctx.fill();
    ctx.strokeStyle = hexA('#040a1c', 0.55);
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  /**
   * Weapons are a detached gloved hand that floats out along the aim vector and
   * rotates with it. Past vertical the sprite is mirrored rather than rotated
   * through, so the gun never ends up upside down.
   */
  weaponTransform() {
    const cx = this.cx + this.aimX * HAND_REACH;
    const cy = this.cy + HAND_DROP + this.aimY * HAND_REACH;
    return { cx, cy, flipY: Math.abs(this.aimAngle) > Math.PI / 2 };
  }

  drawBlaster(ctx, t) {
    const { cx, cy, flipY } = this.weaponTransform();
    const art = WEAPON_ART.blaster;
    const ok = drawSprite(ctx, 'blaster', cx, cy, WEAPON_H.blaster, {
      rotate: this.aimAngle,
      flipY,
      pivot: art.pivotX,
      pivotY: art.pivotY,
      flash: this.hitFlash,
    });
    if (ok) return;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(this.aimAngle);
    ctx.fillStyle = '#2b3557';
    roundRect(ctx, 0, -4, 24, 8, 3);
    ctx.fill();
    ctx.fillStyle = hexA(t.accent, 0.95);
    roundRect(ctx, 17, -2.5, 7, 5, 2);
    ctx.fill();
    ctx.restore();
  }

  drawBlade(ctx, t, time) {
    const M = BALANCE.melee;
    const originY = this.cy - 2;
    let ang = this.aimAngle;
    let len = 40;
    let alpha = 1;
    let lunge = 0;

    if (this.swingT > 0) {
      // Sweep the blade across the arc over the animation.
      const k = 1 - this.swingT / M.swingTime;
      ang = this.swingAngle - M.halfAngle + M.halfAngle * 2 * k;
      len = M.reach * (0.7 + 0.3 * Math.sin(k * Math.PI));
      // …and throw the arm out with it, so the point actually gets near the
      // far edge of the arc while the arc is live.
      lunge = BLADE_LUNGE * Math.sin(k * Math.PI);

      // Arc smear
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const sweep = ctx.createRadialGradient(this.cx, originY, M.reach * 0.25, this.cx, originY, M.reach);
      sweep.addColorStop(0, hexA(t.accent, 0));
      sweep.addColorStop(0.75, hexA(t.accent, 0.28 * (1 - k)));
      sweep.addColorStop(1, hexA('#ffffff', 0.34 * (1 - k)));
      ctx.fillStyle = sweep;
      ctx.beginPath();
      ctx.moveTo(this.cx, originY);
      ctx.arc(this.cx, originY, M.reach, this.swingAngle - M.halfAngle, ang);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    } else {
      alpha = 0.95;
    }

    // The hand rides the swing arc, not the aim, so the sweep and the blade
    // stay locked together.
    const reach = HAND_REACH + lunge;
    const hx = this.cx + Math.cos(ang) * reach;
    const hy = originY + HAND_DROP + Math.sin(ang) * reach;
    const art = WEAPON_ART.blade;
    if (drawSprite(ctx, 'blade', hx, hy, WEAPON_H.blade, {
      rotate: ang,
      flipY: Math.abs(ang) > Math.PI / 2,
      pivot: art.pivotX,
      pivotY: art.pivotY,
      alpha,
      flash: this.hitFlash,
    })) return;

    ctx.save();
    ctx.translate(this.cx, originY);
    ctx.rotate(ang);
    ctx.globalAlpha = alpha;
    // Hilt
    ctx.fillStyle = '#2b3557';
    roundRect(ctx, 0, -3.5, 14, 7, 3);
    ctx.fill();
    // Blade
    const g = ctx.createLinearGradient(12, 0, len, 0);
    g.addColorStop(0, hexA(t.accent, 0.95));
    g.addColorStop(0.6, '#ffffff');
    g.addColorStop(1, hexA(t.primary, 0.9));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(12, -5);
    ctx.lineTo(len - 8, -3.2);
    ctx.lineTo(len, 0);
    ctx.lineTo(len - 8, 3.2);
    ctx.lineTo(12, 5);
    ctx.closePath();
    ctx.fill();
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = hexA(t.accent, 0.7);
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
    ctx.restore();
  }

  drawGrapple(ctx, t) {
    const g = this.grapple;
    const tipX = g.phase === 'attached' ? g.anchorX : g.x;
    const tipY = g.phase === 'attached' ? g.anchorY : g.y;
    const dx = tipX - this.cx;
    const dy = tipY - this.cy;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const sag = g.phase === 'attached' ? 0 : Math.min(18, len * 0.06);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = hexA(t.accent, 0.9);
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(this.cx, this.cy);
    ctx.quadraticCurveTo(
      (this.cx + tipX) / 2 + nx * sag, (this.cy + tipY) / 2 + ny * sag + sag,
      tipX, tipY,
    );
    ctx.stroke();
    ctx.strokeStyle = hexA('#ffffff', 0.5);
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = hexA(t.accent, 0.95);
    ctx.beginPath();
    ctx.arc(tipX, tipY, g.phase === 'attached' ? 7 : 5, 0, TAU);
    ctx.fill();
    if (g.phase === 'attached') {
      ctx.strokeStyle = hexA('#ffffff', 0.6);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(tipX, tipY, 11 + Math.sin(g.t * 18) * 2, 0, TAU);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawShield(ctx, time, t) {
    const S = BALANCE.shield;
    const k = clamp(this.shieldT / S.duration, 0, 1);
    const poolK = clamp(this.shieldPool / (S.absorb + this.mods.shieldAbsorbBonus), 0, 1);
    const r = this.shieldRadius * (0.92 + 0.08 * Math.sin(time * 9)) * (0.55 + 0.45 * Math.min(1, k * 5));

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // Solid, obvious bubble — you should never wonder whether it is up.
    const g = ctx.createRadialGradient(this.cx, this.cy, r * 0.25, this.cx, this.cy, r);
    g.addColorStop(0, hexA(t.shield, 0.05));
    g.addColorStop(0.62, hexA(t.shield, 0.16 + 0.14 * poolK));
    g.addColorStop(0.9, hexA(t.shield, 0.34 + 0.3 * poolK));
    g.addColorStop(1, hexA('#ffffff', 0.22 + 0.35 * poolK));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(this.cx, this.cy, r, 0, TAU);
    ctx.fill();

    // Hex facets
    ctx.strokeStyle = hexA('#ffffff', 0.22 * poolK + 0.08);
    ctx.lineWidth = 1.3;
    for (let i = 0; i < 8; i++) {
      const a0 = (i / 8) * TAU + time * 0.6;
      ctx.beginPath();
      ctx.arc(this.cx, this.cy, r * 0.9, a0, a0 + 0.42);
      ctx.stroke();
    }

    // Rim, thickness tracks the remaining absorb pool
    ctx.strokeStyle = hexA(t.shield, 0.55 + 0.45 * poolK);
    ctx.lineWidth = 2 + poolK * 3;
    ctx.beginPath();
    ctx.arc(this.cx, this.cy, r, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = hexA('#ffffff', 0.5 * poolK);
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
  }

  drawSpawnProtection(ctx, time, t) {
    const k = this.spawnProtect / BALANCE.player.spawnProtection;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.35 + 0.35 * Math.abs(Math.sin(time * 8));
    ctx.strokeStyle = hexA('#ffffff', 0.9);
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]);
    ctx.lineDashOffset = -time * 40;
    ctx.beginPath();
    ctx.arc(this.cx, this.cy, this.h * 0.72 + (1 - k) * 4, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  drawCarriedKit(ctx, time) {
    const bx = this.cx - this.facing * 16;
    const by = this.y + 8;
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(Math.sin(time * 6 + this.index) * 0.08);
    ctx.fillStyle = '#1d3b4d';
    roundRect(ctx, -11, -10, 22, 20, 4);
    ctx.fill();
    ctx.strokeStyle = '#7dffcf';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = hexA('#7dffcf', 0.7 + 0.3 * Math.sin(time * 7));
    ctx.fillRect(-7, 4, 14, 2.5);
    ctx.restore();
  }

  drawReloadRing(ctx) {
    const k = 1 - this.reloadT / (BALANCE.blaster.reloadTime * this.mods.reloadMult);
    this._ring(ctx, k, this.team.accent, 'reload');
  }

  drawSwapRing(ctx, t) {
    const k = 1 - this.swapT / BALANCE.melee.swapTime;
    this._ring(ctx, k, '#ffd36e', 'swap');
  }

  _ring(ctx, k, color) {
    const y = this.y - 16;
    ctx.save();
    ctx.strokeStyle = 'rgba(10,16,32,0.7)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(this.cx, y, 9, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(this.cx, y, 9, -Math.PI / 2, -Math.PI / 2 + TAU * k);
    ctx.stroke();
    ctx.restore();
  }

  /** Ghost marker so a dead player still knows where their portal is. */
  drawRespawnMarker(ctx, portal, time) {
    if (this.state !== PLAYER_STATE.DEAD || !portal || portal.destroyed) return;
    const t = this.team;
    const x = portal.cx;
    const y = portal.groundY - 60;
    const k = clamp(1 - this.respawnT / portal.respawnTime, 0, 1);
    ctx.save();
    ctx.globalAlpha = 0.5 + 0.3 * Math.sin(time * 6);
    ctx.strokeStyle = hexA(t.accent, 0.9);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, 24, -Math.PI / 2, -Math.PI / 2 + TAU * k);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.font = '700 18px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff';
    ctx.fillText(Math.ceil(this.respawnT).toString(), x, y);
    ctx.restore();
  }

  /** Crosshair / aim indicator drawn for locally-controlled players. */
  drawAimIndicator(ctx, time) {
    if (!this.alive) return;
    const t = this.team;
    const d = 62;
    const x = this.cx + this.aimX * d;
    const y = this.cy + this.aimY * d;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.5;
    ctx.strokeStyle = hexA(t.accent, 0.9);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, TAU);
    ctx.stroke();
    ctx.globalAlpha = 0.28;
    for (let i = 1; i <= 3; i++) {
      const k = i / 4;
      ctx.beginPath();
      ctx.arc(this.cx + this.aimX * d * k, this.cy + this.aimY * d * k, 1.6, 0, TAU);
      ctx.fillStyle = hexA(t.accent, 0.9);
      ctx.fill();
    }
    ctx.restore();
  }
}
