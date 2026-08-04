/**
 * controls.js — bindings per *device type*, not per player.
 *
 * A player is assigned a device (keyboard+mouse, or gamepad #N) in the setup
 * lobby; the bindings below are then looked up by that device's type. This is
 * what lets two pads, or a pad and the keyboard, drive two players at once —
 * and what makes the ability bar re-label itself for whoever is holding what.
 *
 * Movement and aim are axes, not actions, so they live outside ACTIONS.
 */

export const ACTIONS = /** @type {const} */ ([
  'jump', 'drop', 'attack', 'build', 'shield', 'melee', 'grapple', 'ult', 'interact',
]);

export const DEVICE = { KBM: 'kbm', PAD: 'pad', NONE: 'none' };

// ---------------------------------------------------------------- keyboard
// Mouse buttons are encoded as Mouse0 (left) / Mouse1 (middle) / Mouse2 (right)
// so they can live in the same code list as keys.
export const KBM_BINDINGS = {
  moveLeft: ['KeyA', 'ArrowLeft'],
  moveRight: ['KeyD', 'ArrowRight'],
  jump: ['Space'],
  drop: ['KeyS', 'ArrowDown'],
  attack: ['Mouse0'],
  build: ['Mouse2'],
  shield: ['KeyQ'],
  melee: ['KeyE'],
  grapple: ['KeyF'],
  ult: ['KeyR'],
  interact: ['ShiftLeft', 'ShiftRight'],
};

// ---------------------------------------------------------------- gamepad
// Names resolve against the W3C "standard" mapping in GamepadDevice.
export const PAD_BINDINGS = {
  jump: ['A'],
  drop: ['DPadDown', 'LStickDown'],
  attack: ['RT'],
  build: ['LT'],
  shield: ['B'],
  melee: ['RB'],
  grapple: ['X'],
  ult: ['Y'],
  interact: ['LB'],
};

export const KBM_LABELS = {
  move: 'A / D',
  aim: 'Mouse',
  jump: 'Space',
  drop: 'S',
  attack: 'L-Click',
  build: 'R-Click',
  shield: 'Q',
  melee: 'E',
  grapple: 'F',
  ult: 'R',
  interact: 'Shift',
};

export const PAD_LABELS = {
  move: 'L-Stick',
  aim: 'R-Stick',
  jump: 'A',
  drop: 'L-Stick ↓',
  attack: 'RT',
  build: 'LT',
  shield: 'B',
  melee: 'RB',
  grapple: 'X',
  ult: 'Y',
  interact: 'LB',
};

export const ACTION_LABELS = {
  move: 'Move',
  aim: 'Aim',
  jump: 'Jump',
  drop: 'Drop through platform',
  attack: 'Attack (gun / blade)',
  build: 'Build platform',
  shield: 'Shield',
  melee: 'Swap gun ⇄ blade',
  grapple: 'Grappling hook',
  ult: 'Tornado (ultimate)',
  interact: 'Interact / repair / drop',
};

/** Order used by the controls screen and the ability bar. */
export const CONTROL_ORDER = [
  'move', 'aim', 'jump', 'drop', 'attack', 'melee', 'build', 'shield', 'grapple', 'ult', 'interact',
];

/** Slots shown in the on-screen ability bar, in order. */
export const ABILITY_SLOTS = ['shield', 'melee', 'grapple', 'ult', 'build'];

export function labelsFor(deviceType) {
  return deviceType === DEVICE.PAD ? PAD_LABELS : KBM_LABELS;
}

export function labelFor(deviceType, action) {
  return labelsFor(deviceType)[action] || '—';
}

/**
 * Keys the browser would otherwise act on (scrolling, quick-find, caret
 * browsing). Swallowed while the game has focus.
 */
export const SWALLOWED_CODES = new Set([
  'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown',
  'Space', 'Tab', 'Slash', 'Quote', 'Backspace',
  'KeyQ', 'KeyE', 'KeyR', 'KeyF', 'KeyA', 'KeyD', 'KeyS', 'KeyW',
]);
