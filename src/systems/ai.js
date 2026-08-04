import { BALANCE } from '../config/balance.js';
import { findPath, nearestNode } from '../world/arena.js';
import { KIT_STATE } from '../entities/pickup.js';
import { WEAPON } from '../entities/player.js';
import { ACTIONS } from '../config/controls.js';
import { Rng } from '../core/rng.js';
import { clamp, dist, sign } from '../core/util.js';

/**
 * AiController — a goal selector plus a nav-graph follower.
 *
 * It exists to make the game testable and playable solo, so it is written for
 * legibility over strength: pick a goal every `repathInterval`, walk the graph
 * toward it, and layer reflexes (shield when shot at, blade at knife range,
 * grapple or drop a platform when falling, ult when someone is over a drop) on
 * top.
 */

const GOAL = {
  ATTACK_PORTAL: 'attack_portal',
  DEFEND: 'defend',
  GET_KIT: 'get_kit',
  REPAIR: 'repair',
  HEAL: 'heal',
  HUNT: 'hunt',
};

const DIFFICULTY = [
  { name: 'Rookie',   react: 0.30, aimError: 0.20, fireChance: 0.55, abilityUse: 0.35, retreatHp: 0.28, bladeRange: 70 },
  { name: 'Standard', react: 0.16, aimError: 0.11, fireChance: 0.85, abilityUse: 0.7,  retreatHp: 0.35, bladeRange: 95 },
  { name: 'Ruthless', react: 0.07, aimError: 0.05, fireChance: 0.97, abilityUse: 0.95, retreatHp: 0.42, bladeRange: 115 },
];

export class AiController {
  constructor(index, difficulty = 1, seed = 1) {
    this.index = index;
    this.cfg = DIFFICULTY[clamp(difficulty, 0, 2)];
    this.rng = new Rng((seed ^ (index + 1) * 0x9e3779b9) >>> 0);
    this.reset();
  }

  reset() {
    this.goal = GOAL.ATTACK_PORTAL;
    this.repathT = 0;
    this.reactT = 0;
    this.path = null;
    this.pathIdx = 0;
    this.stuckT = 0;
    this.lastX = 0;
    this.jumpCooldown = 0;
    this.jumpHoldT = 0;
    this.interactHold = 0;
    this.aimJitterT = 0;
    this.aimJitter = 0;
    this.target = null;
    this.desiredAim = this.index === 0 ? 0 : Math.PI;
  }

  update(dt, world, input) {
    const me = world.players[this.index];
    const enemy = world.enemyOf(me);
    const myPortal = world.portalOf(me);
    const enemyPortal = world.enemyPortalOf(me);

    for (const a of ACTIONS) input.state[a] = false;
    input.moveAxis = 0;

    if (!me.alive || world.phase !== 'playing') { input.aimAngle = this.desiredAim; return; }

    this.jumpCooldown = Math.max(0, this.jumpCooldown - dt);
    this.repathT -= dt;
    this.reactT -= dt;
    this.aimJitterT -= dt;
    if (this.aimJitterT <= 0) {
      this.aimJitterT = 0.18;
      this.aimJitter = (this.rng.next() - 0.5) * 2 * this.cfg.aimError;
    }

    if (this.repathT <= 0) {
      this.repathT = BALANCE.ai.repathInterval * this.rng.range(0.8, 1.3);
      this.chooseGoal(world, me, enemy, myPortal, enemyPortal);
      this.buildPath(world, me);
    }

    this.steer(dt, world, me, input);
    this.aimAndAttack(dt, world, me, enemy, enemyPortal, input);
    this.reflexes(dt, world, me, enemy, input);
    this.interact(dt, world, me, myPortal, input);

    input.aimAngle = this.desiredAim;
  }

  // ------------------------------------------------------------------ goals
  chooseGoal(world, me, enemy, myPortal, enemyPortal) {
    const kit = world.kit;
    const kitFree = kit.state === KIT_STATE.IDLE || kit.state === KIT_STATE.LOOSE;
    const hurt = me.hpFrac < this.cfg.retreatHp;
    const pack = this.bestHealthPack(world, me);

    if (me.carryingKit) {
      this.goal = myPortal.destroyed ? GOAL.HUNT : GOAL.REPAIR;
      this.target = myPortal.destroyed ? enemy : { x: myPortal.cx, y: myPortal.groundY };
      return;
    }

    if (kitFree && !myPortal.destroyed && myPortal.frac < 0.8) {
      this.goal = GOAL.GET_KIT;
      this.target = { x: kit.cx, y: kit.cy };
      return;
    }

    if (hurt && pack) {
      this.goal = GOAL.HEAL;
      this.target = { x: pack.cx, y: pack.cy };
      return;
    }

    if (!myPortal.destroyed && myPortal.frac < 0.55
        && enemy.alive && dist(enemy.cx, enemy.cy, myPortal.cx, myPortal.cy) < 320) {
      this.goal = GOAL.DEFEND;
      this.target = { x: myPortal.cx + (me.index === 0 ? 120 : -120), y: myPortal.groundY };
      return;
    }

    if (!enemyPortal.destroyed) {
      this.goal = GOAL.ATTACK_PORTAL;
      this.target = { x: enemyPortal.cx, y: enemyPortal.groundY };
      return;
    }

    this.goal = GOAL.HUNT;
    this.target = enemy.alive ? { x: enemy.cx, y: enemy.cy } : { x: world.arena.w / 2, y: 480 };
  }

