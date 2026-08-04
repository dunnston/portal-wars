# Portal Wars — Rift Arena

A fast, competitive 2D arena duel fought on floating islands above a hungry void.
Each fighter has a magical **portal** on their home island. While your portal
lives, you respawn forever — so simply killing your opponent isn't enough. Break
their portal first, *then* land the final blow.

Play solo against the CPU, local versus on one machine with two controllers, or
**LAN versus** on two computers over the same network.

Runs entirely in a modern browser. No engine, no build step, no dependencies —
vanilla ES modules and a Canvas 2D renderer.

![Combat](shots/v2-ult-storm.png)

---

## Running it

You need [Node.js](https://nodejs.org) 18+ (only to serve the files and relay LAN
matches — the game itself is plain client-side JavaScript).

```bash
node server.js
```

The server prints both a local and a network address:

```
  Local:   http://localhost:5273
  Network: http://192.168.1.224:5273   <- share this for LAN play
```

Open the local address to play. Tested in current Chrome, Edge and Firefox.

### Playing over LAN

1. One machine runs `node server.js` and reads out its **Network** address.
2. Both players open that address in a browser — *including the host*.
3. Host picks **LAN VERSUS → HOST A MATCH** and reads out the 4-letter code.
4. The other player picks **LAN VERSUS → JOIN A MATCH** and types the code.
5. Both choose a device, and the match starts.

Only the host machine needs to run the server. Everything — page, assets and the
match relay — is served from that one process on one port.

---

## Controls

Every player picks a device in the setup lobby: keyboard + mouse, or any
connected gamepad. Local versus normally means two pads, but a pad and the
keyboard works just as well.

| Action | Keyboard + Mouse | Xbox pad |
| --- | --- | --- |
| Move | `A` `D` | Left stick |
| Aim | Mouse | Right stick |
| Jump | `Space` | `A` |
| Drop through platform | `S` | Left stick ↓ |
| Attack (gun / blade) | Left mouse | `RT` |
| Swap gun ⇄ blade | `E` | `RB` |
| Build platform | Right mouse | `LT` |
| Shield | `Q` | `B` |
| Grappling hook | `F` | `X` |
| Tornado (ultimate) | `R` | `Y` |
| Interact / repair / drop | `Shift` | `LB` |
| Pause | `Esc` | `Start` |

Menus accept keyboard, mouse or a pad's D-pad and `A`/`B`. The on-screen ability
bar re-labels itself for whatever each player is holding.

Hold **jump** longer to jump higher. Hold **interact** at your own portal while
carrying a repair kit to repair it.

---

## How it plays

**Win a round** by destroying the enemy portal and then eliminating them. First
to two rounds wins the match.

### Aim and attack

You aim freely with the mouse or the right stick and attack wherever you point.

- **Blaster** — 12 rounds, short reload, moderate damage, *heavy* knockback.
  Knocking someone into the void is often better than shooting them dead, and
  knockback scales up as a target loses health. A full-health portal needs about
  **16 seconds of completely uncontested fire** to break, so committing to a
  portal is a real decision that gives the defender time to answer.
- **Blade** — swapping weapons costs half a second, then you swing a close-range
  arc that hits roughly three times as hard as a blaster shot, knocks back
  brutally, and **swats enemy projectiles out of the air**. Strong up close,
  useless at range — the swap is the trade-off.

### Abilities

- **Shield** — a bubble that soaks damage and most knockback for 1.7s, or until
  its absorption pool shatters.
- **Grappling hook** — fires along your aim and bites into real terrain,
  including your own platforms. The catch arrests your fall, so it's both your
  recovery tool and your only escape from an enemy ultimate.
- **Tornado (ultimate)** — a 24-second cooldown, and worth the wait. It marks a
  spot with a visible telegraph, then **drags** everyone nearby into the eye,
  **holds** them there while lightning tears through them (~30 damage), and
  finally **hurls** them out. Caught in one? Grapple — it halves the pull, and
  it's the difference between landing safely and landing nowhere.
- **Platform** — drops straight under your feet and lasts **two seconds**, with a
  burning fuse showing the time left. It's an emergency floor over the void, a
  mid-air pivot, or a shot-blocker — not a construction tool. It only fits where
  there's open space beneath you, so on solid ground it politely refuses.

