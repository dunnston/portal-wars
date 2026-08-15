import { ARENA_W, ARENA_H, BALANCE } from '../config/balance.js';
import { TEAMS, PALETTE } from '../config/theme.js';
import {
  hexA, roundRect, text, measure, star, fillRoundGrad, withShadow,
} from '../engine/draw.js';
import { drawPanel, drawKeyCap, drawChip } from './uiKit.js';
import { ACTION_LABELS, CONTROL_ORDER, KBM_LABELS, PAD_LABELS, DEVICE } from '../config/controls.js';
import { drawAbilityGlyph } from './abilityBar.js';
import { drawIcon, UPGRADE_ICON } from './icons.js';
import { S, R, UI, UI_TEAMS, SHADOW, FONT_DISPLAY } from '../config/uiTheme.js';
import { clamp, TAU } from '../core/util.js';

// ---------------------------------------------------------------- backdrop
const stars = [];
for (let i = 0; i < 90; i++) {
  stars.push({
    x: Math.random() * ARENA_W, y: Math.random() * ARENA_H,
    r: 0.6 + Math.random() * 1.9, p: Math.random() * 10, s: 4 + Math.random() * 22,
  });
}
const menuIslands = [];
for (let i = 0; i < 9; i++) {
  menuIslands.push({
    x: Math.random() * ARENA_W, y: 120 + Math.random() * 700,
    w: 70 + Math.random() * 220, h: 18 + Math.random() * 46,
    sp: 3 + Math.random() * 12, a: 0.10 + Math.random() * 0.20,
  });
}

