/**
 * balance.js — every gameplay-tuning number in the game.
 *
 * Nothing in here is derived from anything else at import time, so the whole
 * object can be edited live from the console (`window.PW.BALANCE`) and the next
 * round will pick the new values up.
 */

export const ARENA_W = 1600;
export const ARENA_H = 900;

export const BALANCE = {
  // ---------------------------------------------------------------- movement
  player: {
    w: 30,
    h: 44,
    maxRunSpeed: 330,
    groundAccel: 3000,
    groundFriction: 3400,
    airAccel: 2000,
    airDrag: 420,
    gravity: 2150,
    fallGravityMult: 1.28,      // heavier once falling — snappier arcs
    maxFallSpeed: 1250,
    jumpVelocity: -790,         // ~145px peak
    jumpCutMultiplier: 0.42,    // variable jump height on early release
    coyoteTime: 0.10,
    jumpBuffer: 0.13,
    dropThroughTime: 0.22,
    hitstunMax: 0.28,
    hitstunControlLoss: 0.55,   // fraction of hitstun with no input authority
    maxHp: 100,
    respawnTime: 2.0,
    respawnTimeDamaged: 2.6,
    respawnTimeCritical: 3.4,
    spawnProtection: 1.8,
    landingDustSpeed: 240,      // min fall speed that kicks up dust
  },

  // Knockback scales up as a player gets hurt (platform-fighter flavour) but
  // never so much that a single clean hit is lethal from full health.
  knockback: {
    scaleAtFullHp: 1.0,
    scaleAtZeroHp: 1.75,
    overtimeBonusMax: 0.35,     // added linearly across overtime
  },

  // ---------------------------------------------------------------- blaster
  blaster: {
    magazine: 12,
    fireInterval: 0.155,
    reloadTime: 1.15,
    damage: 9,
    // Free 360° aim made portals far easier to hit than the old three-lane
    // aim did, so a portal now costs ~67 clean hits (~16s of uncontested fire).
    portalDamage: 6,
    platformDamage: 12,
    projectileSpeed: 940,
    projectileLife: 1.4,
    projectileRadius: 6,
    knockbackX: 205,
    knockbackY: -120,
    selfRecoil: 26,
    spread: 0.018,              // radians, applied to the free 360° aim
  },

  // ---------------------------------------------------------------- melee
  // A weapon *mode*, not a one-off attack: swap costs time, so committing to
  // the blade means giving up ranged pressure until you swap back.
  melee: {
    swapTime: 0.55,
    swingTime: 0.30,
    swingCooldown: 0.52,
    hitAt: 0.10,                // seconds into the swing that the arc lands
    reach: 84,
    halfAngle: 0.85,            // radians either side of the aim direction
    damage: 26,
    portalDamage: 10,
    platformDamage: 60,
    knockbackX: 370,
    knockbackY: -255,
    deflectRadius: 78,          // a swing swats enemy shots out of the air
  },

  // ---------------------------------------------------------------- abilities
  shield: {
    duration: 1.7,
    cooldown: 8.0,
    absorb: 48,                 // damage pool before it shatters
    damageReduction: 0.85,
    knockbackReduction: 0.7,
    radius: 42,
    breakStun: 0.18,
  },

  // ------------------------------------------------------- tornado (ULTIMATE)
  // Telegraph -> suck in -> lightning storm -> eject. Long cooldown, high
  // impact, and a grapple is the victim's way out.
  vortex: {
    cooldown: 24,
    telegraph: 0.45,            // visible wind-up so it can be reacted to
    castRange: 235,             // max distance from the caster to the eye
    radius: 158,
    suckTime: 1.0,
    stormTime: 1.0,
    suckAccel: 2400,
    maxSuckSpeed: 620,
    suckDamping: 9,             // radial damping near the eye, so victims settle
    holdRadius: 30,             // victims orbit this close during the storm
    boltInterval: 0.2,
    boltDamage: 6,
    ejectSpeed: 800,
    ejectUp: -640,
    grappleResist: 0.42,        // pull multiplier while the victim is grappling
    projectileShred: true,
  },

  grapple: {
    range: 355,
    cooldown: 5.0,
    hookSpeed: 1700,
    pullAccel: 3100,
    maxPullSpeed: 760,
    releaseDistance: 34,
    maxAttachTime: 1.9,
    detachBoost: 1.06,
  },

  // Platforms drop straight under you and evaporate almost immediately, so
  // they are an emergency floor and a mid-air pivot, not construction.
  platform: {
    w: 118,
    h: 16,
    lifetime: 2.0,
    warnTime: 1.0,              // starts flashing with this long left
    cooldown: 3.5,
    maxActive: 2,
    hp: 45,
    spawnGap: 2,                // px below the builder's feet
  },

  // ---------------------------------------------------------------- portals
  portal: {
    w: 74,
    h: 112,
    maxHp: 400,
    damagedAt: 0.66,            // hp fraction thresholds
    criticalAt: 0.30,
    passiveRegenDelay: 18,      // seconds without damage before trickle
    passiveRegenRate: 1.2,      // hp/sec, capped below the next state up
    passiveRegenCap: 0.66,      // never trickles past "damaged"
    hitFlash: 0.14,
  },

  // ---------------------------------------------------------------- items
  repairKit: {
    firstSpawnDelay: 12,
    respawnDelay: 26,
    dropRespawnDelay: 14,       // after being lost to the void
    carrySpeedMult: 0.86,
    dropDamageThreshold: 18,    // cumulative damage while carrying -> drop
    repairTime: 3.0,
    repairAmount: 155,          // ~39% of a full portal
    repairAmountOvertime: 78,
    throwVx: 210,
    throwVy: -330,
    pickupRadius: 34,
  },

  healthPack: {
    heal: 42,
    firstSpawnDelay: 6,
    respawnDelay: 20,
    pickupRadius: 30,
  },

  // ---------------------------------------------------------------- match
  match: {
    roundsToWin: 2,
    countdown: 3.0,
    overtimeWarnAt: 75,         // seconds into the round
    overtimeAt: 90,
    roundEndDelay: 2.4,
    slowMoOnFinalKill: 1.3,     // real seconds
    slowMoScale: 0.28,
  },

  overtime: {
    // Piecewise void height keyframes: [secondsIntoOvertime, voidSurfaceY]
    // Home island tops sit at y=680, the centre island at y=480. The curve
    // drowns the low route first, then the bases (~t=100), then everything.
    // The final keyframe matters: without it the void stalls just below the
    // top-centre ledge and two survivors can stand there indefinitely.
    voidCurve: [
      [0, 890],
      [25, 800],
      [50, 700],
      [85, 665],
      [125, 280],
      [170, 90],
    ],
    portalInstabilityBase: 2.8,   // hp/sec at overtime start
    portalInstabilityMax: 7.0,    // hp/sec at full escalation
    instabilityRampTime: 75,
    repairEffectiveness: 0.5,
    kitSpawnMultiplier: 2.2,      // kits become rarer
    voidRiseSpeedCap: 90,         // px/sec, keeps the rise readable
  },

  // ---------------------------------------------------------------- upgrades
  net: {
    inputDelayFrames: 3,        // lockstep delay; ~50ms at 60Hz
    maxStallFrames: 600,        // 10s without peer input before we give up
    heartbeatMs: 1000,
  },

  upgrades: {
    cooldownMult: 0.86,
    extraPlatformCharge: 1,
    portalBonusHp: 55,
    repairSpeedMult: 0.72,
    shieldAbsorbBonus: 22,
    shieldRadiusBonus: 10,
    grappleRangeBonus: 85,
    reloadMult: 0.75,
    moveSpeedMult: 1.09,
  },

  // ---------------------------------------------------------------- feel
  feel: {
    shakeOnShoot: 1.1,
    shakeOnHit: 4.5,
    shakeOnPortalHit: 3.0,
    shakeOnPortalDestroy: 26,
    shakeOnDeath: 12,
    shakeOnShieldBreak: 7,
    hitFlashTime: 0.16,
    maxParticles: 900,
  },

  ai: {
    reactionTime: 0.13,
    aimError: 0.055,
    fireChance: 0.9,
    abilityCooldownJitter: 0.5,
    repathInterval: 0.35,
    ledgeLookahead: 46,
  },
};

/** Deep clone so a round can mutate a working copy without touching defaults. */
export function cloneBalance() {
  return structuredClone(BALANCE);
}
