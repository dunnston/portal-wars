# Portal Wars — v2: Controls, Abilities, Netcode

## Phase A — Foundations
- [x] `core/rng.js` seeded PRNG; gameplay randomness routed through `world.rng`
      (cosmetic randomness stays on `Math.random`)
- [x] `config/controls.js` v2: device-based bindings + per-device labels

## Phase B — Input v2 (device layer)
- [x] `KeyboardMouseDevice` (mouse aim, LMB fire, RMB build)
- [x] `GamepadDevice` (Xbox standard mapping, sticks + triggers, deadzones)
- [x] `PlayerInput` gains canonical `aimAngle` (replaces 3-lane up/flat/down aim)
- [x] Device assignment lobby; hot-plug detection; press-a-button-to-claim
- [x] Facing derives from aim

## Phase C — Abilities v2
- [x] Shield (Q / B) — stronger visible bubble
- [x] Melee (E / RB) — weapon-mode toggle, arc swing along aim, deflects shots
- [x] Grapple (F / X) — fires along the aim vector
- [x] Tornado ULT (R / Y) — telegraph → suck → lightning storm → eject,
      24s cooldown, grapple halves the pull
- [x] Ability bar: icon, per-device keybind, clockwise sweep, greyed + countdown

## Phase D — Platforms v2
- [x] Spawn directly under the player
- [x] 2s lifetime with a burning-fuse tell
- [x] Cooldown-gated (charges removed); "NO ROOM" cue when it can't fit

## Phase E — AI
- [x] 360° aiming, blade at knife range, ult over drops, platform self-rescue

## Phase F — Netcode (LAN)
- [x] Deterministic sim
- [x] `net/protocol.js` — input packing (bitfield + quantised axis + aim byte)
- [x] `net/session.js` — LocalSession + LockstepSession (input delay, stall,
      rolling checksums)
- [x] `net/transport.js` — WebSocket transport + room join
- [x] `server.js` — dependency-free RFC 6455 relay in the same process
- [x] Host / Join lobby with 4-letter room codes

## Phase G — Test
- [x] Harness extended to 125 assertions
- [x] Two-browser LAN match, bit-identical
- [x] Gamepad path via synthetic Gamepad API
- [x] Rebalance for 360° aim

---

## Review

### Bugs found by testing, not by reading
1. **`AiController.reset()` used `index` instead of `this.index`** — a
   ReferenceError that killed the match on start. Caught the first time solo
   mode was launched end to end.
2. **The vortex slingshotted victims straight through the eye.** 2900px/s² of
   inward pull with no braking meant they crossed the centre at speed and flew
   out the far side — the ultimate was *saving* people. Fixed with radial
   damping that rises toward the eye.
3. **The storm phase teleported victims into terrain.** Holding them by writing
   position directly meant that when the eye sat near the centre island the
   collider ejected them, and the lightning never connected. Rewritten as a
   velocity spring so terrain collisions still win.
4. **Ejecting from dead centre divided by ~zero**, producing no throw at all.
5. **The platform's "shrinking fill" used `destination-out`**, punching a hole
   through the whole scene rather than erasing the platform. Replaced with a
   burning fuse.
6. **The ability bar covered the under-centre ledge.** Moved the ledge up to
   y=782 and made the bar compact and faint.
7. **`tests/balance-probe.js` was still on the v1 input shape** — no `aimAngle`,
   `moveX` derived from removed `left`/`right` booleans. It silently reported
   AI-vs-AI rounds where nobody moved and nobody aimed. A stale *test* produced
   confident, completely wrong balance numbers.

### Balance outcome
Free 360° aim made everyone far deadlier: median rounds fell from 151s to 53s
and portals were melting in under 20 seconds. Retuned the portal (280 → 400 HP,
7 → 6 damage per shot) so an uncontested portal kill costs ~16s again.

- Median round **1:46**, longest **3:38** (hard-capped by the void)
- Overtime reached in **67%** of AI-vs-AI rounds
- No side bias (14–10 over 24 rounds)
- Every ability sees real use: ~4.3 ultimates, ~14 platforms, ~2.6 blade hits
  and ~2 repairs per player per round

### Verification
125/125 headless assertions. Zero console errors. A two-browser LAN match stayed
bit-identical across 1800+ frames of live combat — positions, health, portals,
weapon states and shot counts all matching, no desync flags.
