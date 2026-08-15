/**
 * audio.js — every sound effect is synthesized at runtime with WebAudio, so the
 * whole sfx palette is a few hundred lines and no files ship with it.
 *
 * The music is the exception: two authored tracks, routed through the same
 * music bus as the synthesized loop that preceded them. That loop is still
 * here and still correct — if a track fails to load, playback falls straight
 * back to it rather than leaving the game silent.
 *
 * Graph:  [voice]     -> sfxGain   ┐
 *         [track|loop] -> musicGain ┴-> masterGain -> compressor -> destination
 */

const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const hz = (semisFromA4) => 440 * Math.pow(2, semisFromA4 / 12);
const n = (name, oct) => hz(NOTE[name] + (oct - 4) * 12);

const MUSIC_DIR = './Music/';
const MUSIC_TRACKS = {
  menu: 'Portal Drift.mp3',
  battle: 'Portal Clash.mp3',
};
const CROSSFADE = 0.9;        // seconds; long enough to not sound like a cut

/**
 * Trim on the tracks. The music bus was levelled for the synthesized loop,
 * whose peaks sit around a tenth of full scale; a mastered mp3 arrives near
 * full scale, so without this the music lands several times louder than the
 * game and buries the sound effects.
 */
const TRACK_GAIN = 0.45;

export class AudioManager {
  constructor(settings) {
    this.settings = settings;
    this.ctx = null;
    this.ready = false;
    this.noiseBuffer = null;
    this.musicTimer = null;
    this.musicStep = 0;
    this.musicIntensity = 0;
    this.musicPlaying = false;
    this.musicMode = null;
    this.tracks = null;
    this._lastPlay = new Map();
  }

  /** Must be called from a user gesture (browser autoplay policy). */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      this.ctx = new Ctx();
      this.master = this.ctx.createGain();
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -14;
      this.compressor.ratio.value = 7;
      this.compressor.attack.value = 0.004;
      this.compressor.release.value = 0.16;
      this.sfx = this.ctx.createGain();
      this.music = this.ctx.createGain();
      this.sfx.connect(this.master);
      this.music.connect(this.master);
      this.master.connect(this.compressor);
      this.compressor.connect(this.ctx.destination);

      // Shared noise source for impacts, wind and explosions.
      const len = this.ctx.sampleRate * 2;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buf;

