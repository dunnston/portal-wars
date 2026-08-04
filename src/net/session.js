import { BALANCE } from '../config/balance.js';
import { MSG, packInput, unpackInput, emptyInput, worldChecksum, PROTOCOL_VERSION } from './protocol.js';

export const NET_STATE = {
  OFFLINE: 'offline',
  CONNECTING: 'connecting',
  LOBBY: 'lobby',
  READY: 'ready',
  PLAYING: 'playing',
  STALLED: 'stalled',
  ERROR: 'error',
  CLOSED: 'closed',
};

/**
 * LocalSession — the offline case. Both slots are filled locally, every frame
 * is immediately runnable, and nothing is serialised.
 *
 * It exists so the game loop has exactly one code path: ask the session whether
 * frame N can run, hand it the local input, get both players' inputs back.
 */
export class LocalSession {
  constructor() {
    this.kind = 'local';
    this.state = NET_STATE.PLAYING;
    this.localSlot = 0;
    this.frame = 0;
    this.ping = 0;
    this.seed = (Math.random() * 0xffffffff) >>> 0;
  }

  get isNetworked() { return false; }
  get connected() { return true; }
  canAdvance() { return true; }
  submitLocal() { /* nothing to send */ }
  inputsFor() { return null; }              // caller uses live PlayerInputs
  update() {}
  close() {}
}

/**
 * LockstepSession — deterministic lockstep with a fixed input delay.
 *
 * Each peer simulates frame F only when it holds *both* players' inputs for F.
 * Locally-produced input is scheduled for F + delay, so under a round-trip
 * shorter than the delay window neither side ever waits. When the peer's input
 * is late the simulation simply stalls rather than guessing — no rollback, no
 * visible rubber-banding, just a brief pause that both machines share.
 *
 * This works because MatchWorld is a pure function of (seed, inputs): all
 * gameplay randomness comes from the seeded `world.rng`.
 */
export class LockstepSession {
  constructor(transport, opts = {}) {
    this.kind = 'net';
    this.transport = transport;
    this.localSlot = opts.localSlot ?? 0;
    this.remoteSlot = 1 - this.localSlot;
    this.delay = opts.delay ?? BALANCE.net.inputDelayFrames;
    this.seed = opts.seed >>> 0;

    this.state = NET_STATE.READY;
    this.frame = 0;
    this.stallFrames = 0;
    this.ping = 0;
    this.lastError = null;
    this.desynced = false;

    // frame -> packed input, one map per slot.
    this.inputs = [new Map(), new Map()];
    this.checksums = new Map();
    this.peerChecksums = new Map();

    // Prime the delay window so the first `delay` frames are runnable.
    for (let f = 0; f < this.delay; f++) {
      this.inputs[0].set(f, emptyInput());
      this.inputs[1].set(f, emptyInput());
    }

    this._scratch = [makeScratch(), makeScratch()];

    transport.onMessage((msg) => this._onMessage(msg));
    transport.onClose(() => {
      if (this.state !== NET_STATE.CLOSED) {
        this.state = NET_STATE.CLOSED;
        this.lastError = 'Connection closed';
      }
    });

    this._pingTimer = setInterval(() => {
      this.transport.send({ t: MSG.PING, ts: Date.now() });
    }, BALANCE.net.heartbeatMs);
  }

  get isNetworked() { return true; }
  get connected() { return this.state === NET_STATE.READY || this.state === NET_STATE.PLAYING || this.state === NET_STATE.STALLED; }

  /** Can the simulation step frame `this.frame` right now? */
  canAdvance() {
    if (!this.connected) return false;
    return this.inputs[0].has(this.frame) && this.inputs[1].has(this.frame);
  }

  /** Queue this machine's input for `frame + delay` and broadcast it. */
  submitLocal(playerInput) {
    const targetFrame = this.frame + this.delay;
    if (this.inputs[this.localSlot].has(targetFrame)) return;
    const packed = packInput(playerInput);
    this.inputs[this.localSlot].set(targetFrame, packed);
    this.transport.send({ t: MSG.INPUT, f: targetFrame, ...packed });
  }