### Items

- **Repair kits** spawn on the centre island. Carrying one stows your weapons and
  slows you slightly; you can still jump, grapple and shield. Take enough damage
  and you drop it — and *either* player can pick up a dropped kit. Repairing
  takes 3 uninterrupted seconds at your own portal and restores ~39% of its
  integrity. Damage or a tornado cancels it, with a short lockout so the
  interruption actually costs you.
- **Health packs** — one on the high centre ledge, two on the exposed low route.
  They pull you out of safety.

### The Rising Void

After **1:30** the void starts climbing. The low route drowns first, then the
bases. Portals take escalating instability damage, repairs only half-heal, and
kits become rare. Nobody stalls forever — and if it runs truly long, the void
swallows every surface and the last survivor takes the round.

Typical round: **~1:45**. Typical match: **5–8 minutes**.

### Between rounds

Each player secretly picks one small upgrade (the other looks away), then both
are revealed. Upgrades are deliberately modest — a single multiplier or +1 — so a
player who drops the first round can still take the match 2-1. Toggle the system
off in Settings if you'd rather play it straight. (Skipped in LAN matches, where
"look away" doesn't work.)

---

## Modes

- **Single Player** — you versus the CPU. Three difficulties (Rookie / Standard /
  Ruthless). The AI navigates with a nav graph, aims freely, swaps to the blade at
  knife range, dives portals, defends its own, drops platforms to catch itself
  over the void, saves its ultimate for enemies standing over a drop, and fetches
  repair kits.
- **Local Versus** — two players on one machine, each on their own device.
- **LAN Versus** — two computers on the same network.

---

## The arena

![Overtime](shots/overtime.png)

One authored map, "Rift Arena". Only the left half plus the centre pieces are
authored by hand — the right half is generated by mirroring, so the two bases are
provably fair. (Decorative variation is layered on afterwards and never touches
collision.)

Surfaces sit on ~100–130px steps and a full jump peaks at ~145px, so every gap is
clearable on foot. The grapple is a shortcut, never a requirement.

```
 y=268   top centre ......... high ground + health pack
 y=350   high bridges ....... flank route
 y=372   upper wings
 y=424   far ledges ......... drops in BEHIND the enemy portal
 y=480   centre island ...... repair kits spawn here
 y=492   step ledges
 y=580   mid wings
 y=616   base cover lips .... shields the lower portal from flat shots
 y=680   home islands ....... portals
 y=762   low wings .......... health packs
 y=782   under-centre ....... fastest and most exposed route
 y=890+  the void
```

Three distinct ways into each base: the **low route** (fast, exposed, first to
drown), the **mid route** (over the cover lip), and the **high route** — which
drops in *behind* the portal, bypassing the cover entirely. No single chokepoint
can be held.

---

## File structure

```
PortalWars/
├── index.html                 entry point
├── server.js                  static file server + LAN WebSocket relay
├── package.json
├── README.md
├── src/
│   ├── main.js                App: game loop, scene flow, match structure, lobbies
│   ├── styles.css
│   ├── config/
│   │   ├── balance.js         every tunable gameplay number
│   │   ├── controls.js        per-device bindings and labels
│   │   └── theme.js           team identities and palette
│   ├── core/
│   │   ├── input.js           device layer, action view, 360° aim
│   │   ├── rng.js             seeded PRNG (determinism for netplay)
│   │   ├── settings.js        localStorage-backed settings
│   │   ├── camera.js          trauma-based shake and punch zoom
│   │   └── util.js            math, curves, segment/rect intersection
│   ├── engine/
│   │   ├── physics.js         AABB movement, one-way platforms, raycasts
│   │   ├── particles.js       fixed-capacity particle pool
│   │   └── draw.js            canvas drawing primitives
│   ├── entities/
│   │   ├── player.js          movement, both weapons, all abilities
│   │   ├── vortex.js          the tornado ultimate
│   │   ├── portal.js          health, damage states, collapse
│   │   ├── projectile.js      pooled blaster shots
│   │   ├── tempPlatform.js    two-second conjured platforms
│   │   └── pickup.js          repair kit, health packs, void haze
│   ├── world/
│   │   ├── arena.js           map layout, mirroring, nav graph
│   │   └── render.js          sky, backdrop, islands
│   ├── systems/
│   │   ├── world.js           MatchWorld — one round of simulation
│   │   ├── ai.js              goal selection + nav-graph following
│   │   └── upgrades.js        between-round upgrade pool
│   ├── net/
│   │   ├── protocol.js        input packing, checksums
│   │   ├── session.js         LocalSession + LockstepSession
│   │   └── transport.js       WebSocket transport, room join
│   ├── ui/
│   │   ├── hud.js             health, portals, ammo, timers
│   │   ├── abilityBar.js      the bottom ability bar
│   │   ├── uiKit.js           canvas menu widgets
│   │   └── screens.js         title, how-to, controls, lobbies, results
│   └── audio/
│       └── audio.js           WebAudio synthesis — every sound and the music
├── tests/
│   ├── harness.js             125 headless system tests
│   └── balance-probe.js       AI-vs-AI pacing measurements
└── shots/                     screenshots
```