export function drawMenuBackdrop(ctx, t) {
  const g = ctx.createLinearGradient(0, 0, 0, ARENA_H);
  g.addColorStop(0, '#152a5e');
  g.addColorStop(0.5, '#101a44');
  g.addColorStop(1, '#07091f');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, ARENA_W, ARENA_H);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const s of stars) {
    const y = ((s.y - t * s.s) % ARENA_H + ARENA_H) % ARENA_H;
    ctx.globalAlpha = 0.25 + 0.35 * Math.sin(t * 2 + s.p);
    ctx.fillStyle = '#bfe4ff';
    ctx.beginPath();
    ctx.arc(s.x, y, s.r, 0, TAU);
    ctx.fill();
  }
  ctx.restore();

  ctx.save();
  for (const m of menuIslands) {
    const x = ((m.x + t * m.sp) % (ARENA_W + 400)) - 200;
    ctx.globalAlpha = m.a;
    ctx.fillStyle = '#2f4488';
    ctx.beginPath();
    ctx.ellipse(x, m.y, m.w / 2, m.h / 2, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#4d6cc0';
    ctx.beginPath();
    ctx.ellipse(x, m.y - m.h * 0.25, m.w / 2.3, m.h / 3, 0, 0, TAU);
    ctx.fill();
  }
  ctx.restore();

  const vg = ctx.createLinearGradient(0, ARENA_H - 200, 0, ARENA_H);
  vg.addColorStop(0, 'rgba(140,60,220,0)');
  vg.addColorStop(1, 'rgba(120,40,200,0.35)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, ARENA_H - 200, ARENA_W, 200);
}

export function drawScrim(ctx, alpha = 0.62) {
  ctx.save();
  ctx.fillStyle = `rgba(4,7,20,${alpha})`;
  ctx.fillRect(0, 0, ARENA_W, ARENA_H);
  ctx.restore();
}

export function drawHeading(ctx, title, sub) {
  text(ctx, title, ARENA_W / 2, 96, {
    size: S(52), weight: 800, font: FONT_DISPLAY, tracking: 0.02,
    color: UI.textPrimary, align: 'center',
    glow: 'rgba(120,190,255,.5)', glowBlur: S(26), outline: 7,
  });
  if (sub) {
    text(ctx, sub, ARENA_W / 2, 130, {
      size: S(14), weight: 700, tracking: 0.12, color: UI.textMuted, align: 'center',
    });
  }
}

export function drawFooterHint(ctx, hint) {
  text(ctx, hint, ARENA_W / 2, ARENA_H - 34, {
    size: S(13), weight: 700, tracking: 0.1, color: UI.textMuted, align: 'center',
  });
}

// ------------------------------------------------------------- how to play
const HOW_TO = [
  {
    title: 'THE OBJECTIVE',
    color: '#48e0ff',
    body: [
      'Each fighter has a magical portal on their home island.',
      'While your portal lives, you respawn at it forever.',
      'Destroy the enemy portal, then land the final blow —',
      'only then are they eliminated and the round is yours.',
    ],
  },
  {
    title: 'AIM AND ATTACK',
    color: '#ffd36e',
    body: [
      'You aim freely with the mouse or the right stick, and',
      'shoot wherever you point.',
      '',
      'BLASTER — 12 rounds, short reload, heavy knockback.',
      'BLADE — swap weapons to swing a close-range arc that',
      '  hits far harder, and swats shots out of the air.',
      'Knocking someone into the void beats killing them.',
    ],
  },
  {
    title: 'SHIELD & GRAPPLE',
    color: '#7dffcf',
    body: [
      'SHIELD — a bubble that soaks damage and knockback for',
      '  a moment, or until its absorb pool shatters.',
      '',
      'GRAPPLE — fires wherever you are aiming and bites into',
      '  real terrain, including your own platforms. The catch',
      '  arrests your fall, so it is your lifeline — and your',
      '  only way out of an enemy ultimate.',
    ],
  },
  {
    title: 'THE TORNADO — ULTIMATE',
    color: '#ff9b4d',
    body: [
      'A long cooldown, and worth the wait.',
      '',
      'It marks a spot, then drags everyone nearby into the eye,',
      'holds them there while lightning tears through them, and',
      'finally hurls them out.',
      '',
      'Caught in one? Grapple. It halves the pull and is the',
      'difference between landing safely and landing nowhere.',
    ],
  },
  {
    title: 'PLATFORMS & REPAIRS',
    color: '#9d7dff',
    body: [
      'PLATFORM — drops straight under your feet and lasts two',
      '  seconds. An emergency floor over the void, a mid-air',
      '  pivot, or a shot-blocker. Then it is gone.',
      '',
      'REPAIR KITS spawn at the centre. Carrying one stows your',
      'weapons. Take it home and HOLD interact — damage or a',
      'tornado cancels it, and anyone can steal a dropped kit.',
    ],
  },
  {
    title: 'THE RISING VOID',
    color: PALETTE.voidGlow,
    body: [
      'After 1:30 the void begins to climb. The low route',
      'drowns first, then the bases. Portals destabilise and',
      'take steady damage; repairs only half-heal.',
      'Nobody stalls forever.',
    ],
  },
];

export function howToPageCount() { return HOW_TO.length; }

export function drawHowTo(ctx, page, t) {
  const p = HOW_TO[clamp(page, 0, HOW_TO.length - 1)];
  drawHeading(ctx, 'HOW TO PLAY', `${page + 1} / ${HOW_TO.length}`);

  const w = 920;
  const h = 420;
  const x = (ARENA_W - w) / 2;
  const y = 190;
  drawPanel(ctx, x, y, w, h, { border: hexA(p.color, 0.4) });

  text(ctx, p.title, ARENA_W / 2, y + 54, {
    size: 32, color: p.color, align: 'center', glow: p.color, glowBlur: 16,
  });

  let ly = y + 104;
  for (const line of p.body) {
    text(ctx, line, ARENA_W / 2, ly, { size: 20, color: 'rgba(226,240,255,0.92)', align: 'center' });
    ly += 30;
  }

  for (let i = 0; i < HOW_TO.length; i++) {
    const dx = ARENA_W / 2 - (HOW_TO.length - 1) * 12 + i * 24;
    ctx.beginPath();
    ctx.arc(dx, y + h - 26, i === page ? 6 : 4, 0, TAU);
    ctx.fillStyle = i === page ? p.color : 'rgba(255,255,255,0.25)';
    ctx.fill();
  }

  drawFooterHint(ctx, '← →  turn page      ENTER / ESC  back');
}

// ---------------------------------------------------------------- controls
export function drawControls(ctx, t) {
  drawHeading(ctx, 'CONTROLS', 'Play with a gamepad or with keyboard + mouse — two pads means local versus');

  const cols = [
    { title: 'KEYBOARD + MOUSE', labels: KBM_LABELS, color: '#48e0ff' },
    { title: 'XBOX CONTROLLER', labels: PAD_LABELS, color: '#7dffcf' },
  ];

  const colW = 600;
  const gap = 48;
  const x0 = (ARENA_W - (colW * 2 + gap)) / 2;
  const y = 180;
  const h = 578;

  cols.forEach((col, i) => {
    const x = x0 + i * (colW + gap);
    drawPanel(ctx, x, y, colW, h, { border: hexA(col.color, 0.45) });
    text(ctx, col.title, x + colW / 2, y + 42, {
      size: 25, color: col.color, align: 'center', glow: hexA(col.color, 0.6), glowBlur: 14,
    });

    let ry = y + 74;
    for (const action of CONTROL_ORDER) {
      const isAbility = ['shield', 'melee', 'grapple', 'ult', 'build'].includes(action);
      if (isAbility) {
        drawAbilityGlyph(ctx, action, x + 34, ry + 20, 11, hexA(col.color, 0.9));
      }
      text(ctx, ACTION_LABELS[action], x + (isAbility ? 56 : 26), ry + 25, {
        size: 17, color: isAbility ? '#ffffff' : 'rgba(224,238,255,0.9)',
      });
      const cap = col.labels[action] || '—';
      const cw = Math.max(46, measure(ctx, cap, { size: 15 }) + 22);
      drawKeyCap(ctx, x + colW - 26 - cw, ry + 6, cap, {
        fill: hexA('#101a36', 0.95), border: hexA(col.color, 0.6),
      });
      ry += 44;
    }
  });

  text(ctx, 'ESC / START — pause      ·      Hold interact at your own portal to repair',
    ARENA_W / 2, y + h + 32, { size: 16, color: 'rgba(180,205,245,0.8)', align: 'center' });
  drawFooterHint(ctx, 'ENTER / ESC  back');
}

// ------------------------------------------------------------ setup lobby
export function drawSetup(ctx, state, t) {
  drawHeading(ctx, 'CHOOSE YOUR CONTROLS',
    state.slots.length > 1
      ? 'Each player picks a device — two pads, or a pad and the keyboard'
      : 'Pick how you want to play');

  const cardW = 420;
  const gap = 60;
  const total = state.slots.length * cardW + (state.slots.length - 1) * gap;
  const x0 = (ARENA_W - total) / 2;
  const y = 240;
  const h = 320;

  state.slots.forEach((slot, i) => {
    const team = TEAMS[slot.player];
    const x = x0 + i * (cardW + gap);
    const sel = i === state.cursor;
    const device = slot.device;
    const conflict = slot.conflict;

    drawPanel(ctx, x, y, cardW, h, {
      border: conflict ? 'rgba(255,95,109,0.9)'
        : sel ? hexA(team.primary, 0.95) : hexA(team.primary, 0.35),
      borderWidth: sel ? 3 : 2,
      fill: sel ? hexA(team.dark, 0.85) : 'rgba(8,13,32,0.85)',
    });

    text(ctx, team.name, x + cardW / 2, y + 48, {
      size: 30, color: team.primary, align: 'center', glow: hexA(team.primary, 0.6), glowBlur: 14,
    });
    text(ctx, slot.title, x + cardW / 2, y + 76, {
      size: 15, color: 'rgba(200,222,255,0.7)', align: 'center',
    });

    drawDeviceIcon(ctx, x + cardW / 2, y + 140, device ? device.type : DEVICE.NONE,
      device ? (sel ? team.accent : '#93a6c9') : '#5b6a8c');

    text(ctx, device ? device.name : 'No device', x + cardW / 2, y + 218, {
      size: 22, color: device ? '#ffffff' : 'rgba(200,210,235,0.5)', align: 'center',
    });

    if (conflict) {
      text(ctx, 'Already taken — pick another', x + cardW / 2, y + 248, {
        size: 15, color: '#ff8b95', align: 'center',
      });
    } else if (sel) {
      text(ctx, '← →  change device', x + cardW / 2, y + 248, {
        size: 15, color: hexA(team.primary, 0.9), align: 'center',
        alpha: 0.6 + 0.4 * Math.sin(t * 4),
      });
    }

    if (slot.cpu) {
      text(ctx, 'CPU OPPONENT', x + cardW / 2, y + 218, {
        size: 22, color: '#ffd36e', align: 'center',
      });
    }
  });

  // One place owns everything under the cards, so callers can't stack a second
  // line on top of these.
  let ly = y + h + 44;
  if (state.note) {
    text(ctx, state.note.text, ARENA_W / 2, ly, {
      size: 17, color: state.note.color || 'rgba(255,211,110,0.9)', align: 'center',
    });
    ly += 32;
  }
  if (state.padCount === 0) {
    text(ctx, 'No gamepads detected — plug one in and press a button, it will appear here.',
      ARENA_W / 2, ly, { size: 16, color: 'rgba(255,211,110,0.85)', align: 'center' });
  } else {
    text(ctx, `${state.padCount} gamepad${state.padCount === 1 ? '' : 's'} detected`,
      ARENA_W / 2, ly, { size: 16, color: 'rgba(125,255,207,0.85)', align: 'center' });
  }

  const ready = state.canStart;
  const pulse = 0.6 + 0.4 * Math.sin(t * 4);
  text(ctx, ready ? 'ENTER — start match' : 'Every player needs a device',
    ARENA_W / 2, ARENA_H - 92, {
      size: 24, color: ready ? '#ffffff' : 'rgba(200,210,235,0.5)', align: 'center',
      alpha: ready ? pulse : 1,
    });
  drawFooterHint(ctx, state.slots.length > 1 ? '↑ ↓ / TAB  switch player      ← →  device      ESC  back' : '← →  device      ESC  back');
}

function drawDeviceIcon(ctx, cx, cy, type, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';

  if (type === DEVICE.PAD) {
    ctx.beginPath();
    ctx.moveTo(cx - 46, cy - 4);
    ctx.quadraticCurveTo(cx - 52, cy + 30, cx - 30, cy + 30);
    ctx.quadraticCurveTo(cx - 18, cy + 30, cx - 12, cy + 16);
    ctx.lineTo(cx + 12, cy + 16);
    ctx.quadraticCurveTo(cx + 18, cy + 30, cx + 30, cy + 30);
    ctx.quadraticCurveTo(cx + 52, cy + 30, cx + 46, cy - 4);
    ctx.quadraticCurveTo(cx + 40, cy - 26, cx, cy - 26);
    ctx.quadraticCurveTo(cx - 40, cy - 26, cx - 46, cy - 4);
    ctx.closePath();
    ctx.stroke();
    ctx.globalAlpha = 0.18;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(cx - 22, cy - 2, 7, 0, TAU);
    ctx.arc(cx + 22, cy + 8, 7, 0, TAU);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - 4, cy - 8); ctx.lineTo(cx + 10, cy - 8);
    ctx.moveTo(cx + 3, cy - 15); ctx.lineTo(cx + 3, cy - 1);
    ctx.stroke();
  } else if (type === DEVICE.KBM) {
    ctx.beginPath();
    roundRect(ctx, cx - 52, cy - 20, 66, 40, 6);
    ctx.stroke();
    ctx.globalAlpha = 0.18;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.lineWidth = 2;
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 4; c++) {
        ctx.strokeRect(cx - 46 + c * 14, cy - 14 + r * 11, 9, 7);
      }
    }
    ctx.lineWidth = 3;
    ctx.beginPath();
    roundRect(ctx, cx + 24, cy - 22, 28, 44, 14);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx + 38, cy - 22);
    ctx.lineTo(cx + 38, cy - 2);
    ctx.stroke();
  } else {
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 26, 0, TAU);
    ctx.moveTo(cx - 18, cy - 18);
    ctx.lineTo(cx + 18, cy + 18);
    ctx.stroke();
  }
  ctx.restore();
}