  /**
   * Decoded inputs for the current frame, in player order.
   * @returns {Array|null} null when the frame is not yet runnable.
   */
  inputsFor() {
    if (!this.canAdvance()) return null;
    const out = [null, null];
    for (let slot = 0; slot < 2; slot++) {
      const packed = this.inputs[slot].get(this.frame);
      const s = this._scratch[slot];
      s.prev = { ...s.state };
      unpackInput(packed, s);
      out[slot] = s;
    }
    return out;
  }

  /** Called after a successful simulation step. */
  advance(world) {
    this.frame++;
    this.stallFrames = 0;
    this.state = NET_STATE.PLAYING;

    // Compare checksums periodically so a desync surfaces immediately.
    if (world && this.frame % 60 === 0) {
      const sum = worldChecksum(world);
      this.checksums.set(this.frame, sum);
      this.transport.send({ t: 'sum', f: this.frame, s: sum });
      const peer = this.peerChecksums.get(this.frame);
      if (peer !== undefined && peer !== sum) this._flagDesync(this.frame, sum, peer);
    }

    // Drop frames nobody will ask about again.
    const cutoff = this.frame - 120;
    if (cutoff > 0 && this.frame % 60 === 0) {
      for (const map of this.inputs) {
        for (const f of map.keys()) if (f < cutoff) map.delete(f);
      }
      for (const f of this.checksums.keys()) if (f < cutoff) this.checksums.delete(f);
      for (const f of this.peerChecksums.keys()) if (f < cutoff) this.peerChecksums.delete(f);
    }
  }

  /** Called when a frame could not run, to detect a dead peer. */
  noteStall() {
    this.stallFrames++;
    if (this.state === NET_STATE.PLAYING || this.state === NET_STATE.READY) this.state = NET_STATE.STALLED;
    if (this.stallFrames > BALANCE.net.maxStallFrames) {
      this.state = NET_STATE.ERROR;
      this.lastError = 'Lost contact with the other player';
    }
  }

  _onMessage(msg) {
    switch (msg.t) {
      case MSG.INPUT:
        this.inputs[this.remoteSlot].set(msg.f, { b: msg.b, m: msg.m, a: msg.a });
        break;
      case MSG.PING:
        this.transport.send({ t: MSG.PONG, ts: msg.ts });
        break;
      case MSG.PONG:
        this.ping = Math.max(0, Date.now() - msg.ts);
        break;
      case 'sum': {
        this.peerChecksums.set(msg.f, msg.s);
        const mine = this.checksums.get(msg.f);
        if (mine !== undefined && mine !== msg.s) this._flagDesync(msg.f, mine, msg.s);
        break;
      }
      case MSG.PEER_LEFT:
        this.state = NET_STATE.ERROR;
        this.lastError = 'The other player left';
        break;
      default:
        break;
    }
  }

  _flagDesync(frame, mine, theirs) {
    if (this.desynced) return;
    this.desynced = true;
    console.error(`Desync at frame ${frame}: local ${mine} vs remote ${theirs}`);
    this.state = NET_STATE.ERROR;
    this.lastError = 'Simulation desynchronised';
  }

  close() {
    clearInterval(this._pingTimer);
    this.state = NET_STATE.CLOSED;
    this.transport.close();
  }
}

function makeScratch() {
  const state = {};
  const prev = {};
  const s = {
    state, prev,
    moveAxis: 0,
    aimAngle: 0,
    held: (a) => !!state[a],
    pressed: (a) => !!state[a] && !prev[a],
    released: (a) => !state[a] && !!prev[a],
    get moveX() { return this.moveAxis; },
    get aimX() { return Math.cos(this.aimAngle); },
    get aimY() { return Math.sin(this.aimAngle); },
  };
  return s;
}

export { PROTOCOL_VERSION };