### Architecture notes

- **Gameplay code never sees a `KeyboardEvent` or a `Gamepad`.** It asks a
  `PlayerInput` view for logical actions plus a `moveAxis` and an `aimAngle`.
  Four different things fill that view — the keyboard/mouse device, a gamepad,
  the AI, and decoded network packets — and none of them know about each other.
- **Aim is a single angle.** Mouse position becomes an angle from the player;
  the right stick is already one. Everything downstream — shooting, the grapple,
  the blade arc, where the ultimate lands — reads only that angle, which also
  makes it one byte on the wire.
- **`MatchWorld` is rebuilt per round.** "Reset the map" and "rematch" are
  therefore trivially clean: throw the old world away.
- **The simulation is deterministic.** Every gameplay-affecting random draw goes
  through a seeded `Rng`; cosmetic randomness (particles, cloud drift, crack
  shapes) stays on `Math.random` because it never feeds back into state. That is
  what lets two machines with different effect settings stay frame-identical.
- **Fixed 1/60s timestep** with an accumulator, capped at 5 substeps.

### How LAN play works

Deterministic **lockstep with input delay**. Each peer packs its own input for
frame `N + 3` into three numbers (a 9-bit action field, a quantised move axis and
a quantised aim angle) and broadcasts it. A frame is simulated only when *both*
players' inputs for it are in hand; if the peer is late, both machines pause
together rather than guessing — no rollback, no rubber-banding. Every 60 frames
the peers exchange a world checksum, so a desync surfaces immediately instead of
silently drifting.

The relay is a ~180-line RFC 6455 implementation inside `server.js` (handshake,
single-frame text messages, ping/pong, close) that pairs two clients into a room
by code. It carries only input frames, which at 60Hz is a trickle.

`LockstepSession` talks to a transport interface, so swapping WebRTC data
channels in for internet play means writing one more class in `net/transport.js`
and changing nothing else.

---

## Testing

Open the game, then in the browser console:

```js
const t = await import('/tests/harness.js');
console.table(await t.runAll());
```

125 assertions covering movement (jump height, variable jump, analog stick,
drop-through), 360° aiming, both weapons and the swap, all four abilities,
platform placement/expiry/destruction, portal states and destruction, respawning
and spawn protection, elimination, void deaths, repair kits, health packs,
overtime, the AI, upgrades, the full round loop, **simulation determinism**,
**input serialisation**, and a 90-second button-mashing stability run.

Pacing measurements:

```js
const p = await import('/tests/balance-probe.js');
console.log(p.probe(20));   // 20 AI-vs-AI rounds
```

**Verified during development:** full matches through the real UI; two-player
local with a keyboard and a gamepad driving different players simultaneously;
every gamepad binding via a synthetic Gamepad API; and a **two-browser LAN match**
that stayed bit-identical across both machines for 1800+ frames of live combat
(positions, health, portals, weapon states and shot counts all matching, zero
desync flags).

---

## Configurable balance values

Everything lives in [`src/config/balance.js`](src/config/balance.js), grouped by
system. Nothing is derived at import time, so you can also edit it live from the
console via `window.PW.BALANCE` — the next round picks the new values up.

