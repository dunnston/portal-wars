import {
  ACTIONS, DEVICE, KBM_BINDINGS, PAD_BINDINGS, SWALLOWED_CODES,
} from '../config/controls.js';

/**
 * Input v2 — a device layer under a stable logical-action view.
 *
 *   raw hardware  ->  Device  ->  PlayerInput (actions + moveAxis + aimAngle)
 *
 * Gameplay code only ever sees `PlayerInput`. That indirection is what lets a
 * player be driven by the keyboard, a gamepad, the AI, or a decoded network
 * packet without any of them knowing about each other.
 *
 * `aimAngle` is the single canonical aim value — a direction in radians. Mouse
 * aim converts the cursor to an angle from the player, stick aim uses the stick
 * direction. Everything downstream (shooting, grapple, melee arc, the ult's
 * cast point) reads only the angle, which also makes it one byte on the wire.
 */

const STICK_DEADZONE = 0.26;
const AIM_DEADZONE = 0.30;
const TRIGGER_THRESHOLD = 0.45;

// W3C "standard" gamepad mapping, which is what an Xbox pad reports.
const PAD_BUTTON = {
  A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7,
  Back: 8, Start: 9, L3: 10, R3: 11,
  DPadUp: 12, DPadDown: 13, DPadLeft: 14, DPadRight: 15,
};

export class PlayerInput {
  constructor(index) {
    this.index = index;
    this.state = {};
    this.prev = {};
    for (const a of ACTIONS) { this.state[a] = false; this.prev[a] = false; }

    this.device = { type: DEVICE.NONE, index: -1 };
    this.moveAxis = 0;
    this.aimAngle = index === 0 ? 0 : Math.PI;   // faces inward by default
    this.hasFreshAim = false;
    /** Set by the AI or a network feed; suppresses hardware polling. */
    this.synthetic = false;
  }

  held(a) { return !!this.state[a]; }
  pressed(a) { return !!this.state[a] && !this.prev[a]; }
  released(a) { return !this.state[a] && !!this.prev[a]; }

  get moveX() { return this.moveAxis; }
  get aimX() { return Math.cos(this.aimAngle); }
  get aimY() { return Math.sin(this.aimAngle); }

  clear() {
    for (const a of ACTIONS) this.state[a] = false;
    this.moveAxis = 0;
  }

  snapshotPrev() { this.prev = { ...this.state }; }
}

export class InputManager {
  constructor() {
    this.down = new Set();
    /**
     * Codes that went down since the last simulation step. A key tapped and
     * released inside a single frame never appears in `down` when the step
     * samples it, so without this buffer fast taps are silently dropped.
     */
    this.pressBuffer = new Set();

    this.players = [new PlayerInput(0), new PlayerInput(1)];

    this.mouse = { x: 800, y: 450, down: false, clicked: false, moved: false, inside: false };

    this.menu = { up: false, down: false, left: false, right: false, confirm: false, back: false, pause: false };
    this.menuPrev = { ...this.menu };

    this.pads = [];              // live snapshot of connected gamepads
    this.padPrev = new Map();    // per-pad previous button states, for menus
    this.lastCode = null;
    this.anyInput = false;

    this._enabled = false;
    this._onKeyDown = this._onKeyDown.bind(this);
    this._onKeyUp = this._onKeyUp.bind(this);
    this._onBlur = this._onBlur.bind(this);
    this._onVisibility = this._onVisibility.bind(this);
  }

  // ------------------------------------------------------------------ setup
  attach(canvas, toLogical) {
    if (this._enabled) return;
    this._enabled = true;
    this.canvas = canvas;
    this.toLogical = toLogical;

    window.addEventListener('keydown', this._onKeyDown, { passive: false });
    window.addEventListener('keyup', this._onKeyUp, { passive: false });
    window.addEventListener('blur', this._onBlur);
    document.addEventListener('visibilitychange', this._onVisibility);
    window.addEventListener('contextmenu', (e) => e.preventDefault());

    const setMouse = (e) => {
      const p = this.toLogical(e.clientX, e.clientY);
      this.mouse.x = p.x;
      this.mouse.y = p.y;
      this.mouse.moved = true;
      this.mouse.inside = true;
    };
    canvas.addEventListener('pointermove', setMouse);
    canvas.addEventListener('pointerdown', (e) => {
      setMouse(e);
      const code = `Mouse${e.button}`;
      this.down.add(code);
      this.pressBuffer.add(code);
      this.lastCode = code;
      this.anyInput = true;
      if (e.button === 0) { this.mouse.down = true; this.mouse.clicked = true; }
      e.preventDefault();
    });
    window.addEventListener('pointerup', (e) => {
      this.down.delete(`Mouse${e.button}`);
      if (e.button === 0) this.mouse.down = false;
    });
    canvas.addEventListener('pointerleave', () => { this.mouse.inside = false; });

    window.addEventListener('gamepadconnected', (e) => {
      this.anyInput = true;
      console.info(`Gamepad ${e.gamepad.index} connected: ${e.gamepad.id}`);
    });
    window.addEventListener('gamepaddisconnected', (e) => {
      console.info(`Gamepad ${e.gamepad.index} disconnected`);
      // Unassign anyone holding it so the lobby can re-assign.
      for (const p of this.players) {
        if (p.device.type === DEVICE.PAD && p.device.index === e.gamepad.index) {
          p.device = { type: DEVICE.NONE, index: -1 };
          p.clear();
        }
      }
    });
  }