      this.applyVolumes();
      this.ready = true;
      this._loadTracks();
    } catch (e) {
      console.warn('Audio unavailable:', e);
      this.ready = false;
    }
  }

  applyVolumes() {
    if (!this.ready && !this.master) return;
    const s = this.settings;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(s.get('masterVolume'), t, 0.02);
    this.sfx.gain.setTargetAtTime(s.get('sfxVolume'), t, 0.02);
    this.music.gain.setTargetAtTime(s.get('musicVolume') * 0.55, t, 0.02);
  }

  get now() { return this.ctx ? this.ctx.currentTime : 0; }

  /** Rate-limit spammy sounds so a full magazine doesn't turn into mud. */
  _gate(key, minGap) {
    const t = this.now;
    const last = this._lastPlay.get(key) || -99;
    if (t - last < minGap) return false;
    this._lastPlay.set(key, t);
    return true;
  }

  _env(node, t, { attack = 0.005, decay = 0.12, peak = 0.5, sustain = 0, hold = 0 }) {
    const g = node.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(0.0001, t);
    g.exponentialRampToValueAtTime(Math.max(0.0001, peak), t + attack);
    if (hold > 0) g.setValueAtTime(Math.max(0.0001, peak), t + attack + hold);
    g.exponentialRampToValueAtTime(Math.max(0.0001, sustain || 0.0001), t + attack + hold + decay);
  }

  tone(freq, opts = {}) {
    if (!this.ready) return;
    const t = this.now + (opts.delay || 0);
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = opts.type || 'square';
    osc.frequency.setValueAtTime(freq, t);
    if (opts.slideTo) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.slideTo), t + (opts.slideTime || opts.decay || 0.12));
    }
    if (opts.detune) osc.detune.setValueAtTime(opts.detune, t);

    let node = osc;
    if (opts.filter) {
      const f = this.ctx.createBiquadFilter();
      f.type = opts.filter;
      f.frequency.setValueAtTime(opts.filterFreq || 1200, t);
      if (opts.filterTo) f.frequency.exponentialRampToValueAtTime(opts.filterTo, t + (opts.decay || 0.2));
      f.Q.value = opts.q || 1;
      node.connect(f);
      node = f;
    }
    node.connect(gain);
    gain.connect(opts.bus || this.sfx);
    this._env(gain, t, opts);
    osc.start(t);
    osc.stop(t + (opts.attack || 0.005) + (opts.hold || 0) + (opts.decay || 0.12) + 0.05);
  }

  noise(opts = {}) {
    if (!this.ready) return;
    const t = this.now + (opts.delay || 0);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    src.playbackRate.value = opts.rate || 1;
    const f = this.ctx.createBiquadFilter();
    f.type = opts.filter || 'bandpass';
    f.frequency.setValueAtTime(opts.freq || 900, t);
    if (opts.freqTo) f.frequency.exponentialRampToValueAtTime(Math.max(40, opts.freqTo), t + (opts.decay || 0.2));
    f.Q.value = opts.q ?? 1.2;
    const gain = this.ctx.createGain();
    src.connect(f); f.connect(gain); gain.connect(opts.bus || this.sfx);
    this._env(gain, t, opts);
    src.start(t);
    src.stop(t + (opts.attack || 0.005) + (opts.hold || 0) + (opts.decay || 0.2) + 0.05);
  }

  // ------------------------------------------------------------------ sounds
  play(name, opts = {}) {
    if (!this.ready) return;
    const v = opts.volume ?? 1;
    switch (name) {
      case 'shoot':
        if (!this._gate('shoot', 0.04)) return;
        this.tone(680 * (opts.pitch || 1), { type: 'sawtooth', slideTo: 190, decay: 0.11, peak: 0.20 * v, filter: 'lowpass', filterFreq: 3200, filterTo: 700 });
        this.noise({ freq: 2600, freqTo: 700, decay: 0.07, peak: 0.10 * v, q: 0.7 });
        break;
      case 'reloadStart':
        this.tone(240, { type: 'square', slideTo: 150, decay: 0.09, peak: 0.10 * v });
        break;
      case 'reloadDone':
        this.tone(520, { type: 'square', decay: 0.06, peak: 0.12 * v });
        this.tone(780, { type: 'square', decay: 0.09, peak: 0.11 * v, delay: 0.07 });
        break;
      case 'dryFire':
        if (!this._gate('dry', 0.16)) return;
        this.noise({ freq: 1800, decay: 0.04, peak: 0.08 * v, q: 3 });
        break;
      case 'impact':
        if (!this._gate('impact', 0.03)) return;
        this.noise({ freq: 1500, freqTo: 300, decay: 0.09, peak: 0.16 * v, q: 0.8 });
        break;
      case 'hurt':
        this.tone(330, { type: 'sawtooth', slideTo: 140, decay: 0.2, peak: 0.22 * v, filter: 'lowpass', filterFreq: 1600 });
        this.noise({ freq: 700, freqTo: 200, decay: 0.14, peak: 0.14 * v });
        break;
      case 'shieldOn':
        this.tone(300, { type: 'sine', slideTo: 900, decay: 0.26, peak: 0.20 * v });
        this.tone(452, { type: 'triangle', slideTo: 1350, decay: 0.3, peak: 0.10 * v, delay: 0.02 });
        break;
      case 'shieldHit':
        if (!this._gate('shieldHit', 0.05)) return;
        this.tone(1200, { type: 'sine', slideTo: 700, decay: 0.1, peak: 0.14 * v });
        break;
      case 'shieldBreak':
        this.noise({ freq: 3200, freqTo: 400, decay: 0.4, peak: 0.3 * v, q: 0.5 });
        this.tone(900, { type: 'square', slideTo: 120, decay: 0.35, peak: 0.16 * v });
        break;
      case 'meleeSwing':
        if (!this._gate('swing', 0.05)) return;
        this.noise({ freq: 2600, freqTo: 700, decay: 0.14, peak: 0.14 * v, q: 1.4, filter: 'bandpass' });
        this.tone(1400, { type: 'triangle', slideTo: 420, decay: 0.12, peak: 0.08 * v });
        break;
      case 'meleeHit':
        this.noise({ freq: 1200, freqTo: 180, decay: 0.16, peak: 0.24 * v, q: 0.7 });
        this.tone(240, { type: 'square', slideTo: 90, decay: 0.16, peak: 0.2 * v, filter: 'lowpass', filterFreq: 1400 });
        this.tone(1800, { type: 'triangle', slideTo: 900, decay: 0.09, peak: 0.12 * v });
        break;
      case 'weaponSwap':
        this.tone(700, { type: 'square', slideTo: 1150, decay: 0.09, peak: 0.11 * v });
        this.noise({ freq: 3200, freqTo: 1400, decay: 0.07, peak: 0.07 * v, q: 2 });
        break;
      case 'ultCast':
        this.tone(90, { type: 'sawtooth', slideTo: 300, slideTime: 0.7, decay: 0.8, attack: 0.05, peak: 0.24 * v, filter: 'lowpass', filterFreq: 600, filterTo: 2400 });
        this.noise({ freq: 300, freqTo: 2200, decay: 0.9, attack: 0.25, peak: 0.2 * v, q: 0.6 });
        break;
      case 'lightning':
        if (!this._gate('lightning', 0.06)) return;
        this.noise({ freq: 6000, freqTo: 900, decay: 0.18, peak: 0.26 * v, q: 0.5, filter: 'highpass' });
        this.tone(180, { type: 'sawtooth', slideTo: 60, decay: 0.2, peak: 0.16 * v, filter: 'lowpass', filterFreq: 900 });
        break;
      case 'ultEject':
        this.noise({ freq: 900, freqTo: 3000, decay: 0.35, peak: 0.3 * v, q: 0.5 });
        this.tone(140, { type: 'sawtooth', slideTo: 560, slideTime: 0.3, decay: 0.4, peak: 0.24 * v, filter: 'lowpass', filterFreq: 2000 });
        break;
      case 'tornadoWind':
        this.noise({ freq: 420, freqTo: 1500, decay: 0.9, attack: 0.18, hold: 0.35, peak: 0.20 * v, q: 0.6, filter: 'bandpass' });
        this.tone(120, { type: 'sawtooth', slideTo: 320, slideTime: 0.8, decay: 0.9, attack: 0.2, peak: 0.07 * v, filter: 'lowpass', filterFreq: 700 });
        break;
      case 'tornadoCast':
        this.tone(180, { type: 'triangle', slideTo: 520, decay: 0.3, peak: 0.14 * v });
        break;
      case 'grappleFire':
        this.tone(900, { type: 'square', slideTo: 1600, decay: 0.09, peak: 0.13 * v });
        this.noise({ freq: 2200, freqTo: 900, decay: 0.08, peak: 0.08 * v });
        break;
      case 'grappleHit':
        this.tone(420, { type: 'square', slideTo: 260, decay: 0.13, peak: 0.16 * v });
        this.noise({ freq: 900, freqTo: 250, decay: 0.1, peak: 0.1 * v });
        break;
      case 'jump':
        if (!this._gate('jump', 0.05)) return;
        this.tone(340 * (opts.pitch || 1), { type: 'triangle', slideTo: 620, decay: 0.11, peak: 0.11 * v });
        break;
      case 'land':
        if (!this._gate('land', 0.06)) return;
        this.noise({ freq: 420, freqTo: 130, decay: 0.11, peak: 0.13 * v, q: 0.6 });
        break;
      case 'build':
        this.tone(520, { type: 'triangle', slideTo: 940, decay: 0.16, peak: 0.14 * v });
        this.tone(780, { type: 'sine', slideTo: 1300, decay: 0.2, peak: 0.08 * v, delay: 0.04 });
        break;
      case 'platformBreak':
        this.noise({ freq: 1400, freqTo: 260, decay: 0.22, peak: 0.14 * v, q: 0.7 });
        break;
      case 'portalHit':
        if (!this._gate('portalHit', 0.05)) return;
        this.tone(150, { type: 'sawtooth', slideTo: 70, decay: 0.22, peak: 0.24 * v, filter: 'lowpass', filterFreq: 900 });
        this.noise({ freq: 800, freqTo: 180, decay: 0.18, peak: 0.16 * v });
        break;
      case 'portalCritical':
        this.tone(880, { type: 'square', slideTo: 660, decay: 0.22, peak: 0.16 * v });
        this.tone(660, { type: 'square', slideTo: 880, decay: 0.22, peak: 0.16 * v, delay: 0.26 });
        break;
      case 'portalDestroy':
        this.noise({ freq: 1800, freqTo: 60, decay: 1.6, peak: 0.45 * v, q: 0.4, filter: 'lowpass' });
        this.tone(220, { type: 'sawtooth', slideTo: 34, slideTime: 1.4, decay: 1.5, peak: 0.3 * v, filter: 'lowpass', filterFreq: 1400, filterTo: 180 });
        this.tone(90, { type: 'sine', slideTo: 30, decay: 1.8, peak: 0.32 * v, delay: 0.06 });
        break;
      case 'pickup':
        this.tone(n('E', 5), { type: 'triangle', decay: 0.09, peak: 0.14 * v });
        this.tone(n('B', 5), { type: 'triangle', decay: 0.14, peak: 0.12 * v, delay: 0.07 });
        break;
      case 'kitPickup':
        this.tone(n('C', 5), { type: 'square', decay: 0.09, peak: 0.13 * v });
        this.tone(n('G', 5), { type: 'square', decay: 0.16, peak: 0.11 * v, delay: 0.08 });
        break;
      case 'kitDrop':
        this.tone(300, { type: 'square', slideTo: 140, decay: 0.16, peak: 0.13 * v });
        break;
      case 'repairTick':
        if (!this._gate('repairTick', 0.14)) return;
        this.tone(520 + (opts.progress || 0) * 500, { type: 'sine', decay: 0.07, peak: 0.09 * v });
        break;
      case 'repairDone':
        [0, 0.09, 0.18, 0.3].forEach((d, i) => {
          this.tone(n(['C', 'E', 'G', 'C'][i], i === 3 ? 6 : 5), { type: 'triangle', decay: 0.22, peak: 0.15 * v, delay: d });
        });
        break;
      case 'repairFail':
        this.tone(320, { type: 'square', slideTo: 120, decay: 0.24, peak: 0.15 * v });
        break;
      case 'death':
        this.noise({ freq: 1200, freqTo: 90, decay: 0.7, peak: 0.3 * v, q: 0.5 });
        this.tone(420, { type: 'sawtooth', slideTo: 60, slideTime: 0.6, decay: 0.7, peak: 0.22 * v, filter: 'lowpass', filterFreq: 1800, filterTo: 200 });
        break;
      case 'voidDeath':
        this.tone(180, { type: 'sine', slideTo: 28, slideTime: 1.1, decay: 1.2, peak: 0.28 * v });
        this.noise({ freq: 500, freqTo: 60, decay: 1.0, peak: 0.2 * v, q: 0.4, filter: 'lowpass' });
        break;
      case 'respawn':
        this.tone(200, { type: 'triangle', slideTo: 900, decay: 0.3, peak: 0.16 * v });
        this.tone(300, { type: 'sine', slideTo: 1400, decay: 0.36, peak: 0.1 * v, delay: 0.05 });
        break;
      case 'overtimeWarn':
        [0, 0.34, 0.68].forEach((d) => {
          this.tone(320, { type: 'square', slideTo: 240, decay: 0.3, peak: 0.2 * v, delay: d });
        });
        break;
      case 'overtimeStart':
        this.noise({ freq: 200, freqTo: 2400, decay: 2.2, attack: 1.2, peak: 0.26 * v, q: 0.4 });
        this.tone(70, { type: 'sawtooth', slideTo: 190, slideTime: 2.0, decay: 2.2, attack: 0.6, peak: 0.2 * v, filter: 'lowpass', filterFreq: 500 });
        break;
      case 'countdown':
        this.tone(opts.final ? 880 : 520, { type: 'square', decay: 0.22, peak: 0.2 * v });
        break;
      case 'uiMove':
        this.tone(620, { type: 'square', decay: 0.045, peak: 0.07 * v });
        break;
      case 'uiConfirm':
        this.tone(560, { type: 'square', decay: 0.07, peak: 0.11 * v });
        this.tone(840, { type: 'square', decay: 0.11, peak: 0.09 * v, delay: 0.06 });
        break;
      case 'uiBack':
        this.tone(420, { type: 'square', slideTo: 260, decay: 0.11, peak: 0.09 * v });
        break;
      case 'victory':
        [n('C', 5), n('E', 5), n('G', 5), n('C', 6), n('G', 5), n('C', 6)].forEach((f, i) => {
          this.tone(f, { type: 'triangle', decay: 0.4, peak: 0.2 * v, delay: i * 0.13 });
          this.tone(f / 2, { type: 'sine', decay: 0.5, peak: 0.12 * v, delay: i * 0.13 });
        });
        break;
      case 'defeat':
        [n('G', 4), n('E', 4), n('C', 4), n('G', 3)].forEach((f, i) => {
          this.tone(f, { type: 'triangle', decay: 0.55, peak: 0.17 * v, delay: i * 0.19 });
        });
        break;
      case 'roundWin':
        [n('G', 4), n('C', 5), n('E', 5)].forEach((f, i) => {
          this.tone(f, { type: 'triangle', decay: 0.3, peak: 0.18 * v, delay: i * 0.11 });
        });
        break;
      case 'cooldownReady':
        if (!this._gate('cdReady', 0.05)) return;
        this.tone(1100, { type: 'sine', decay: 0.07, peak: 0.06 * v });
        break;
      default:
        break;
    }
  }

  // ------------------------------------------------------------------- music
  /**
   * Each track gets its own element and gain, wired up once and left alone.
   * Switching modes is then only a pair of gain ramps, which is what makes the
   * menu → battle handover a crossfade rather than a cut.
   *
   * A track that cannot load is marked `failed`; `startMusic` treats that mode
   * as having no track and drops through to the synthesized loop.
   */
  _loadTracks() {
    if (this.tracks || !this.ctx) return;
    this.tracks = {};
    for (const [mode, file] of Object.entries(MUSIC_TRACKS)) {
      const el = new Audio(MUSIC_DIR + encodeURIComponent(file));
      el.loop = true;
      el.preload = 'auto';
      const track = { el, gain: this.ctx.createGain(), failed: false, stopTimer: null };
      track.gain.gain.value = 0;
      try {
        this.ctx.createMediaElementSource(el).connect(track.gain);
        track.gain.connect(this.music);
      } catch {
        // Older Safari throws if the element is reused; treat it as a miss.
        track.failed = true;
      }
      el.addEventListener('error', () => {
        console.warn(`music track failed to load: ${file}`);
        track.failed = true;
        // Only rescue the mode we are actually in — otherwise a failed battle
        // track would interrupt the menu.
        if (this.musicMode === mode && this.musicPlaying) this._startLoop();
      });
      this.tracks[mode] = track;
    }
  }

  /** @returns {{el:HTMLAudioElement,gain:GainNode}|null} playable track, if any. */
  _track(mode) {
    const t = this.tracks && this.tracks[mode];
    return t && !t.failed ? t : null;
  }

  startMusic(mode = 'menu') {
    if (!this.ready) return;
    this.musicMode = mode;
    this.musicPlaying = true;

    const wanted = this._track(mode);
    if (!wanted) {
      // Only this mode's track is missing — anything still playing belongs to
      // the mode we are leaving, so it has to go down before the loop comes up.
      if (this.tracks) for (const track of Object.values(this.tracks)) this._fadeOut(track);
      this._startLoop();
      return;
    }

    this._stopLoop();
    const t = this.now;
    for (const [m, track] of Object.entries(this.tracks)) {
      if (track.failed) continue;
      if (track.stopTimer) { clearTimeout(track.stopTimer); track.stopTimer = null; }
      if (m === mode) {
        // Coming in from silence, take it from the top — every match should
        // open on the same bar rather than wherever the last one left off.
        if (track.gain.gain.value < 0.01) {
          try { track.el.currentTime = 0; } catch { /* not seekable yet */ }
        }
        track.gain.gain.cancelScheduledValues(t);
        track.gain.gain.setValueAtTime(track.gain.gain.value, t);
        track.gain.gain.linearRampToValueAtTime(TRACK_GAIN, t + CROSSFADE * 0.6);
        track.el.play().catch(() => { /* gesture came too early; next one wins */ });
      } else {
        this._fadeOut(track);
      }
    }
  }

  stopMusic() {
    this.musicPlaying = false;
    this._stopLoop();
    if (!this.tracks) return;
    for (const track of Object.values(this.tracks)) this._fadeOut(track);
  }

  /** Ramp a track down and only pause it once it is silent. */
  _fadeOut(track) {
    if (track.failed) return;
    const t = this.now;
    track.gain.gain.cancelScheduledValues(t);
    track.gain.gain.setValueAtTime(track.gain.gain.value, t);
    track.gain.gain.linearRampToValueAtTime(0, t + CROSSFADE);
    if (track.stopTimer) clearTimeout(track.stopTimer);
    track.stopTimer = setTimeout(() => {
      track.stopTimer = null;
      track.el.pause();
    }, CROSSFADE * 1000 + 60);
  }

  setIntensity(v) { this.musicIntensity = Math.max(0, Math.min(1, v)); }

  /**
   * The original two-bar bass/arp sequencer, whose tempo, filter and layers
   * follow `intensity` (0 = menu, 1 = overtime). Now only the fallback for a
   * track that would not load.
   */
  _startLoop() {
    if (!this.ready || this.musicTimer) return;
    this.musicStep = 0;
    const tick = () => {
      if (!this.musicPlaying) return;
      this._musicStep();
      const bpm = 104 + this.musicIntensity * 42;
      this.musicTimer = setTimeout(tick, (60 / bpm / 2) * 1000);
    };
    tick();
  }

  _stopLoop() {
    if (this.musicTimer) { clearTimeout(this.musicTimer); this.musicTimer = null; }
  }

  _musicStep() {
    if (!this.ready) return;
    const s = this.musicStep++;
    const bar = Math.floor(s / 8) % 4;
    const beat = s % 8;
    const menu = this.musicMode === 'menu';
    const root = [n('A', 2), n('F', 2), n('C', 3), n('G', 2)][bar];
    const vol = menu ? 0.7 : 1;

    // Bass pulse on every off-beat.
    if (beat % 2 === 0) {
      this.tone(root, {
        type: 'sawtooth', decay: 0.2, peak: 0.16 * vol, bus: this.music,
        filter: 'lowpass', filterFreq: 300 + this.musicIntensity * 700, q: 3,
      });
    }
    // Kick.
    if (!menu && (beat === 0 || beat === 4 || (beat === 6 && this.musicIntensity > 0.5))) {
      this.tone(150, { type: 'sine', slideTo: 42, decay: 0.19, peak: 0.30, bus: this.music });
    }
    // Hat.
    if (!menu && beat % 2 === 1) {
      this.noise({ freq: 7000, decay: 0.035, peak: 0.045 + this.musicIntensity * 0.05, q: 2, bus: this.music, filter: 'highpass' });
    }
    // Arp lead.
    const scale = [0, 3, 5, 7, 10, 12];
    if (menu ? beat % 2 === 0 : true) {
      const step = scale[(s * (menu ? 1 : 3)) % scale.length];
      const f = root * 4 * Math.pow(2, step / 12);
      this.tone(f, {
        type: menu ? 'triangle' : 'square',
        decay: menu ? 0.3 : 0.13,
        peak: (menu ? 0.055 : 0.05) + this.musicIntensity * 0.03,
        bus: this.music,
        filter: 'lowpass', filterFreq: 1400 + this.musicIntensity * 3600,
      });
    }
    // Overtime siren pad.
    if (this.musicIntensity > 0.55 && beat === 0) {
      this.tone(n('A', 3), {
        type: 'sawtooth', slideTo: n('A', 3) * 1.06, slideTime: 1.2,
        decay: 1.1, attack: 0.3, peak: 0.07, bus: this.music,
        filter: 'bandpass', filterFreq: 700, q: 6,
      });
    }
  }
}
