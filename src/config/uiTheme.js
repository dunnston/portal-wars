/**
 * uiTheme.js — presentation tokens for the HUD and menu layer.
 *
 * These are the values from the UI design handoff. They are deliberately kept
 * apart from `theme.js`, which owns the colours of things that exist *in the
 * world* (portals, projectiles, shields). Retuning the HUD must never shift
 * what a projectile looks like mid-flight.
 *
 * The design was drawn on a 1480×832 frame; the arena is 1600×900. Same 16:9,
 * so one scale factor carries every measurement across — always go through
 * `S()` rather than pre-multiplying by hand, or the next person to compare the
 * code against the handoff will not be able to.
 */

const DESIGN_W = 1480;
export const UI_SCALE = 1600 / DESIGN_W; // 1.0811 — 832 * this is 899.5 ≈ 900

/** Design px → arena px. */
export const S = (n) => Math.round(n * UI_SCALE);

// ------------------------------------------------------------------- fonts
// Self-hosted in assets/fonts and declared in styles.css. The fallbacks are the
// old stack, so a font that fails to load degrades to the previous look rather
// than to a serif.
export const FONT_DISPLAY = '"Baloo 2", "Trebuchet MS", "Segoe UI", sans-serif';
export const FONT_UI = 'Nunito, "Trebuchet MS", "Segoe UI", sans-serif';

// ------------------------------------------------------------------ colour
export const UI = {
  textPrimary: '#ffffff',
  textBright: '#eaf3ff',
  textCooldown: '#eaf6ff',
  textCard: '#dfe9fb',
  textMuted: '#8ea3cc',
  textMuted2: '#9db4dc',
  textMuted3: '#8296bd',
  textDim: '#5f77a6',

  disabledIcon: '#5d7ba6',
  disabledKeyText: '#7f9ac4',

  statPositive: '#8ff0c0',
  warning: '#ffb057',
  danger: '#ff5f6d',
  dangerSoft: '#ff8b95',

  // Neutral chip used by the input legend and un-teamed key caps.
  chipBg: 'rgba(140,175,225,.14)',
  chipBorder: 'rgba(140,175,225,.3)',
  chipText: '#cfe0fa',

  // Panels shared by the screens the handoff did not cover, kept on the same
  // recipe as the designed ones so the game reads as one product.
  panelBg: 'linear',           // marker: panels use vGradient(panelTop, panelBottom)
  panelTop: 'rgba(20,34,68,.72)',
  panelBottom: 'rgba(9,18,40,.86)',
  panelBorder: 'rgba(130,165,220,.24)',

  cardTop: 'rgba(20,34,68,.6)',
  cardBottom: 'rgba(9,18,40,.8)',
  cardBorder: 'rgba(130,165,220,.24)',
  cardIconBg: 'rgba(130,165,220,.08)',
  cardIconBorder: 'rgba(130,165,220,.22)',
  cardIcon: '#a9c2ea',

  // The dark inset used *inside* the glyphs themselves (shield tiers, knife
  // grip). Fixed, not tinted — it reads as a cut, not as a colour.
  glyphInk: '#0a1428',
};

/**
 * Per-player HUD palette, indexed by player slot.
 * `accent` drives borders, key caps, pips and glow; `on` is text drawn on top
 * of a solid accent fill.
 */
export const UI_TEAMS = [
  {
    accent: '#5fd8ff',
    bright: '#6fe0ff',
    icon: '#c8ecff',
    fillLight: '#7fe6ff',
    fillDark: '#2c9fd8',
    on: '#062038',
    dim: '#6d86b4',
    plateTop: 'rgba(10,28,58,.92)',
    plateBottom: 'rgba(7,17,40,.92)',
    track: 'rgba(6,14,32,.9)',
    tileTop: 'rgba(34,86,134,.9)',
    tileBottom: 'rgba(11,30,58,.95)',
    trayTop: 'rgba(10,26,54,.88)',
    trayBottom: 'rgba(6,14,34,.92)',
    cdTop: 'rgba(18,40,68,.9)',
    cdBottom: 'rgba(8,20,42,.95)',
    tileInset: 0.16,
  },
  {
    accent: '#ff9a3c',
    bright: '#ffab55',
    icon: '#ffd9a8',
    fillLight: '#ffc178',
    fillDark: '#e8781f',
    on: '#331200',
    dim: '#a87d5a',
    plateTop: 'rgba(46,20,10,.92)',
    plateBottom: 'rgba(26,11,6,.92)',
    track: 'rgba(28,10,4,.9)',
    tileTop: 'rgba(132,64,20,.9)',
    tileBottom: 'rgba(46,18,8,.95)',
    trayTop: 'rgba(50,22,10,.88)',
    trayBottom: 'rgba(24,10,5,.92)',
    cdTop: 'rgba(62,34,16,.9)',
    cdBottom: 'rgba(30,14,6,.95)',
    tileInset: 0.14,
  },
];

// ----------------------------------------------------------------- shadows
export const SHADOW = {
  plate: { blur: S(30), y: S(10), color: 'rgba(0,0,0,.5)' },
  tray: { blur: S(34), y: S(14), color: 'rgba(0,0,0,.55)' },
  tile: { blur: S(16), y: S(6), color: 'rgba(0,0,0,.5)' },
  card: { blur: S(40), y: S(18), color: 'rgba(0,0,0,.45)' },
  cardSelected: { blur: S(46), y: S(22), color: 'rgba(0,0,0,.55)' },
};

// -------------------------------------------------------------------- radii
export const R = {
  pip: S(3),
  bar: S(5),
  chip: S(6),
  tile: S(14),
  plate: S(14),
  tray: S(16),
  card: S(20),
  cardIcon: S(22),
  pill: 999,
};