  bestHealthPack(world, me) {
    let best = null;
    let bd = Infinity;
    for (const p of world.healthPacks) {
      if (!p.active || !p.alive) continue;
      const d = dist(me.cx, me.cy, p.cx, p.cy);
      if (d < bd) { bd = d; best = p; }
    }
    return bd < 900 ? best : null;
  }

  buildPath(world, me) {
    if (!this.target) return;
    const nav = world.arena.nav;
    const start = nearestNode(nav, me.cx, me.y + me.h);
    const goal = nearestNode(nav, this.target.x, this.target.y);
    this.path = findPath(nav, start, goal);
    this.pathIdx = 0;
  }

  // ---------------------------------------------------------------- movement
  steer(dt, world, me, input) {
    let wp = this.currentWaypoint(me);
    if (!wp) wp = this.target;
    if (!wp) return;

    const dx = wp.x - me.cx;
    const dy = wp.y - (me.y + me.h);

    if (Math.abs(dx) > 12) input.moveAxis = clamp(dx / 60, -1, 1);

    const wantJump =
      (dy < -26 && Math.abs(dx) < 210)
      || (this.gapAhead(world, me, dx) && Math.abs(dx) > 20)
      || (this.stuckT > 0.35);

    if (wantJump && me.onGround && this.jumpCooldown <= 0) {
      input.state.jump = true;
      this.jumpCooldown = 0.26;
      // Commit to a hold duration up front. Releasing jump early triggers the
      // variable-jump cut, and a one-frame tap only clears ~25px.
      this.jumpHoldT = dy < -40 || this.stuckT > 0.3 ? 0.36 : 0.15;
      this.stuckT = 0;
    }
    if (this.jumpHoldT > 0) {
      this.jumpHoldT -= dt;
      if (me.vy < 0 || me.onGround) input.state.jump = true;
    }

    if (dy > 90 && me.onGround && Math.abs(dx) < 60 && me.groundBlock && me.groundBlock.oneWay) {
      input.state.drop = true;
    }

    if (Math.abs(me.cx - this.lastX) < 1.2 && input.moveAxis !== 0) this.stuckT += dt;
    else this.stuckT = 0;
    this.lastX = me.cx;
  }

  currentWaypoint(me) {
    if (!this.path || this.pathIdx >= this.path.length) return null;
    while (this.pathIdx < this.path.length - 1) {
      const n = this.path[this.pathIdx];
      if (!n.block.alive) { this.pathIdx++; continue; }
      const near = Math.abs(n.x - me.cx) < 34 && Math.abs(n.y - (me.y + me.h)) < 60;
      if (!near) break;
      this.pathIdx++;
    }
    const node = this.path[this.pathIdx];
    if (!node || !node.block.alive) return null;
    return { x: node.x, y: node.y };
  }

  gapAhead(world, me, dx) {
    const look = BALANCE.ai.ledgeLookahead * (dx > 0 ? 1 : -1);
    const px = me.cx + look;
    const py = me.y + me.h + 6;
    for (const b of world.arena.blocks) {
      if (!b.alive) continue;
      if (px > b.x - 4 && px < b.x + b.w + 4 && py > b.y - 8 && py < b.y + 40) return false;
    }
    for (const p of world.platforms) {
      if (!p.alive) continue;
      if (px > p.x - 4 && px < p.x + p.w + 4 && py > p.y - 8 && py < p.y + 40) return false;
    }
    return true;
  }

