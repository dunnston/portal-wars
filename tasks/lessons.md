# Lessons

Patterns worth carrying into the next session. Written from bugs that actually
happened here, not from theory.

## Game simulation

**Frame ordering silently cancels forces.** If system A moves a body and system
B pushes it later in the same frame, B's push gets eaten by A's friction on the
next frame. The tornado applied 1250/s of push against 3400/s of ground friction
and moved players exactly 0px — a bug that looks like "the number is too small"
but is really an ordering problem. When adding an external force, also suppress
whatever damping would fight it (a short `windT`-style flag), don't just crank
the magnitude.

**Sample-based input drops sub-frame taps.** Reading `keysDown` once per step
misses any key pressed and released between steps. Always buffer press events
and consume the buffer after exactly one step. This is invisible in manual
testing and shows up as "the game feels like it ignored me sometimes".

**Variable jump height punishes single-frame jump inputs.** Any non-human
controller (AI, replay, netcode) that taps jump for one frame gets the
early-release cut and a fraction of the intended height. Controllers must commit
to a hold duration.

## Testing

**Write a headless harness that drives the real simulation with scripted
inputs.** It found 11 real failures in the first run, several of which I would
never have caught by playing. Cost: one file. It also doubles as a regression
suite for every balance change afterwards.

**Distrust "it renders, so it works".** The arena screenshotted perfectly while
the tornado did nothing, platforms could not be built, and the AI was pinned
against a wall. Screenshots verify presentation; only assertions verify systems.

**When a test fails, check whether the *test setup* is wrong before changing the
code.** Several early failures were bad spawn positions in the test, not bugs —
but two of those "bad positions" turned out to be real level-design problems
(the cover block was a wall, foot-level building was impossible), so it's worth
asking *why* the natural test position failed.

**Instrument, don't speculate.** I reasoned through the AI-stuck bug three times
and was wrong each time. One per-second dump of goal/waypoint/position/velocity
found it immediately.

## Keeping tests honest

**A stale test lies with confidence.** After the input rewrite, the balance
probe still built v1 input objects — no `aimAngle`, and `moveX` derived from
`left`/`right` booleans that no longer existed. It happily reported 24 AI-vs-AI
rounds in which nobody moved or aimed, and the numbers looked plausible enough
to act on. When a shared interface changes, grep for every construction site of
that interface, including the ones inside `tests/`.

**Suspicious uniformity is the tell.** Every round ending at exactly 193s, 0
portal damage, and 1344 platforms built should be read as "the harness is
broken", not "the balance is off". Identical outputs across supposedly varied
runs almost always mean an input is constant.

## Physics-driven abilities

**Never hold an entity by writing its position.** The vortex's storm phase set
`p.x`/`p.y` directly, which pushed victims into terrain that the collider then
squeezed back out — so the ultimate's damage window never connected. Driving the
hold through *velocity* lets collision resolution stay authoritative and the
victim simply pins against the surface.

**Attraction without damping is a slingshot.** A strong inward pull with no
braking accelerates a body through the centre and out the far side. Any "suck
in and hold" effect needs damping that rises as distance falls, or it does the
opposite of what it looks like it should.

**Guard the degenerate case at the centre.** Normalising a direction vector when
distance is ~0 yields nothing usable, so the eject applied no force at all until
it fell back to a fixed angle.

## Canvas compositing

`destination-out` erases the *canvas*, not the shape you just drew — clipping to
a path limits where it erases, but everything already painted underneath goes
with it. Used to make a platform look like it was dissolving, it punched a hole
straight through the sky and islands. When the goal is "make this element look
partly consumed", draw an overlay in `source-over` instead.

## Process

**Measure the balance claim you're making.** "The portal takes commitment to
break" became a number (9.5s uncontested) by scripting an attacker who parks and
holds fire. Numbers like that are also what make the README's balance section
worth reading.

**Mirror competitive maps programmatically.** Authoring one half and generating
the other guarantees fairness and halves the layout work. Decorative asymmetry
can be layered on afterwards without touching collision.