// -------------------------------------------------------------- LAN lobby
export function drawNetLobby(ctx, state, t) {
  drawHeading(ctx, 'LAN VERSUS', 'Both players must be on the same network');

  const w = 880;
  const x = (ARENA_W - w) / 2;
  const y = 200;

  if (state.phase === 'choose') {
    drawPanel(ctx, x, y, w, 300);
    const opts = [
      { label: 'HOST A MATCH', hint: 'Creates a room and shows a 4-letter code' },
      { label: 'JOIN A MATCH', hint: 'Enter the code the host reads out to you' },
    ];
    opts.forEach((o, i) => {
      const sel = i === state.cursor;
      const oy = y + 70 + i * 100;
      if (sel) {
        roundRect(ctx, x + 40, oy - 34, w - 80, 72, 12);
        ctx.fillStyle = hexA('#48e0ff', 0.14 + 0.06 * Math.sin(t * 5));
        ctx.fill();
        ctx.strokeStyle = hexA('#48e0ff', 0.9);
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      text(ctx, o.label, ARENA_W / 2, oy, {
        size: 28, color: sel ? '#ffffff' : 'rgba(215,232,255,0.85)', align: 'center',
      });
      text(ctx, o.hint, ARENA_W / 2, oy + 26, {
        size: 15, color: 'rgba(175,200,240,0.7)', align: 'center',
      });
    });
    text(ctx, `Server: ${state.serverLabel}`, ARENA_W / 2, y + 268, {
      size: 14, color: 'rgba(160,185,225,0.65)', align: 'center',
    });
    drawFooterHint(ctx, '↑ ↓  choose      ENTER  confirm      ESC  back');
    return;
  }

  if (state.phase === 'join') {
    drawPanel(ctx, x, y, w, 260);
    text(ctx, 'ENTER MATCH CODE', ARENA_W / 2, y + 60, { size: 24, color: '#48e0ff', align: 'center' });

    const boxes = 4;
    const bw = 88;
    const bgap = 18;
    const bx = ARENA_W / 2 - (boxes * bw + (boxes - 1) * bgap) / 2;
    for (let i = 0; i < boxes; i++) {
      const filled = i < state.code.length;
      const active = i === state.code.length;
      roundRect(ctx, bx + i * (bw + bgap), y + 92, bw, 92, 12);
      ctx.fillStyle = filled ? 'rgba(20,40,80,0.95)' : 'rgba(10,16,34,0.9)';
      ctx.fill();
      ctx.strokeStyle = active ? hexA('#48e0ff', 0.5 + 0.5 * Math.sin(t * 6)) : 'rgba(120,150,210,0.4)';
      ctx.lineWidth = active ? 3 : 2;
      ctx.stroke();
      if (filled) {
        text(ctx, state.code[i], bx + i * (bw + bgap) + bw / 2, y + 158, {
          size: 52, color: '#ffffff', align: 'center',
        });
      }
    }
    text(ctx, 'Type the code, then press ENTER', ARENA_W / 2, y + 218, {
      size: 16, color: 'rgba(190,215,255,0.75)', align: 'center',
    });
    drawFooterHint(ctx, 'BACKSPACE  delete      ENTER  join      ESC  back');
    return;
  }

  // hosting / connecting / error
  drawPanel(ctx, x, y, w, 320);
  if (state.phase === 'hosting') {
    text(ctx, 'YOUR MATCH CODE', ARENA_W / 2, y + 60, { size: 22, color: 'rgba(200,222,255,0.8)', align: 'center' });
    text(ctx, state.code || '····', ARENA_W / 2, y + 156, {
      size: 92, color: '#ffffff', align: 'center', glow: '#4fd8ff', glowBlur: 30, outline: 8,
    });
    text(ctx, 'Read this out to the other player', ARENA_W / 2, y + 200, {
      size: 18, color: 'rgba(190,215,255,0.8)', align: 'center',
    });
    const dots = '.'.repeat(1 + (Math.floor(t * 2) % 3));
    text(ctx, `Waiting for them to join${dots}`, ARENA_W / 2, y + 248, {
      size: 20, color: '#7dffcf', align: 'center',
    });
    if (state.addresses?.length) {
      text(ctx, `They should open  http://${state.addresses[0]}`, ARENA_W / 2, y + 288, {
        size: 15, color: 'rgba(170,195,235,0.75)', align: 'center',
      });
    }
  } else if (state.phase === 'connecting') {
    const dots = '.'.repeat(1 + (Math.floor(t * 2) % 3));
    text(ctx, `Connecting${dots}`, ARENA_W / 2, y + 150, {
      size: 40, color: '#ffffff', align: 'center',
    });
    text(ctx, state.detail || '', ARENA_W / 2, y + 200, {
      size: 17, color: 'rgba(190,215,255,0.8)', align: 'center',
    });
  } else if (state.phase === 'error') {
    text(ctx, 'COULD NOT CONNECT', ARENA_W / 2, y + 120, {
      size: 38, color: '#ff8b95', align: 'center', glow: '#ff5f6d', glowBlur: 18,
    });
    wrapText(ctx, state.detail || 'Unknown error', ARENA_W / 2, y + 176, w - 120, 30, {
      size: 19, color: 'rgba(230,242,255,0.9)', align: 'center',
    });
    text(ctx, 'Make sure both machines opened the same server address.',
      ARENA_W / 2, y + 250, { size: 15, color: 'rgba(175,200,240,0.7)', align: 'center' });
  }
  drawFooterHint(ctx, 'ESC  back');
}

/** Small connection readout shown in-match. */
export function drawNetStatus(ctx, session) {
  if (!session || !session.isNetworked) return;
  const bad = session.state === 'stalled' || session.state === 'error';
  const label = session.state === 'error' ? (session.lastError || 'Disconnected')
    : session.state === 'stalled' ? 'Waiting for the other player…'
      : `${Math.round(session.ping)} ms`;
  const x = ARENA_W / 2;
  const y = ARENA_H - 16;
  text(ctx, label, x, y, {
    size: 14, color: bad ? '#ffd36e' : 'rgba(150,180,225,0.7)', align: 'center',
  });
  if (bad) {
    ctx.save();
    ctx.fillStyle = 'rgba(255,180,80,0.10)';
    ctx.fillRect(0, 0, ARENA_W, ARENA_H);
    ctx.restore();
  }
}

// ----------------------------------------------------------- round results
export function drawRoundResults(ctx, world, score, t, nextLabel) {
  // Deep enough that arena terrain does not drift through the stat rows.
  drawScrim(ctx, 0.88);
  const r = world.result;
  const winner = r && !r.draw ? r.winner : -1;
  const title = r?.draw ? 'DOUBLE ELIMINATION' : `${TEAMS[winner].name} TAKES THE ROUND`;
  const color = winner >= 0 ? TEAMS[winner].primary : '#ffffff';

  text(ctx, title, ARENA_W / 2, 132, {
    size: 50, color, align: 'center', glow: color, glowBlur: 26, outline: 7,
  });
  text(ctx, r?.draw ? 'The round will be replayed.' : `Round ${world.roundIndex + 1} complete`,
    ARENA_W / 2, 170, { size: 18, color: 'rgba(200,222,255,0.82)', align: 'center' });

  const cx = ARENA_W / 2;
  for (let side = 0; side < 2; side++) {
    const team = TEAMS[side];
    for (let i = 0; i < BALANCE.match.roundsToWin; i++) {
      const dir = side === 0 ? -1 : 1;
      const px = cx + dir * (60 + i * 34);
      ctx.save();
      if (score[side] > i) {
        ctx.shadowColor = hexA(team.primary, 0.9);
        ctx.shadowBlur = 16;
        ctx.fillStyle = team.primary;
      } else {
        ctx.fillStyle = 'rgba(255,255,255,0.15)';
      }
      star(ctx, px, 216, 5, 13, 5.6);
      ctx.fill();
      ctx.restore();
    }
  }

  const rows = [
    ['Damage dealt', (p) => Math.round(p.stats.damageDealt)],
    ['Portal damage', (p) => Math.round(p.stats.portalDamage)],
    ['Accuracy', (p) => (p.stats.shots ? `${Math.round((p.stats.hits / p.stats.shots) * 100)}%` : '—')],
    ['Blade hits', (p) => p.stats.melee],
    ['Ultimates', (p) => p.stats.ults],
    ['Knockouts', (p) => p.stats.kills],
    ['Deaths', (p) => p.stats.deaths],
    ['Repairs', (p) => p.stats.repairs],
  ];

  const w = 720;
  const x = (ARENA_W - w) / 2;
  const y = 258;
  drawPanel(ctx, x, y, w, rows.length * 40 + 62);

  text(ctx, TEAMS[0].name, x + 130, y + 38, { size: 20, color: TEAMS[0].primary, align: 'center' });
  text(ctx, TEAMS[1].name, x + w - 130, y + 38, { size: 20, color: TEAMS[1].primary, align: 'center' });

  rows.forEach((row, i) => {
    const ry = y + 74 + i * 40;
    if (i % 2 === 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.03)';
      ctx.fillRect(x + 12, ry - 20, w - 24, 36);
    }
    text(ctx, row[0], ARENA_W / 2, ry + 5, { size: 16, color: 'rgba(196,216,250,0.85)', align: 'center' });
    const a = String(row[1](world.players[0]));
    const b = String(row[1](world.players[1]));
    text(ctx, a, x + 130, ry + 6, {
      size: 21, color: parseFloat(a) > parseFloat(b) ? TEAMS[0].accent : 'rgba(230,242,255,0.9)', align: 'center',
    });
    text(ctx, b, x + w - 130, ry + 6, {
      size: 21, color: parseFloat(b) > parseFloat(a) ? TEAMS[1].accent : 'rgba(230,242,255,0.9)', align: 'center',
    });
  });

  text(ctx, nextLabel, ARENA_W / 2, ARENA_H - 60, {
    size: 24, color: '#ffffff', align: 'center', alpha: 0.6 + 0.4 * Math.sin(t * 4),
  });
}

