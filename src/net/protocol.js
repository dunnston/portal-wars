import { ACTIONS } from '../config/controls.js';

/**
 * protocol.js — what actually goes on the wire.
 *
 * One frame of a player's intent compresses to three numbers:
 *   b  — bitfield of the 9 action booleans
 *   m  — move axis quantised to a signed byte
 *   a  — aim angle quantised to a byte (1.4° resolution, plenty for aiming)
 *
 * Keeping the wire format this small is what makes lockstep cheap: even at
 * 60Hz with a few frames of lookahead this is a trickle of data.
 */

export const PROTOCOL_VERSION = 2;

export const MSG = {
  HELLO: 'hello',
  ROOM: 'room',
  PEER_JOINED: 'peer',
  PEER_LEFT: 'left',
  START: 'start',
  INPUT: 'in',
  PING: 'ping',
  PONG: 'pong',
  ERROR: 'err',
  CHAT: 'chat',
};

export function packInput(playerInput) {
  let b = 0;
  for (let i = 0; i < ACTIONS.length; i++) {
    if (playerInput.state[ACTIONS[i]]) b |= (1 << i);
  }
  const m = Math.max(-127, Math.min(127, Math.round(playerInput.moveAxis * 127)));
  // Wrap to [0, 2PI) then to a byte.
  let ang = playerInput.aimAngle % (Math.PI * 2);
  if (ang < 0) ang += Math.PI * 2;
  const a = Math.round((ang / (Math.PI * 2)) * 255) & 255;
  return { b, m, a };
}

export function unpackInput(packed, target) {
  for (let i = 0; i < ACTIONS.length; i++) {
    target.state[ACTIONS[i]] = (packed.b & (1 << i)) !== 0;
  }
  target.moveAxis = packed.m / 127;
  target.aimAngle = (packed.a / 255) * Math.PI * 2;
  return target;
}

export function emptyInput() {
  return { b: 0, m: 0, a: 0 };
}

/** Cheap checksum used to detect a desync early rather than silently drifting. */
export function worldChecksum(world) {
  let h = 2166136261;
  const mix = (v) => {
    h ^= Math.round(v * 8) | 0;
    h = Math.imul(h, 16777619);
  };
  for (const p of world.players) {
    mix(p.x); mix(p.y); mix(p.vx); mix(p.vy); mix(p.hp);
    mix(p.state === 'alive' ? 1 : p.state === 'dead' ? 2 : 3);
  }
  for (const po of world.portals) mix(po.hp);
  mix(world.platforms.length);
  mix(world.vortices.length);
  mix(world.roundTime);
  return h >>> 0;
}
