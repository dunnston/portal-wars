import { BALANCE } from '../config/balance.js';

/**
 * Between-round upgrades. Deliberately small: the point is a slight edge and a
 * meaningful choice, never a comeback-proof lead. Every value is a single
 * multiplier or +1 on the loser's own kit, so a 0-1 player can still take the
 * match 2-1.
 */
export const UPGRADES = [
  {
    id: 'cooldown', name: 'Quickened Runes', icon: 'clock',
    desc: 'Ability cooldowns −14%',
    blurb: 'Every ability returns sooner — the whole kit, not one slot.',
    apply: (m) => { m.cooldownMult *= BALANCE.upgrades.cooldownMult; },
  },
  {
    id: 'platform', name: 'Extra Conjury', icon: 'build',
    desc: '+1 platform charge',
    blurb: 'One more emergency floor before the cooldown catches up.',
    apply: (m) => { m.extraPlatformCharges += BALANCE.upgrades.extraPlatformCharge; },
  },
  {
    id: 'portal', name: 'Reinforced Rift', icon: 'portal',
    desc: `+${BALANCE.upgrades.portalBonusHp} portal integrity`,
    blurb: 'Your portal survives roughly two more clean hits.',
    apply: (m) => { m.portalBonusHp += BALANCE.upgrades.portalBonusHp; },
  },
  {
    id: 'repair', name: 'Field Engineer', icon: 'wrench',
    desc: 'Repairs complete 28% faster',
    blurb: 'Less time stood still at your portal, where you are easiest to hit.',
    apply: (m) => { m.repairSpeedMult *= BALANCE.upgrades.repairSpeedMult; },
  },
  {
    id: 'shield', name: 'Bulwark', icon: 'shield',
    desc: 'Shield absorbs more and covers more',
    blurb: 'A wider bubble that soaks more before it shatters.',
    apply: (m) => {
      m.shieldAbsorbBonus += BALANCE.upgrades.shieldAbsorbBonus;
      m.shieldRadiusBonus += BALANCE.upgrades.shieldRadiusBonus;
    },
  },
  {
    id: 'grapple', name: 'Longline', icon: 'grapple',
    desc: `+${BALANCE.upgrades.grappleRangeBonus} grapple range`,
    blurb: 'Reach the high platforms without a running start.',
    apply: (m) => { m.grappleRangeBonus += BALANCE.upgrades.grappleRangeBonus; },
  },
  {
    id: 'reload', name: 'Rapid Loader', icon: 'ammo',
    desc: 'Reload 25% faster',
    blurb: 'Fewer moments caught empty at close range.',
    apply: (m) => { m.reloadMult *= BALANCE.upgrades.reloadMult; },
  },
  {
    id: 'speed', name: 'Swiftstep', icon: 'boot',
    desc: '+9% movement speed',
    blurb: 'Stacks with every other movement bonus you hold.',
    apply: (m) => { m.moveSpeedMult *= BALANCE.upgrades.moveSpeedMult; },
  },
];

export function upgradeById(id) { return UPGRADES.find((u) => u.id === id); }

/** Three distinct offers, biased away from what the player already owns. */
export function rollOffers(mods, count = 3) {
  const owned = new Set(mods.taken || []);
  const pool = UPGRADES.filter((u) => !owned.has(u.id));
  const source = pool.length >= count ? pool : UPGRADES.slice();
  const out = [];
  const copy = source.slice();
  while (out.length < count && copy.length) {
    out.push(copy.splice(Math.floor(Math.random() * copy.length), 1)[0]);
  }
  return out;
}

export function applyUpgrade(mods, upgrade) {
  upgrade.apply(mods);
  mods.taken.push(upgrade.id);
}