// ----------------------------------------------------------- match results
export function drawMatchResults(ctx, matchState, t) {
  const winner = matchState.matchWinner;
  const team = TEAMS[winner];

  ctx.save();
  const g = ctx.createRadialGradient(ARENA_W / 2, 300, 40, ARENA_W / 2, 300, 700);
  g.addColorStop(0, hexA(team.primary, 0.22));
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, ARENA_W, ARENA_H);
  ctx.restore();

  const bob = Math.sin(t * 2) * 6;
  text(ctx, `${team.name} WINS`, ARENA_W / 2, 250 + bob, {
    size: 88, color: team.primary, align: 'center', glow: team.primary, glowBlur: 40, outline: 10,
  });
  text(ctx, 'MATCH VICTORY', ARENA_W / 2, 300 + bob, {
    size: 24, color: 'rgba(226,240,255,0.9)', align: 'center',
  });

  const scoreX = 78;
  text(ctx, String(matchState.score[0]), ARENA_W / 2 - scoreX, 380, { size: 60, color: '#ffffff', align: 'center', outline: 8 });
  text(ctx, '—', ARENA_W / 2, 380, { size: 48, color: 'rgba(220,235,255,0.7)', align: 'center', outline: 6 });
  text(ctx, String(matchState.score[1]), ARENA_W / 2 + scoreX, 380, { size: 60, color: '#ffffff', align: 'center', outline: 8 });
  text(ctx, TEAMS[0].name, ARENA_W / 2 - scoreX, 412, { size: 16, color: TEAMS[0].primary, align: 'center' });
  text(ctx, TEAMS[1].name, ARENA_W / 2 + scoreX, 412, { size: 16, color: TEAMS[1].primary, align: 'center' });

  if (matchState.totals) {
    const rows = [['Total damage', 0], ['Portal damage', 1], ['Knockouts', 2], ['Repairs', 3]];
    const w = 560;
    const x = (ARENA_W - w) / 2;
    const y = 448;
    drawPanel(ctx, x, y, w, rows.length * 36 + 24, { fill: 'rgba(8,13,32,0.7)' });
    rows.forEach((row, i) => {
      const ry = y + 34 + i * 36;
      text(ctx, row[0], ARENA_W / 2, ry, { size: 15, color: 'rgba(190,212,250,0.8)', align: 'center' });
      text(ctx, String(matchState.totals[0][row[1]]), x + 90, ry, { size: 19, color: TEAMS[0].accent, align: 'center' });
      text(ctx, String(matchState.totals[1][row[1]]), x + w - 90, ry, { size: 19, color: TEAMS[1].accent, align: 'center' });
    });
  }
}