  detach() {
    if (!this._enabled) return;
    this._enabled = false;
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
    document.removeEventListener('visibilitychange', this._onVisibility);
  }

  _onKeyDown(e) {
    if (e.repeat) {
      if (SWALLOWED_CODES.has(e.code)) e.preventDefault();
      return;
    }
    if (SWALLOWED_CODES.has(e.code)) e.preventDefault();
    this.down.add(e.code);
    this.pressBuffer.add(e.code);
    this.lastCode = e.code;
    this.anyInput = true;
  }

  _onKeyUp(e) {
    if (SWALLOWED_CODES.has(e.code)) e.preventDefault();
    this.down.delete(e.code);
  }

  _onBlur() { this.releaseAll(); }
  _onVisibility() { if (document.hidden) this.releaseAll(); }

  releaseAll() {
    this.down.clear();
    this.pressBuffer.clear();
    this.mouse.down = false;
    for (const p of this.players) p.clear();
  }

  /** True if the code is held now, or was tapped since the last step. */
  active(code) { return this.down.has(code) || this.pressBuffer.has(code); }

  // ---------------------------------------------------------------- devices
  pollPads() {
    const list = (navigator.getGamepads && navigator.getGamepads()) || [];
    this.pads = [];
    for (const g of list) {
      if (g && g.connected) this.pads.push(g);
    }
    return this.pads;
  }

  padAt(index) {
    for (const g of this.pads) if (g.index === index) return g;
    return null;
  }

  /** Devices the setup lobby can offer, in a stable order. */
  availableDevices() {
    const out = [{ type: DEVICE.KBM, index: 0, name: 'Keyboard + Mouse' }];
    for (const g of this.pads) {
      out.push({ type: DEVICE.PAD, index: g.index, name: padName(g) });
    }
    return out;
  }

  assign(playerIndex, device) {
    const p = this.players[playerIndex];
    p.device = device ? { type: device.type, index: device.index } : { type: DEVICE.NONE, index: -1 };
    p.clear();
  }

  /** Is this device already claimed by another player? */
  deviceTaken(device, exceptPlayer = -1) {
    return this.players.some((p, i) => i !== exceptPlayer
      && p.device.type === device.type && p.device.index === device.index);
  }

  setSynthetic(index, on) {
    const p = this.players[index];
    p.synthetic = on;
    p.clear();
  }

  // ------------------------------------------------------------------- step
  /**
   * @param {Array<{cx:number,cy:number}|null>} focus world positions used to
   *        convert the mouse cursor into an aim angle, one per player.
   */
  beginStep(focus = [null, null]) {
    this.pollPads();

    for (let i = 0; i < this.players.length; i++) {
      const p = this.players[i];
      p.snapshotPrev();
      if (p.synthetic) continue;
      if (p.device.type === DEVICE.KBM) this._pollKbm(p, focus[i]);
      else if (p.device.type === DEVICE.PAD) this._pollPad(p);
      else p.clear();
    }

    this.menuPrev = { ...this.menu };
    const padMenu = this._padMenuState();
    this.menu.up = this.active('ArrowUp') || this.active('KeyW') || padMenu.up;
    this.menu.down = this.active('ArrowDown') || this.active('KeyS') || padMenu.down;
    this.menu.left = this.active('ArrowLeft') || this.active('KeyA') || padMenu.left;
    this.menu.right = this.active('ArrowRight') || this.active('KeyD') || padMenu.right;
    this.menu.confirm = this.active('Enter') || this.active('Space') || this.active('NumpadEnter') || padMenu.confirm;
    this.menu.back = this.active('Escape') || this.active('Backspace') || padMenu.back;
    this.menu.pause = this.active('Escape') || padMenu.pause;
  }

