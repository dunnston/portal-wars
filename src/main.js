import { ARENA_W, ARENA_H, BALANCE } from './config/balance.js';
import { DEVICE } from './config/controls.js';
import { TEAMS } from './config/theme.js';
import { InputManager } from './core/input.js';
import { Settings, AI_DIFFICULTY_NAMES } from './core/settings.js';
import { Camera } from './core/camera.js';
import { randomSeed } from './core/rng.js';
import { AudioManager } from './audio/audio.js';
import { MatchWorld, ROUND_PHASE } from './systems/world.js';
import { AiController } from './systems/ai.js';
import { defaultMods } from './entities/player.js';
import { UPGRADES, rollOffers, applyUpgrade } from './systems/upgrades.js';
import { Hud } from './ui/hud.js';
import { Menu, drawTitleLogo, drawPanel } from './ui/uiKit.js';
import {
  drawMenuBackdrop, drawScrim, drawHeading, drawFooterHint, drawHowTo, howToPageCount,
  drawControls, drawRoundResults, drawMatchResults, drawUpgradeScreen, drawPauseOverlay,
  drawSetup, drawNetLobby, drawNetStatus,
} from './ui/screens.js';
import { text } from './engine/draw.js';
import { loadSprites } from './engine/sprites.js';
import { clamp } from './core/util.js';
import { LocalSession, LockstepSession, NET_STATE } from './net/session.js';
import { connectRoom, defaultServerUrl } from './net/transport.js';

const SCENE = {
  TITLE: 'title', HOWTO: 'howto', CONTROLS: 'controls', SETTINGS: 'settings',
  NET: 'net', SETUP: 'setup',
  PLAY: 'play', PAUSE: 'pause', ROUND_END: 'roundEnd', UPGRADE: 'upgrade', MATCH_END: 'matchEnd',
};

const MODE = { SOLO: 'solo', LOCAL: 'local', LAN: 'lan' };

const FIXED_DT = 1 / 60;
const MAX_STEPS = 5;

class App {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.settings = new Settings();
    this.audio = new AudioManager(this.settings);
    this.camera = new Camera(this.settings);
    this.input = new InputManager();
    this.hud = new Hud();

    this.scene = SCENE.TITLE;
    this.sceneT = 0;
    this.t = 0;
    this.accumulator = 0;
    this.lastFrame = performance.now();
    this.fps = 60;
    this.showFps = false;

    this.world = null;
    this.ais = [null, null];
    this.match = null;
    this.session = new LocalSession();
    this.howToPage = 0;
    this.transition = 0;
    this.setupState = null;
    this.netState = null;