// --------------------------------------------------------------- upgrades
// Screen 1E metrics.
const CARD_W = S(344);
const CARD_GAP = S(28);
const CARD_PAD_X = S(26);
const CARD_TOP = S(34);
const CARD_BOTTOM = S(30);
const CARD_GAP_Y = S(18);
const TILE = S(86);
const CARD_ICON = S(46);

export function drawUpgradeScreen(ctx, state, t) {
  // The upgrade phase owns the whole screen, so it gets the design's own
  // background rather than a scrim. Cards are translucent by design, and over
  // live arena terrain that reads as smears drifting through them.
  ctx.save();
  const bg = ctx.createLinearGradient(0, 0, 0, ARENA_H);
  bg.addColorStop(0, 'rgba(10,16,48,.97)');
  bg.addColorStop(0.55, 'rgba(16,26,68,.97)');
  bg.addColorStop(1, 'rgba(36,26,69,.97)');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, ARENA_W, ARENA_H);

  const g = ctx.createRadialGradient(ARENA_W / 2, S(270), 0, ARENA_W / 2, S(270), S(900));
  g.addColorStop(0, 'rgba(70,130,230,.16)');
  g.addColorStop(1, 'rgba(70,130,230,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, ARENA_W, ARENA_H);
  ctx.restore();

  const active = state.activePlayer;

  if (state.phase === 'picking') {
    drawHeading(ctx, 'CHOOSE AN UPGRADE', 'PICKS STAY HIDDEN UNTIL BOTH PLAYERS HAVE CHOSEN');
    drawTurnPill(ctx, state, active, S(166));
    drawOfferCards(ctx, state.offers[active], state.cursor, active, t, S(263));
    drawInputLegend(ctx, [['← →', 'Choose'], ['ENTER', 'Confirm']]);
    return;
  }

  drawHeading(ctx, 'UPGRADES REVEALED', 'BOTH PICKS ARE IN');
  for (let i = 0; i < 2; i++) {
    const u = state.chosen[i];
    const x = ARENA_W / 2 + (i === 0 ? -1 : 1) * (CARD_W / 2 + CARD_GAP / 2);
    drawCard(ctx, {
      x: x - CARD_W / 2, y: S(280), u, selected: true, player: i, badge: TEAMS[i].name,
    });
  }
  text(ctx, 'ENTER — begin next round', ARENA_W / 2, ARENA_H - S(96), {
    size: S(20), weight: 800, font: FONT_DISPLAY, color: UI.textPrimary, align: 'center',
    alpha: 0.6 + 0.4 * Math.sin(t * 4),
  });
  drawInputLegend(ctx, [['ENTER', 'Next round']]);
}