  endStep() {
    this.pressBuffer.clear();
    this.anyInput = false;
    this.mouse.clicked = false;
    this.mouse.moved = false;
  }

  _pollKbm(p, focus) {
    const B = KBM_BINDINGS;
    const anyOf = (codes) => codes.some((c) => this.active(c));
    for (const a of ACTIONS) p.state[a] = anyOf(B[a]);

    const left = anyOf(B.moveLeft);
    const right = anyOf(B.moveRight);
    p.moveAxis = (right ? 1 : 0) - (left ? 1 : 0);

    if (focus) {
      const dx = this.mouse.x - focus.cx;
      const dy = this.mouse.y - focus.cy;
      if (dx * dx + dy * dy > 64) {
        p.aimAngle = Math.atan2(dy, dx);
        p.hasFreshAim = true;
      }
    }
  }

  _pollPad(p) {
    const g = this.padAt(p.device.index);
    if (!g) { p.clear(); return; }

    const btn = (name) => {
      if (name === 'LT') return triggerValue(g, PAD_BUTTON.LT) > TRIGGER_THRESHOLD;
      if (name === 'RT') return triggerValue(g, PAD_BUTTON.RT) > TRIGGER_THRESHOLD;
      if (name === 'LStickDown') return (g.axes[1] || 0) > 0.6;
      const i = PAD_BUTTON[name];
      return i !== undefined && !!g.buttons[i] && g.buttons[i].pressed;
    };
    for (const a of ACTIONS) p.state[a] = PAD_BINDINGS[a].some(btn);

    const lx = applyDeadzone(g.axes[0] || 0, g.axes[1] || 0, STICK_DEADZONE).x;
    p.moveAxis = lx;

    const rx = g.axes[2] || 0;
    const ry = g.axes[3] || 0;
    if (Math.hypot(rx, ry) > AIM_DEADZONE) {
      p.aimAngle = Math.atan2(ry, rx);
      p.hasFreshAim = true;
    } else {
      p.hasFreshAim = false;
    }
  }

  /** Menu navigation from any connected pad, so a pad can drive the UI. */
  _padMenuState() {
    const out = { up: false, down: false, left: false, right: false, confirm: false, back: false, pause: false };
    for (const g of this.pads) {
      const b = (i) => !!g.buttons[i] && g.buttons[i].pressed;
      const ax = g.axes[0] || 0;
      const ay = g.axes[1] || 0;
      out.up ||= b(PAD_BUTTON.DPadUp) || ay < -0.6;
      out.down ||= b(PAD_BUTTON.DPadDown) || ay > 0.6;
      out.left ||= b(PAD_BUTTON.DPadLeft) || ax < -0.6;
      out.right ||= b(PAD_BUTTON.DPadRight) || ax > 0.6;
      out.confirm ||= b(PAD_BUTTON.A);
      out.back ||= b(PAD_BUTTON.B);
      out.pause ||= b(PAD_BUTTON.Start);
    }
    return out;
  }

  menuPressed(name) { return this.menu[name] && !this.menuPrev[name]; }

  /** A pad button pressed this step, for "press any button to claim" flows. */
  padPressedAny() {
    for (const g of this.pads) {
      const prev = this.padPrev.get(g.index) || [];
      const now = g.buttons.map((b) => b.pressed);
      this.padPrev.set(g.index, now);
      for (let i = 0; i < now.length; i++) {
        if (now[i] && !prev[i]) return { index: g.index, button: i };
      }
    }
    return null;
  }

  softResetPlayers() {
    for (const p of this.players) {
      p.clear();
      p.snapshotPrev();
    }
  }
}

function triggerValue(g, index) {
  const b = g.buttons[index];
  if (!b) return 0;
  return typeof b.value === 'number' ? b.value : (b.pressed ? 1 : 0);
}

function applyDeadzone(x, y, dz) {
  const m = Math.hypot(x, y);
  if (m < dz) return { x: 0, y: 0 };
  const scaled = (m - dz) / (1 - dz);
  return { x: (x / m) * scaled, y: (y / m) * scaled };
}

function padName(g) {
  const id = g.id || 'Gamepad';
  if (/xbox|xinput/i.test(id)) return `Xbox Pad ${g.index + 1}`;
  if (/dualsense|dualshock|playstation/i.test(id)) return `PlayStation Pad ${g.index + 1}`;
  return `Gamepad ${g.index + 1}`;
}

export { DEVICE };