    this.buildMenus();
    this.attachEvents();
    this.resize();
  }

  // ------------------------------------------------------------------ setup
  attachEvents() {
    this.input.attach(this.canvas, (cx, cy) => this.toLogical(cx, cy));
    window.addEventListener('resize', () => this.resize());

    const unlock = () => {
      this.audio.unlock();
      this.audio.applyVolumes();
      if (!this.audio.musicPlaying) {
        this.audio.startMusic(this.scene === SCENE.PLAY ? 'battle' : 'menu');
      }
    };
    window.addEventListener('keydown', unlock);
    window.addEventListener('pointerdown', unlock);

    document.addEventListener('visibilitychange', () => {
      // Never auto-pause a network match: the peer keeps simulating.
      if (document.hidden && this.scene === SCENE.PLAY && !this.session.isNetworked) this.pause();
    });
  }

  toLogical(clientX, clientY) {
    const r = this.canvas.getBoundingClientRect();
    return {
      x: ((clientX - r.left) / r.width) * ARENA_W,
      y: ((clientY - r.top) / r.height) * ARENA_H,
    };
  }

  resize() {
    const pad = 16;
    const scale = Math.min((window.innerWidth - pad * 2) / ARENA_W, (window.innerHeight - pad * 2) / ARENA_H);
    this.canvas.style.width = `${Math.max(320, Math.floor(ARENA_W * scale))}px`;
    this.canvas.style.height = `${Math.max(180, Math.floor(ARENA_H * scale))}px`;
    const dpr = clamp(window.devicePixelRatio || 1, 1, 2);
    this.canvas.width = Math.floor(ARENA_W * clamp(scale * dpr, 0.5, 2));
    this.canvas.height = Math.floor(ARENA_H * clamp(scale * dpr, 0.5, 2));
    this.renderScale = this.canvas.width / ARENA_W;
  }

  // ------------------------------------------------------------------ menus
  buildMenus() {
    const s = this.settings;

    this.titleMenu = new Menu([
      { label: 'SINGLE PLAYER', big: true, hint: 'Take on the CPU with a controller or keyboard + mouse', onSelect: () => this.beginSetup(MODE.SOLO) },
      { label: 'LOCAL VERSUS', big: true, hint: 'Two players on this machine — two pads, or a pad and the keyboard', onSelect: () => this.beginSetup(MODE.LOCAL) },
      { label: 'LAN VERSUS', big: true, hint: 'Two computers on the same network', onSelect: () => this.beginNet() },
      { label: 'HOW TO PLAY', onSelect: () => { this.howToPage = 0; this.go(SCENE.HOWTO); } },
      { label: 'CONTROLS', onSelect: () => this.go(SCENE.CONTROLS) },
      { label: 'SETTINGS', onSelect: () => this.go(SCENE.SETTINGS) },
    ], { width: 500, rowH: 56 });

    this.settingsMenu = new Menu([
      { label: 'Master volume', type: 'slider', get: () => s.get('masterVolume'), set: (v) => { s.set('masterVolume', v); this.audio.applyVolumes(); } },
      { label: 'Music volume', type: 'slider', get: () => s.get('musicVolume'), set: (v) => { s.set('musicVolume', v); this.audio.applyVolumes(); } },
      { label: 'Sound volume', type: 'slider', get: () => s.get('sfxVolume'), set: (v) => { s.set('sfxVolume', v); this.audio.applyVolumes(); } },
      { label: 'Screen shake', type: 'toggle', get: () => s.get('screenShake'), set: (v) => s.set('screenShake', v) },
      { label: 'Extra effects', type: 'toggle', get: () => s.get('particles'), set: (v) => s.set('particles', v) },
      { label: 'Damage numbers', type: 'toggle', get: () => s.get('showDamageNumbers'), set: (v) => s.set('showDamageNumbers', v) },
      { label: 'Between-round upgrades', type: 'toggle', get: () => s.get('upgradesEnabled'), set: (v) => s.set('upgradesEnabled', v) },
      { label: 'CPU difficulty', type: 'choice', options: AI_DIFFICULTY_NAMES, get: () => s.get('aiDifficulty'), set: (v) => s.set('aiDifficulty', v) },
      { label: 'Fullscreen', type: 'toggle', get: () => !!document.fullscreenElement, set: () => this.toggleFullscreen() },
      { label: 'RESET TO DEFAULTS', onSelect: () => { s.resetAll(); this.audio.applyVolumes(); } },
      { label: 'BACK', onSelect: () => this.go(this.settingsReturn || SCENE.TITLE) },
    ], { width: 700, rowH: 52 });

    this.pauseMenu = new Menu([
      { label: 'RESUME', big: true, onSelect: () => this.resume() },
      { label: 'CONTROLS', onSelect: () => { this.pauseSub = 'controls'; } },
      { label: 'SETTINGS', onSelect: () => { this.settingsReturn = SCENE.PAUSE; this.go(SCENE.SETTINGS); } },
      { label: 'RESTART MATCH', onSelect: () => this.startMatch() },
      { label: 'QUIT TO TITLE', onSelect: () => this.quitToTitle() },
    ], { width: 460, rowH: 56 });

    this.matchEndMenu = new Menu([
      { label: 'REMATCH', big: true, onSelect: () => this.startMatch() },
      { label: 'RETURN TO MENU', onSelect: () => this.quitToTitle() },
    ], { width: 460, rowH: 62 });
  }

  toggleFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    else document.documentElement.requestFullscreen?.().catch(() => {});
  }

  // ------------------------------------------------------------ scene flow
  go(scene) {
    this.scene = scene;
    this.sceneT = 0;
    this.transition = 1;
    this.input.softResetPlayers();
    if (scene === SCENE.TITLE) {
      if (this.audio.musicMode !== 'menu') this.audio.startMusic('menu');
      this.audio.setIntensity(0);
    }
  }

  // -------------------------------------------------------- device setup
  beginSetup(mode, netInfo = null) {
    const devices = this.input.availableDevices();
    const pick = (n) => devices[Math.min(n, devices.length - 1)] || null;

    if (mode === MODE.SOLO) {
      this.setupState = {
        mode,
        slots: [{ player: 0, title: 'You', device: pick(0), conflict: false }],
        cursor: 0,
      };
    } else if (mode === MODE.LOCAL) {
      this.setupState = {
        mode,
        slots: [
          { player: 0, title: 'Player One', device: pick(devices.length > 2 ? 1 : 0), conflict: false },
          { player: 1, title: 'Player Two', device: pick(devices.length > 2 ? 2 : 1), conflict: false },
        ],
        cursor: 0,
      };
    } else {
      const slot = netInfo.slot;
      this.setupState = {
        mode,
        net: netInfo,
        slots: [{ player: slot, title: netInfo.host ? 'You (host)' : 'You', device: pick(0), conflict: false }],
        cursor: 0,
      };
    }
    this.go(SCENE.SETUP);
  }

  setupDeviceList() { return this.input.availableDevices(); }

  cycleSetupDevice(dir) {
    const st = this.setupState;
    const list = this.setupDeviceList();
    if (!list.length) return;
    const slot = st.slots[st.cursor];
    let idx = list.findIndex((d) => slot.device && d.type === slot.device.type && d.index === slot.device.index);
    idx = (idx + dir + list.length) % list.length;
    slot.device = list[idx];
    this.audio.play('uiMove');
    this.refreshSetupConflicts();
  }

  refreshSetupConflicts() {
    const st = this.setupState;
    for (const a of st.slots) a.conflict = false;
    for (let i = 0; i < st.slots.length; i++) {
      for (let j = i + 1; j < st.slots.length; j++) {
        const A = st.slots[i].device;
        const B = st.slots[j].device;
        if (A && B && A.type === B.type && A.index === B.index) {
          st.slots[i].conflict = true;
          st.slots[j].conflict = true;
        }
      }
    }
  }

  setupCanStart() {
    const st = this.setupState;
    if (!st) return false;
    return st.slots.every((s) => s.device && !s.conflict);
  }

  // -------------------------------------------------------------- LAN flow
  beginNet() {
    this.netState = {
      phase: 'choose',
      cursor: 0,
      code: '',
      detail: '',
      serverLabel: defaultServerUrl(),
      addresses: [location.host],
    };
    this.go(SCENE.NET);
  }

  async netHost() {
    this.netState.phase = 'hosting';
    this.netState.detail = '';
    this.netState.code = '';
    try {
      const { transport, slot, seed } = await connectRoom({
        host: true,
        onRoom: (code) => { if (this.netState) this.netState.code = code; },
      });
      if (this.scene !== SCENE.NET) { transport.close(); return; }
      this.startNetMatch(transport, slot, seed, true);
    } catch (e) {
      if (this.scene !== SCENE.NET) return;
      this.netState.phase = 'error';
      this.netState.detail = e.message;
    }
  }

  async netJoin(code) {
    this.netState.phase = 'connecting';
    this.netState.detail = `Looking for match ${code}…`;
    try {
      const r = await connectRoom({ host: false, code });
      if (this.scene !== SCENE.NET) { r.transport.close(); return; }
      this.startNetMatch(r.transport, r.slot, r.seed, false);
    } catch (e) {
      if (this.scene !== SCENE.NET) return;
      this.netState.phase = 'error';
      this.netState.detail = e.message;
    }
  }

  startNetMatch(transport, slot, seed, isHost) {
    this.session = new LockstepSession(transport, { localSlot: slot, seed });
    this.beginSetup(MODE.LAN, { slot, host: isHost, seed });
  }

  // ------------------------------------------------------------ match flow
  commitSetup() {
    const st = this.setupState;
    const mode = st.mode;

    // Clear both slots, then assign only what this machine drives.
    this.input.assign(0, null);
    this.input.assign(1, null);
    this.input.setSynthetic(0, false);
    this.input.setSynthetic(1, false);

    const localPlayers = [];
    const devices = [DEVICE.NONE, DEVICE.NONE];
    for (const slot of st.slots) {
      this.input.assign(slot.player, slot.device);
      devices[slot.player] = slot.device.type;
      localPlayers.push(slot.player);
    }

    let aiIndex = -1;
    if (mode === MODE.SOLO) {
      aiIndex = 1;
      this.input.setSynthetic(1, true);
      devices[1] = DEVICE.NONE;
    }
    if (mode === MODE.LAN) {
      // The remote player's input arrives from the session, not a device.
      this.input.setSynthetic(1 - st.net.slot, true);
    }

    this.match = {
      mode,
      seed: mode === MODE.LAN ? st.net.seed : randomSeed(),
      score: [0, 0],
      roundIndex: 0,
      history: [],            // winner per finished round, for the HUD's round track
      mods: [defaultMods(), defaultMods()],
      matchWinner: -1,
      totals: [[0, 0, 0, 0], [0, 0, 0, 0]],
      localPlayers,
      devices,
      aiIndex,
      netSlot: mode === MODE.LAN ? st.net.slot : -1,
    };

    if (mode !== MODE.LAN) this.session = new LocalSession();
    this.startMatchInternal();
  }

  startMatch() {
    // Rematch: keep the same mode/devices, reset the score.
    if (!this.match) { this.quitToTitle(); return; }
    if (this.match.mode === MODE.LAN) {
      // A LAN rematch would need both peers to agree; send them home instead.
      this.quitToTitle();
      return;
    }
    this.match.score = [0, 0];
    this.match.roundIndex = 0;
    this.match.history = [];
    this.match.mods = [defaultMods(), defaultMods()];
    this.match.matchWinner = -1;
    this.match.totals = [[0, 0, 0, 0], [0, 0, 0, 0]];
    this.match.seed = randomSeed();
    this.session = new LocalSession();
    this.startMatchInternal();
  }

  startMatchInternal() {
    this.startRound();
    this.audio.startMusic('battle');
    this.audio.setIntensity(0.25);
  }

  startRound() {
    const m = this.match;
    this.world = new MatchWorld({
      settings: this.settings,
      audio: this.audio,
      camera: this.camera,
      mode: m.mode,
      roundIndex: m.roundIndex,
      mods: m.mods,
      seed: m.seed,
      onEvent: (name, data) => this.onWorldEvent(name, data),
    });
    this.camera.reset();

    this.ais = [null, null];
    if (m.aiIndex >= 0) {
      this.ais[m.aiIndex] = new AiController(m.aiIndex, this.settings.get('aiDifficulty'), m.seed);
    }

    this.input.softResetPlayers();
    this.go(SCENE.PLAY);
    this.audio.setIntensity(0.25);
  }

  onWorldEvent() { /* reserved for future hooks */ }

  finishRound() {
    const m = this.match;
    const r = this.world.result;
    this.world.banner = null;

    for (let i = 0; i < 2; i++) {
      const st = this.world.players[i].stats;
      m.totals[i][0] += Math.round(st.damageDealt);
      m.totals[i][1] += Math.round(st.portalDamage);
      m.totals[i][2] += st.kills;
      m.totals[i][3] += st.repairs;
    }
    if (r && !r.draw) {
      m.score[r.winner]++;
      m.history[m.roundIndex] = r.winner;
    }
    if (m.score[0] >= BALANCE.match.roundsToWin || m.score[1] >= BALANCE.match.roundsToWin) {
      m.matchWinner = m.score[0] > m.score[1] ? 0 : 1;
    }
    this.go(SCENE.ROUND_END);
  }

  advanceFromRoundEnd() {
    const m = this.match;
    if (m.matchWinner >= 0) {
      this.audio.stopMusic();
      this.audio.play('victory');
      this.go(SCENE.MATCH_END);
      return;
    }
    const wasDraw = this.world.result?.draw;
    if (!wasDraw) m.roundIndex++;

    // Secret picks only make sense with two people at one screen.
    const canUpgrade = this.settings.get('upgradesEnabled') && !wasDraw && m.mode !== MODE.LAN;
    if (canUpgrade) this.startUpgradePhase();
    else this.startRound();
  }

  startUpgradePhase() {
    const m = this.match;
    this.upgradeState = {
      phase: 'picking',
      activePlayer: 0,
      offers: [rollOffers(m.mods[0]), rollOffers(m.mods[1])],
      cursor: 0,
      chosen: [null, null],
      aiPicking: false,
      aiTimer: 0,
      hideFromOther: m.mode === MODE.LOCAL,
    };
    this.go(SCENE.UPGRADE);
  }

  pause() {
    if (this.scene !== SCENE.PLAY) return;
    if (this.session.isNetworked) return;      // cannot pause a live LAN match
    this.pauseSub = null;
    this.pauseMenu.index = 0;
    this.go(SCENE.PAUSE);
    this.audio.setIntensity(0);
  }

  resume() {
    this.pauseSub = null;
    this.go(SCENE.PLAY);
    this.audio.setIntensity(this.world?.overtime ? 1 : 0.4);
  }

  quitToTitle() {
    if (this.session?.isNetworked) this.session.close();
    this.session = new LocalSession();
    this.world = null;
    this.ais = [null, null];
    this.input.setSynthetic(0, false);
    this.input.setSynthetic(1, false);
    this.titleMenu.index = 0;
    this.go(SCENE.TITLE);
    this.audio.startMusic('menu');
  }

  // ------------------------------------------------------------------- loop
  frame(now) {
    const rawDt = (now - this.lastFrame) / 1000;
    this.lastFrame = now;
    const dt = Math.min(rawDt, 0.25);
    this.fps += (1 / Math.max(rawDt, 1e-4) - this.fps) * 0.06;

    this.accumulator += dt;
    let steps = 0;
    while (this.accumulator >= FIXED_DT && steps < MAX_STEPS) {
      this.step(FIXED_DT);
      this.accumulator -= FIXED_DT;
      steps++;
    }
    if (steps === MAX_STEPS) this.accumulator = 0;

    this.render();
    requestAnimationFrame((n) => this.frame(n));
  }

  step(dt) {
    this.t += dt;
    this.sceneT += dt;
    this.transition = Math.max(0, this.transition - dt * 4);

    // Mouse aim needs to know where each locally-controlled player is.
    const focus = [null, null];
    if (this.world) {
      for (const i of this.match?.localPlayers || []) {
        focus[i] = { cx: this.world.players[i].cx, cy: this.world.players[i].cy };
      }
    }
    this.input.beginStep(focus);

    switch (this.scene) {
      case SCENE.TITLE: this.titleMenu.update(dt, this.input, this.audio); break;
      case SCENE.HOWTO: this.stepHowTo(dt); break;
      case SCENE.CONTROLS: this.stepControls(dt); break;
      case SCENE.SETTINGS: this.stepSettings(dt); break;
      case SCENE.NET: this.stepNet(dt); break;
      case SCENE.SETUP: this.stepSetup(dt); break;
      case SCENE.PLAY: this.stepPlay(dt); break;
      case SCENE.PAUSE: this.stepPause(dt); break;
      case SCENE.ROUND_END: this.stepRoundEnd(dt); break;
      case SCENE.UPGRADE: this.stepUpgrade(dt); break;
      case SCENE.MATCH_END: this.matchEndMenu.update(dt, this.input, this.audio); break;
      default: break;
    }

    this.input.endStep();
  }

  stepHowTo() {
    if (this.input.menuPressed('right')) { this.howToPage = Math.min(howToPageCount() - 1, this.howToPage + 1); this.audio.play('uiMove'); }
    if (this.input.menuPressed('left')) { this.howToPage = Math.max(0, this.howToPage - 1); this.audio.play('uiMove'); }
    if (this.input.menuPressed('back') || this.input.menuPressed('confirm')) {
      this.audio.play('uiBack');
      this.go(SCENE.TITLE);
    }
  }

  stepControls() {
    if (this.input.menuPressed('back') || this.input.menuPressed('confirm')) {
      this.audio.play('uiBack');
      this.go(SCENE.TITLE);
    }
  }

  stepSettings(dt) {
    this.settingsMenu.update(dt, this.input, this.audio);
    if (this.input.menuPressed('back')) {
      this.audio.play('uiBack');
      this.go(this.settingsReturn || SCENE.TITLE);
      this.settingsReturn = null;
    }
  }

  stepSetup(dt) {
    const st = this.setupState;
    if (!st) { this.go(SCENE.TITLE); return; }
    this.refreshSetupConflicts();

    if (st.slots.length > 1) {
      if (this.input.menuPressed('up') || this.input.menuPressed('down')) {
        st.cursor = (st.cursor + 1) % st.slots.length;
        this.audio.play('uiMove');
      }
    }
    if (this.input.menuPressed('left')) this.cycleSetupDevice(-1);
    if (this.input.menuPressed('right')) this.cycleSetupDevice(1);

    // Pressing a button on an unclaimed pad claims it for the selected slot.
    const padPress = this.input.padPressedAny();
    if (padPress) {
      const dev = this.setupDeviceList().find((d) => d.type === DEVICE.PAD && d.index === padPress.index);
      const already = st.slots.findIndex((s) => s.device && s.device.type === DEVICE.PAD && s.device.index === padPress.index);
      if (dev && already === -1) {
        st.slots[st.cursor].device = dev;
        this.audio.play('uiConfirm');
        this.refreshSetupConflicts();
        if (st.slots.length > 1 && st.cursor < st.slots.length - 1) st.cursor++;
      }
    }

    if (this.input.menuPressed('confirm') && this.setupCanStart()) {
      this.audio.play('uiConfirm');
      this.commitSetup();
      return;
    }
    if (this.input.menuPressed('back')) {
      this.audio.play('uiBack');
      if (st.mode === MODE.LAN && this.session.isNetworked) { this.session.close(); this.session = new LocalSession(); }
      this.go(SCENE.TITLE);
    }
  }

  stepNet(dt) {
    const st = this.netState;
    if (!st) { this.go(SCENE.TITLE); return; }

    if (st.phase === 'choose') {
      if (this.input.menuPressed('up') || this.input.menuPressed('down')) {
        st.cursor = 1 - st.cursor;
        this.audio.play('uiMove');
      }
      if (this.input.menuPressed('confirm')) {
        this.audio.play('uiConfirm');
        if (st.cursor === 0) this.netHost();
        else { st.phase = 'join'; st.code = ''; }
        return;
      }
    } else if (st.phase === 'join') {
      // Letters/digits type into the code boxes.
      const code = this.input.lastCode;
      if (code && this.input.pressBuffer.has(code)) {
        if (/^Key[A-Z]$/.test(code) && st.code.length < 4) {
          st.code += code.slice(3);
          this.audio.play('uiMove');
        } else if (/^Digit[0-9]$/.test(code) && st.code.length < 4) {
          st.code += code.slice(5);
          this.audio.play('uiMove');
        } else if (code === 'Backspace' && st.code.length) {
          st.code = st.code.slice(0, -1);
          this.audio.play('uiBack');
        }
      }
      if (this.input.menuPressed('confirm') && st.code.length === 4) {
        this.audio.play('uiConfirm');
        this.netJoin(st.code);
        return;
      }
    }

    if (this.input.menuPressed('back')) {
      this.audio.play('uiBack');
      if (st.phase === 'choose') this.go(SCENE.TITLE);
      else { st.phase = 'choose'; st.detail = ''; }
    }
  }

  stepPlay(dt) {
    const w = this.world;
    if (!w) return;

    if (this.input.menuPressed('pause') && !this.session.isNetworked) {
      this.audio.play('uiBack');
      this.pause();
      return;
    }

    if (this.session.isNetworked) this.stepNetworkedPlay(dt);
    else this.stepLocalPlay(dt);

    this.hud.update(dt, w);
    if (!w.overtime) {
      const danger = 1 - Math.min(w.portals[0].frac, w.portals[1].frac);
      this.audio.setIntensity(clamp(0.25 + danger * 0.5, 0, 0.85));
    }
    if (w.phase === ROUND_PHASE.OVER) this.finishRound();
  }

  stepLocalPlay(dt) {
    const w = this.world;
    for (let i = 0; i < 2; i++) {
      if (this.ais[i]) this.ais[i].update(dt, w, this.input.players[i]);
    }
    w.update(dt, [this.input.players[0], this.input.players[1]]);
  }

  /**
   * Lockstep: submit this machine's input for a frame in the future, then step
   * the simulation only once both players' inputs for the current frame are in
   * hand. If the peer is late we simply do not advance — both machines pause
   * together rather than guessing and rubber-banding.
   */
  stepNetworkedPlay(dt) {
    const s = this.session;
    const w = this.world;
    if (s.state === NET_STATE.ERROR || s.state === NET_STATE.CLOSED) return;

    s.submitLocal(this.input.players[this.match.netSlot]);

    if (s.canAdvance()) {
      const inputs = s.inputsFor();
      w.update(FIXED_DT, inputs);
      s.advance(w);
    } else {
      s.noteStall();
    }
  }

  stepPause(dt) {
    if (this.pauseSub === 'controls') {
      if (this.input.menuPressed('back') || this.input.menuPressed('confirm')) {
        this.audio.play('uiBack');
        this.pauseSub = null;
      }
      return;
    }
    this.pauseMenu.update(dt, this.input, this.audio);
    if (this.input.menuPressed('pause') || this.input.menuPressed('back')) {
      this.audio.play('uiBack');
      this.resume();
    }
  }

  stepRoundEnd() {
    if (this.sceneT > 0.6 && (this.input.menuPressed('confirm') || this.input.menuPressed('pause'))) {
      this.advanceFromRoundEnd();
    }
  }

  stepUpgrade(dt) {
    const st = this.upgradeState;
    if (!st) { this.startRound(); return; }

    if (st.phase === 'picking') {
      const isAi = this.match.aiIndex === st.activePlayer;
      st.aiPicking = isAi;
      if (isAi) {
        st.aiTimer += dt;
        if (st.aiTimer > 1.1) {
          st.chosen[st.activePlayer] = st.offers[st.activePlayer][Math.floor(Math.random() * st.offers[st.activePlayer].length)];
          this.audio.play('uiConfirm');
          st.phase = 'reveal';
        }
        return;
      }
      const n = st.offers[st.activePlayer].length;
      if (this.input.menuPressed('left')) { st.cursor = (st.cursor - 1 + n) % n; this.audio.play('uiMove'); }
      if (this.input.menuPressed('right')) { st.cursor = (st.cursor + 1) % n; this.audio.play('uiMove'); }
      if (this.input.menuPressed('confirm')) {
        st.chosen[st.activePlayer] = st.offers[st.activePlayer][st.cursor];
        this.audio.play('uiConfirm');
        if (st.activePlayer === 0) { st.activePlayer = 1; st.cursor = 0; st.aiTimer = 0; }
        else st.phase = 'reveal';
      }
      return;
    }

    if (this.sceneT > 0.5 && this.input.menuPressed('confirm')) {
      for (let i = 0; i < 2; i++) if (st.chosen[i]) applyUpgrade(this.match.mods[i], st.chosen[i]);
      this.upgradeState = null;
      this.startRound();
    }
  }

  // ----------------------------------------------------------------- render
  render() {
    const ctx = this.ctx;
    ctx.setTransform(this.renderScale, 0, 0, this.renderScale, 0, 0);
    ctx.clearRect(0, 0, ARENA_W, ARENA_H);

    const inGame = this.world && [SCENE.PLAY, SCENE.PAUSE, SCENE.ROUND_END, SCENE.UPGRADE].includes(this.scene);

    if (inGame) {
      ctx.save();
      this.camera.apply(ctx, ARENA_W, ARENA_H);
      this.world.draw(ctx, this.match.localPlayers);
      ctx.restore();
      if (this.scene === SCENE.PLAY || this.scene === SCENE.PAUSE) {
        this.hud.draw(ctx, this.world, this.match.score, this.hudLayout());
        if (this.scene === SCENE.PLAY) drawNetStatus(ctx, this.session);
      }
    } else {
      drawMenuBackdrop(ctx, this.t);
    }

    switch (this.scene) {
      case SCENE.TITLE: this.renderTitle(ctx); break;
      case SCENE.HOWTO: drawHowTo(ctx, this.howToPage, this.t); break;
      case SCENE.CONTROLS: drawControls(ctx, this.t); break;
      case SCENE.SETTINGS: this.renderSettings(ctx); break;
      case SCENE.SETUP: this.renderSetup(ctx); break;
      case SCENE.NET: drawNetLobby(ctx, this.netState || { phase: 'choose', cursor: 0, code: '' }, this.t); break;
      case SCENE.PAUSE: this.renderPause(ctx); break;
      case SCENE.ROUND_END:
        drawRoundResults(ctx, this.world, this.match.score, this.t,
          this.match.matchWinner >= 0 ? 'ENTER — match results' : 'ENTER — continue');
        break;
      case SCENE.UPGRADE: drawUpgradeScreen(ctx, this.upgradeState, this.t); break;
      case SCENE.MATCH_END: this.renderMatchEnd(ctx); break;
      default: break;
    }

    if (this.transition > 0) {
      ctx.fillStyle = `rgba(3,6,18,${this.transition * 0.85})`;
      ctx.fillRect(0, 0, ARENA_W, ARENA_H);
    }
    if (this.showFps) {
      text(ctx, `${Math.round(this.fps)} fps`, ARENA_W - 12, ARENA_H - 12,
        { size: 13, color: 'rgba(160,200,255,0.7)', align: 'right' });
    }
  }

  hudLayout() {
    const m = this.match;
    const tags = ['P1', 'P2'];
    if (m.mode === MODE.SOLO) tags[1] = 'CPU';
    if (m.mode === MODE.LAN) {
      tags[m.netSlot] = 'YOU';
      tags[1 - m.netSlot] = 'REMOTE';
    }
    return { localPlayers: m.localPlayers, devices: m.devices, tags, history: m.history };
  }

  renderTitle(ctx) {
    drawTitleLogo(ctx, ARENA_W / 2, 190, this.t);
    this.titleMenu.draw(ctx, ARENA_W / 2, 400, { accent: '#48e0ff' });
    drawFooterHint(ctx, '↑ ↓ / D-Pad  navigate      ENTER / A  select');
  }

  renderSettings(ctx) {
    if (this.settingsReturn === SCENE.PAUSE) drawScrim(ctx, 0.72);
    drawHeading(ctx, 'SETTINGS', 'Saved automatically in this browser');
    this.settingsMenu.draw(ctx, ARENA_W / 2, 200, { accent: '#48e0ff' });
    drawFooterHint(ctx, '← →  adjust      ENTER  toggle      ESC  back');
  }

  renderSetup(ctx) {
    const st = this.setupState;
    if (!st) return;
    let note = null;
    if (st.mode === MODE.SOLO) {
      note = { text: 'Player Two will be controlled by the CPU' };
    } else if (st.mode === MODE.LAN) {
      note = { text: `Connected — you are ${TEAMS[st.net.slot].name}`, color: '#7dffcf' };
    }

    drawSetup(ctx, {
      slots: st.slots,
      cursor: st.cursor,
      padCount: this.input.pads.length,
      canStart: this.setupCanStart(),
      note,
    }, this.t);
  }

  renderPause(ctx) {
    if (this.pauseSub === 'controls') {
      drawScrim(ctx, 0.82);
      drawControls(ctx, this.t);
      return;
    }
    drawPauseOverlay(ctx);
    this.pauseMenu.draw(ctx, ARENA_W / 2, 250, { accent: '#48e0ff' });
    text(ctx, `Round ${this.world.roundIndex + 1}  ·  ${this.match.score[0]} — ${this.match.score[1]}`,
      ARENA_W / 2, ARENA_H - 100, { size: 18, color: 'rgba(200,222,255,0.8)', align: 'center' });
    drawFooterHint(ctx, 'ESC  resume');
  }

  renderMatchEnd(ctx) {
    drawMatchResults(ctx, this.match, this.t);
    const items = this.matchEndMenu.items;
    items[0].label = this.match.mode === MODE.LAN ? 'RETURN TO MENU' : 'REMATCH';
    this.matchEndMenu.draw(ctx, ARENA_W / 2, 640, {
      accent: TEAMS[this.match.matchWinner]?.primary || '#48e0ff',
    });
  }
}