| Group | What it controls |
| --- | --- |
| `player` | size, run speed, acceleration/friction, gravity, jump velocity and cut, coyote time, jump buffer, hitstun, max HP, respawn times per portal state, spawn protection |
| `knockback` | scaling from full to zero health, plus the overtime bonus |
| `blaster` | magazine, fire interval, reload, damage vs players/portals/platforms, projectile speed and life, knockback, recoil, spread |
| `melee` | swap time, swing time and cooldown, arc reach and half-angle, damage vs players/portals/platforms, knockback, deflect radius |
| `shield` | duration, cooldown, absorption pool, damage and knockback reduction, radius, break stun |
| `vortex` | cooldown, telegraph, cast range, radius, suck/storm durations, pull acceleration and damping, hold radius, bolt interval and damage, eject force, grapple resistance |
| `grapple` | range, cooldown, hook speed, pull acceleration and max speed, release distance, max attach time, detach boost |
| `platform` | size, lifetime, warn time, cooldown, max active, HP, spawn gap |
| `portal` | size, max HP, damaged/critical thresholds, passive regen delay/rate/cap |
| `repairKit` | spawn delays, carry speed, drop-damage threshold, repair time and amounts, throw velocity, pickup radius |
| `healthPack` | heal amount, spawn and respawn delays, pickup radius |
| `match` | rounds to win, countdown, overtime warn/start times, round-end delay, final-kill slow motion |
| `overtime` | void height keyframes, portal instability rate and ramp, repair effectiveness, kit rarity, void rise cap |
| `net` | lockstep input delay, stall tolerance, heartbeat interval |
| `upgrades` | the magnitude of every between-round upgrade |
| `feel` | screen shake per event, hit flash, particle cap |
| `ai` | reaction time, aim error, fire chance, repath interval, ledge lookahead |

Device bindings are in [`src/config/controls.js`](src/config/controls.js); the
three AI difficulty profiles are at the top of
[`src/systems/ai.js`](src/systems/ai.js).

---

## Known limitations

- **LAN only, not internet.** The transport is abstracted and the simulation is
  deterministic, but there's no NAT traversal, matchmaking or public relay, so
  both machines must reach the same host on the same network.
- **No LAN rematch.** After a LAN match both players return to the menu and set
  up a new room. Re-syncing a rematch needs a handshake that isn't built yet.
- **LAN matches can't be paused** — the peer keeps simulating, so pausing would
  just stall both machines. `Esc` is ignored in a network match.
- **Between-round upgrades are skipped in LAN play**, since secret picks assume
  two people at one screen.
- **One map.** "Rift Arena" is the only arena.
- **No key rebinding UI.** Bindings are data in `src/config/controls.js` and easy
  to edit, but there's no in-game capture screen.
- **The AI is a good sparring partner, not a great one.** It reads the objective
  well and aims accurately, but it doesn't predict shots, bait cooldowns, or use
  platforms offensively.
- **Desktop-oriented.** The canvas scales to any desktop size and letterboxes
  cleanly, but there are no touch controls.
- **Audio is fully synthesized.** No recorded samples — a small WebAudio
  sequencer and synth palette. Deliberate (no licensing questions), but
  chiptune-flavoured rather than produced.
- **Portals cannot be rebuilt.** A destroyed portal stays destroyed, as designed.

---

## Suggested next steps

1. **Internet play.** The hard part is done — the sim is deterministic and the
   transport is behind an interface. What's missing is a WebRTC data-channel
   transport plus a small signalling service, and rollback (or a larger input
   delay) to tolerate 60ms+ round trips.
2. **LAN rematch and lobby persistence** — keep the room open after a match and
   re-seed the next one from the host.
3. **Key and button rebinding UI**, with per-device profiles saved alongside
   settings.
4. **A second and third map.** `createArena()` returns a plain description
   (blocks, spawns, item spots) and the nav graph is generated from it, so a new
   map is a data file plus a map-select screen.
5. **More ultimates.** The vortex proved the shape — telegraph, effect window,
   counterplay. A second ult to choose between would add real identity to a
   fighter.
6. **A stronger AI**: shot prediction, baiting cooldowns, offensive platform use,
   and deliberate kit denial.
7. **Spectator / replay.** Lockstep makes this nearly free: record the seed plus
   the input stream and you can replay any match exactly.