  // ------------------------------------------------------------ aim + attack
  aimAndAttack(dt, world, me, enemy, enemyPortal, input) {
    const dEnemy = enemy.alive ? dist(me.cx, me.cy, enemy.cx, enemy.cy) : Infinity;
    const dPortal = enemyPortal.destroyed ? Infinity : dist(me.cx, me.cy, enemyPortal.cx, enemyPortal.cy);

    let tx = null;
    let ty = null;

    // Standing in front of the portal and duelling instead of shooting it is
    // how a round drags to overtime — commit to the objective when it's close.
    if (dPortal < 300 && dEnemy > 220) {
      tx = enemyPortal.cx; ty = enemyPortal.cy;
    } else if (dEnemy < 700) {
      tx = enemy.cx + enemy.vx * 0.14;          // lead the shot
      ty = enemy.cy + enemy.vy * 0.10;
    } else if (dPortal < 560) {
      tx = enemyPortal.cx; ty = enemyPortal.cy;
    }

    if (tx === null) {
      // Nothing to shoot: point where we're walking so the sprite reads right.
      if (input.moveAxis !== 0) this.desiredAim = input.moveAxis > 0 ? 0 : Math.PI;
      return;
    }

    this.desiredAim = Math.atan2(ty - me.cy, tx - me.cx) + this.aimJitter;

    if (me.carryingKit) return;

    // Knife range: swap to the blade, it hits far harder.
    const wantBlade = dEnemy < this.cfg.bladeRange && enemy.alive;
    if (wantBlade && me.weapon !== WEAPON.BLADE && me.swapT <= 0 && this.rng.chance(this.cfg.abilityUse)) {
      input.state.melee = true;
      return;
    }
    if (!wantBlade && dEnemy > this.cfg.bladeRange * 2.2 && me.weapon === WEAPON.BLADE && me.swapT <= 0) {
      input.state.melee = true;
      return;
    }

    if (me.weapon === WEAPON.BLADE) {
      if (dEnemy < BALANCE.melee.reach + 24 && me.swingCd <= 0) input.state.attack = true;
      return;
    }

    if (this.reactT <= 0 && this.rng.chance(this.cfg.fireChance)) {
      input.state.attack = true;
      this.reactT = this.cfg.react;
    }
  }

  // ---------------------------------------------------------------- reflexes
  reflexes(dt, world, me, enemy, input) {
    const use = this.cfg.abilityUse;
    const falling = !me.onGround && me.vy > 260;
    const belowDeck = me.y + me.h > 700;
    const overVoid = this.isVoidAt(world, me.cx, me.y + me.h + 60);

    // Falling toward the void: drop a floor, or hook something.
    if (falling && overVoid && me.platformCd <= 0 && me.vy > 300) {
      input.state.build = true;
      return;
    }
    if (falling && belowDeck && me.grappleCd <= 0 && !me.grapple) {
      const toCentre = sign(world.arena.w / 2 - me.cx) || 1;
      this.desiredAim = toCentre > 0 ? -0.75 : Math.PI + 0.75;
      input.state.grapple = true;
      return;
    }

    if (!enemy.alive) return;
    const d = dist(me.cx, me.cy, enemy.cx, enemy.cy);

    // Shield when an enemy is close and pointed at us.
    if (me.shieldCd <= 0 && d < 340 && this.rng.chance(use * dt * 6)) {
      const facingUs = sign(me.cx - enemy.cx) === sign(Math.cos(enemy.aimAngle));
      if (facingUs && (enemy.ammo > 0 || me.hpFrac < 0.5)) input.state.shield = true;
    }

    // The ultimate is worth most when the target has nothing solid beneath them.
    if (me.ultCd <= 0 && d < BALANCE.vortex.castRange + 60 && this.rng.chance(use * dt * 4)) {
      const dropBelow = this.isVoidAt(world, enemy.cx, enemy.y + enemy.h + 90);
      if (dropBelow || enemy.hpFrac < 0.55 || this.rng.chance(0.25)) {
        this.desiredAim = Math.atan2(enemy.cy - me.cy, enemy.cx - me.cx);
        input.state.ult = true;
      }
    }
  }

  isVoidAt(world, x, y) {
    if (y > world.voidY) return true;
    for (const b of world.arena.blocks) {
      if (!b.alive) continue;
      if (x > b.x && x < b.x + b.w && y > b.y - 40 && y < b.y + 120) return false;
    }
    return true;
  }

  // ---------------------------------------------------------------- interact
  interact(dt, world, me, myPortal, input) {
    const kit = world.kit;

    if (me.carryingKit) {
      const near = !myPortal.destroyed
        && Math.abs(me.cx - myPortal.cx) < myPortal.w * 0.9 + 20
        && Math.abs(me.cy - myPortal.cy) < myPortal.h * 0.85 + 26;
      if (near && myPortal.hp < myPortal.maxHp) {
        input.state.interact = true;            // hold to repair
        input.moveAxis = 0;
        input.state.attack = false;
      }
      return;
    }

    const pickable = (kit.state === KIT_STATE.IDLE || kit.state === KIT_STATE.LOOSE) && kit.dropTimer <= 0;
    if (pickable && dist(me.cx, me.cy, kit.cx, kit.cy) < BALANCE.repairKit.pickupRadius + 16) {
      // Tap, don't hold — `pressed()` needs a rising edge.
      this.interactHold += dt;
      input.state.interact = this.interactHold % 0.3 < 0.15;
    } else {
      this.interactHold = 0;
    }
  }
}

export { DIFFICULTY as AI_PROFILES };