// ---------------------------------------------------------------- bootstrap
/**
 * Canvas `fillText` does not wait for a webfont the way the DOM does — it
 * silently paints the fallback and never repaints. So the first frame has to
 * wait for the faces to be resident. Bounded, because a missing font file must
 * cost a moment of ugliness, not the whole game.
 */
async function waitForFonts(timeoutMs = 2500) {
  if (!document.fonts) return;
  const faces = [
    '800 40px "Baloo 2"',
    '900 20px Nunito',
    '600 20px Nunito',
  ];
  try {
    await Promise.race([
      Promise.all(faces.map((f) => document.fonts.load(f))),
      new Promise((resolve) => setTimeout(resolve, timeoutMs)),
    ]);
  } catch (e) {
    console.warn('Font load failed, falling back:', e);
  }
}

async function boot() {
  const canvas = document.getElementById('game');
  const bootEl = document.getElementById('boot');
  await Promise.all([waitForFonts(), loadSprites()]);
  const app = new App(canvas);
  if (bootEl) bootEl.remove();
  window.PW = { app, BALANCE, UPGRADES };
  requestAnimationFrame((n) => { app.lastFrame = n; app.frame(n); });
}

function fatal(err) {
  console.error(err);
  const box = document.getElementById('fatal');
  const msg = document.getElementById('fatal-msg');
  if (box && msg) {
    box.hidden = false;
    msg.textContent = `${err?.message || err}\n\n${err?.stack || ''}`;
  }
}

document.getElementById('fatal-reload')?.addEventListener('click', () => location.reload());
window.addEventListener('error', (e) => fatal(e.error || e.message));
window.addEventListener('unhandledrejection', (e) => fatal(e.reason));

boot().catch(fatal);