/** VOLT · PLAYER 1 · P2 — LOOK AWAY */
function drawTurnPill(ctx, state, active, y) {
  const ui = UI_TEAMS[active];
  const team = TEAMS[active];
  const nameOpts = { size: S(20), weight: 800, font: FONT_DISPLAY, tracking: 0.04 };
  const tagOpts = { size: S(12), weight: 800, tracking: 0.16 };
  const warnOpts = { size: S(12), weight: 800, tracking: 0.1 };

  const warn = state.aiPicking ? 'CPU IS CHOOSING…'
    : state.hideFromOther ? `P${2 - active} — LOOK AWAY` : null;

  const parts = [
    { s: team.name, o: nameOpts, c: ui.bright },
    { s: `PLAYER ${active + 1}`, o: tagOpts, c: UI.textMuted },
  ];
  if (warn) parts.push({ s: warn, o: warnOpts, c: state.aiPicking ? UI.textMuted2 : UI.warning });

  const gap = S(14);
  const dot = S(5);
  let inner = 0;
  parts.forEach((p, i) => {
    inner += measure(ctx, p.s, p.o);
    if (i) inner += gap * 2 + dot;
  });

  const padX = S(20);
  const h = S(38);
  const w = inner + padX * 2;
  const x = ARENA_W / 2 - w / 2;

  roundRect(ctx, x, y, w, h, R.pill);
  ctx.fillStyle = hexA(ui.accent, 0.1);
  ctx.fill();
  roundRect(ctx, x, y, w, h, R.pill);
  ctx.strokeStyle = hexA(ui.accent, 0.35);
  ctx.lineWidth = 1;
  ctx.stroke();

  let cx = x + padX;
  const cy = y + h / 2;
  parts.forEach((p, i) => {
    if (i) {
      ctx.beginPath();
      ctx.arc(cx + gap + dot / 2, cy, dot / 2, 0, TAU);
      ctx.fillStyle = 'rgba(140,180,230,.5)';
      ctx.fill();
      cx += gap * 2 + dot;
    }
    text(ctx, p.s, cx, cy + p.o.size * 0.35, { ...p.o, color: p.c, shadow: false });
    cx += measure(ctx, p.s, p.o);
  });
}

