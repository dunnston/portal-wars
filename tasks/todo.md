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

---

# v2.1 — UI modernisation pass (branch `feat/ui-modern-polish`)

Implements the `Portal Wars UI` design handoff: icon treatment **1A**, HUD
**1D**, upgrade screen **1E**. Main menu explicitly out of scope.

Design frame is 1480×832; the arena is 1600×900 — the same 16:9, so every
design value is scaled by a single factor (`S()` in `config/uiTheme.js`).

## Plan
- [x] Self-host Baloo 2 + Nunito (latin subset, variable) and gate first frame
      on font load so canvas text never draws in the fallback face
- [x] `config/uiTheme.js` — design tokens, scale helper, per-player UI palette
- [x] `ui/icons.js` — the 9 handoff glyphs as SVG path data rendered through
      `Path2D`, plus `clock` / `wrench` / `ammo` authored to match, sprite-cached
- [x] Ability bar → 1A/1D: 64px tiles, key caps, radial cooldown sweep
- [x] HUD status plates → 1D: header + round dots, health, portal integrity,
      ammo pips, caption. Keep every game-only state (respawn, eliminated,
      protected, portal destroyed, blade, reload, repair kit)
- [x] HUD centre → 1D: ROUND label, tabular timer, diamond round track
- [x] Upgrade screen → 1E: heading, turn pill, 3 cards, input legend
- [x] Shared surfaces (panels, key caps, menu rows, headings) onto the same
      tokens so the un-designed screens don't read as a different game
- [x] Verify: headless test suite green, zero console errors, screenshots of
      HUD + upgrade screen

## Characters (added mid-pass)
- [x] Trim + downscale the four reference images into `assets/sprites`
      (5.7MB of raw art → 170KB of game sprites)
- [x] `engine/sprites.js` — loader, silhouette cache for the damage flash,
      glove-anchored `drawSprite`
- [x] Fighters are a hovering bot head with a detached gloved hand; body, legs
      and cape removed. Hitbox stays 30×44, so balance is untouched
- [x] Weapons anchored and scaled off the *glove*, not the image, so the hand is
      identical in size and position whichever weapon is out (`HAND_PX`)
- [x] Carrying a repair kit now actually hides the weapon, matching the HUD

### Known trade-off (superseded)
The two weapon images are framed at very different zoom levels — the blaster is
a long rifle in small hands, the blade a short knife in a large fist. Matching
the glove (which is what makes the character read as one person) therefore makes
the knife small relative to its 84px melee reach. `HAND_PX` in `player.js` is
the single dial. Re-exporting the knife art at the blaster's zoom would let both
read well at the same hand size.

## Weapon framing + authored music (this pass)
- [x] Blaster and blade hands drop to chest height (`HAND_DROP`) — anchored on
      the body centre, both weapons lay straight across the eye, and the eye is
      the only thing that says which way a fighter is facing
- [x] Blade sized off `melee.reach` instead of its glove, resolving the trade-off
      noted above: ~2.2× bigger, and it lunges (`BLADE_LUNGE`) through the swing so the
      point is out near the far edge of the arc while the arc is live
- [x] `Music/Portal Drift.mp3` on the menus, `Music/Portal Clash.mp3` in a match,
      crossfaded on the mode change; the synthesized loop stays as the fallback
      for a track that will not load
- [x] `.mp3` / `.ogg` added to the server's MIME table
- [x] Verify: in-game screenshots at rest and mid-swing, crossfade and fallback
      both exercised in the running game, zero console errors


## Tornado ultimate → authored art
- [x] Baked `blue-tornado.png` / `red-tornado.png` (3×3 reference sheets, 1.6MB
      each) down to `tornado-blue.png` / `tornado-red.png` — 450KB each, 6
      frames on a 3×2 grid: 5 spin cells ordered by silhouette similarity, then
      the lightning-strike cell
- [x] Stripped the dark semi-transparent speckle the references are covered in
      (faint + near-black = noise; the funnel's own dark interior is opaque, so
      it survives), re-packed each frame bottom-centred on a uniform cell
- [x] Downscaled 0.65 and posterised to 6 bits — at the size this draws in game
      it is indistinguishable from native, at a quarter of the bytes
- [x] `engine/sprites.js` grew grid-sheet support: `drawFrame` / `frameCount`,
      cell size divided out of the image so the two sheets need not match
- [x] `Vortex` draws the funnel as wide as `contains()` reaches, so the art and
      the pull agree. Telegraph tell, orbiting debris and the bolts all stay —
      the eye gradient, spiral arms and rim they duplicated are gone
- [x] The column straddles the fighters (`drawBehind` under, a 0.34 veil over),
      so a victim held in the eye reads as inside the storm
- [x] Frames cross-dissolve rather than cut: the references are variants, not a
      registered cycle (up to a quarter of the silhouette moves between any
      two), so a hard cut flickers. Held flat then crossed late, which keeps
      each frame crisp
- [x] Strike cell punched in additively while a bolt is live
- [x] Fallback eye + rim if the sheet never loads, matching how the fighter
      sprites and the music tracks degrade
- [x] Verify: 125/125 harness tests, zero console errors, in-game screenshots of
      every phase and of both team colours

### Loose ends
- `assets/sprites` still holds ~10MB of raw reference art (the four ChatGPT
  exports, `future-gun.png`, and the two tornado sheets). Nothing loads them —
  the manifest only names the baked files — but they will go into the repo if
  committed. Worth moving to an unversioned `art/` folder.
- `src/entities/tornado.js` is dead: nothing has imported it since the ultimate
  became `Vortex`, and it is now the second procedural funnel in the tree that
  does not draw.