function drawOfferCards(ctx, offers, cursor, player, t, y) {
  const total = offers.length * CARD_W + (offers.length - 1) * CARD_GAP;
  const x0 = (ARENA_W - total) / 2;
  // One height for the row: a one-line blurb next to a two-line one would
  // otherwise make the shorter card look like a different kind of thing.
  const h = Math.max(...offers.map((u) => cardHeight(ctx, u)));
  offers.forEach((u, i) => {
    drawCard(ctx, {
      x: x0 + i * (CARD_W + CARD_GAP), y, h, u, player,
      selected: i === cursor, badge: i === cursor ? 'SELECTED' : null, t,
    });
  });
}

/**
 * One upgrade card. Selection is a full swap of the treatment rather than an
 * added outline, so the chosen card reads at a glance from across a couch.
 */
function drawCard(ctx, o) {
  const { x, y, u, selected, player } = o;
  const ui = UI_TEAMS[player];
  const h = o.h || cardHeight(ctx, u);

  if (selected) {
    withShadow(ctx, SHADOW.cardSelected, () => {
      fillRoundGrad(ctx, x, y, CARD_W, h, R.card, hexA(ui.accent, 0.24), 'rgba(11,32,64,.85)');
    });
    // The `0 0 0 5px accent12%` halo.
    roundRect(ctx, x - S(5), y - S(5), CARD_W + S(10), h + S(10), R.card + S(5));
    ctx.strokeStyle = hexA(ui.accent, 0.12);
    ctx.lineWidth = S(5);
    ctx.stroke();
    roundRect(ctx, x, y, CARD_W, h, R.card);
    ctx.strokeStyle = ui.accent;
    ctx.lineWidth = 2;
    ctx.stroke();
  } else {
    withShadow(ctx, SHADOW.card, () => {
      fillRoundGrad(ctx, x, y, CARD_W, h, R.card, UI.cardTop, UI.cardBottom);
    });
    roundRect(ctx, x, y, CARD_W, h, R.card);
    ctx.strokeStyle = UI.cardBorder;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  const cx = x + CARD_W / 2;
  let cy = y + CARD_TOP;

  // ---- icon tile
  roundRect(ctx, cx - TILE / 2, cy, TILE, TILE, R.cardIcon);
  if (selected) {
    ctx.fillStyle = hexA(ui.accent, 0.16);
    ctx.fill();
    roundRect(ctx, cx - TILE / 2, cy, TILE, TILE, R.cardIcon);
    ctx.strokeStyle = hexA(ui.accent, 0.5);
  } else {
    ctx.fillStyle = UI.cardIconBg;
    ctx.fill();
    roundRect(ctx, cx - TILE / 2, cy, TILE, TILE, R.cardIcon);
    ctx.strokeStyle = UI.cardIconBorder;
  }
  ctx.lineWidth = 1;
  ctx.stroke();

  const glyph = UPGRADE_ICON[u?.icon] || 'shield';
  if (u) {
    drawIcon(ctx, glyph, cx, cy + TILE / 2, CARD_ICON,
      selected ? '#dff3ff' : UI.cardIcon,
      selected ? hexA(ui.accent, 0.6) : null, S(10));
  }
  cy += TILE + CARD_GAP_Y;

  // ---- title
  const titleSize = S(27);
  text(ctx, u ? u.name : '—', cx, cy + titleSize * 0.82, {
    size: titleSize, weight: 800, font: FONT_DISPLAY,
    color: selected ? UI.textPrimary : UI.textCard, align: 'center',
  });
  cy += titleSize * 1.1 + CARD_GAP_Y;

  // ---- divider
  roundRect(ctx, cx - S(22), cy, S(44), 2, 1);
  ctx.fillStyle = selected ? hexA(ui.accent, 0.45) : 'rgba(130,165,220,.28)';
  ctx.fill();
  cy += 2 + CARD_GAP_Y;

  // ---- stat line
  if (u) {
    const statSize = S(17);
    text(ctx, u.desc, cx, cy + statSize * 0.9, {
      size: statSize, weight: 800, color: UI.statPositive, align: 'center',
    });
    cy += statSize * 1.3 + CARD_GAP_Y;

    // ---- blurb
    wrapText(ctx, u.blurb || '', cx, cy + S(13) * 0.9, CARD_W - CARD_PAD_X * 2, S(13) * 1.5, {
      size: S(13), weight: 600, color: selected ? UI.textMuted2 : UI.textMuted3, align: 'center',
    });
  }

  // ---- badge notched over the top edge
  if (o.badge) {
    const bOpts = { size: S(10), weight: 900, tracking: 0.2 };
    const bw = measure(ctx, o.badge, bOpts) + S(28);
    const bh = S(22);
    roundRect(ctx, cx - bw / 2, y - bh / 2, bw, bh, R.pill);
    ctx.fillStyle = ui.accent;
    ctx.fill();
    text(ctx, o.badge, cx, y + S(4), { ...bOpts, color: ui.on, align: 'center', shadow: false });
  }
}

/** Cards in a row must share a height, so it is measured from the tallest blurb. */
function cardHeight(ctx, u) {
  const lines = u?.blurb
    ? wrapLines(ctx, u.blurb, CARD_W - CARD_PAD_X * 2, { size: S(13), weight: 600 }).length
    : 1;
  return CARD_TOP + TILE + CARD_GAP_Y
    + S(27) * 1.1 + CARD_GAP_Y
    + 2 + CARD_GAP_Y
    + S(17) * 1.3 + CARD_GAP_Y
    + Math.max(2, lines) * S(13) * 1.5
    + CARD_BOTTOM;
}

/** Key chip + label pairs, pinned to the bottom of the screen. */
function drawInputLegend(ctx, pairs) {
  const chipOpts = { size: S(12), weight: 900 };
  const labelOpts = { size: S(12), weight: 700, tracking: 0.16 };
  const inner = S(10);
  const gap = S(36);

  const widths = pairs.map(([k, l]) => measure(ctx, k, chipOpts) + S(20) + inner + measure(ctx, l.toUpperCase(), labelOpts));
  const total = widths.reduce((a, b) => a + b, 0) + gap * (pairs.length - 1);
  let x = ARENA_W / 2 - total / 2;
  const y = ARENA_H - S(40) - S(28);

  pairs.forEach(([k, l], i) => {
    const cw = drawChip(ctx, x, y, k);
    text(ctx, l.toUpperCase(), x + cw + inner, y + S(28) / 2 + S(4), {
      ...labelOpts, color: UI.textMuted, align: 'left',
    });
    x += widths[i] + gap;
  });
}

/** Line-break `str` without drawing it. */
export function wrapLines(ctx, str, maxW, opts) {
  const out = [];
  let line = '';
  for (const word of String(str).split(' ')) {
    const test = line ? `${line} ${word}` : word;
    if (measure(ctx, test, opts) > maxW && line) { out.push(line); line = word; } else line = test;
  }
  if (line) out.push(line);
  return out;
}

export function wrapText(ctx, str, x, y, maxW, lineH, opts) {
  const words = str.split(' ');
  let line = '';
  let ly = y;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (measure(ctx, test, opts) > maxW && line) {
      text(ctx, line, x, ly, opts);
      line = word;
      ly += lineH;
    } else {
      line = test;
    }
  }
  if (line) text(ctx, line, x, ly, opts);
  return ly;
}

export function drawPauseOverlay(ctx) {
  drawScrim(ctx, 0.66);
  text(ctx, 'PAUSED', ARENA_W / 2, 150, {
    size: 56, color: '#ffffff', align: 'center', glow: '#4fd8ff', glowBlur: 22, outline: 7,
  });
}
