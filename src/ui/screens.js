import { ARENA_W, ARENA_H, BALANCE } from '../config/balance.js';
import { TEAMS, PALETTE } from '../config/theme.js';
import { hexA, roundRect, text, measure, star } from '../engine/draw.js';
import { drawPanel, drawKeyCap } from './uiKit.js';
import { ACTION_LABELS, CONTROL_ORDER, KBM_LABELS, PAD_LABELS, DEVICE } from '../config/controls.js';
import { drawAbilityGlyph } from './abilityBar.js';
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
    size: 52, color: '#ffffff', align: 'center', glow: '#4fd8ff', glowBlur: 22, outline: 7,
  });
  if (sub) text(ctx, sub, ARENA_W / 2, 130, { size: 17, color: 'rgba(190,215,255,0.8)', align: 'center' });
}

export function drawFooterHint(ctx, hint) {
  text(ctx, hint, ARENA_W / 2, ARENA_H - 34, {
    size: 15, color: 'rgba(175,200,240,0.72)', align: 'center',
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
        drawAbilityGlyph(ctx, action === 'melee' ? 'blade' : action, x + 34, ry + 20, 11, hexA(col.color, 0.9));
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
  drawScrim(ctx, 0.7);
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
export function drawUpgradeScreen(ctx, state, t) {
  drawScrim(ctx, 0.78);
  const active = state.activePlayer;
  const team = TEAMS[active];

  if (state.phase === 'picking') {
    drawHeading(ctx, 'CHOOSE AN UPGRADE', 'Picks stay hidden until both players have chosen');
    text(ctx, `${team.name} — PLAYER ${active + 1}`, ARENA_W / 2, 178, {
      size: 30, color: team.primary, align: 'center', glow: hexA(team.primary, 0.6), glowBlur: 16,
    });
    if (state.aiPicking) {
      text(ctx, 'CPU is choosing…', ARENA_W / 2, 212, { size: 17, color: 'rgba(200,220,255,0.7)', align: 'center' });
    } else if (state.hideFromOther) {
      text(ctx, `Player ${2 - active} — look away!`, ARENA_W / 2, 212, {
        size: 17, color: 'rgba(255,200,140,0.85)', align: 'center',
      });
    }
    drawOfferCards(ctx, state.offers[active], state.cursor, team, t, 268);
    drawFooterHint(ctx, '← →  choose      ENTER  confirm');
    return;
  }

  drawHeading(ctx, 'UPGRADES REVEALED', null);
  for (let i = 0; i < 2; i++) {
    const tm = TEAMS[i];
    const u = state.chosen[i];
    const x = ARENA_W / 2 + (i === 0 ? -260 : 260);
    const y = 250;
    const w = 420;
    const h = 210;
    drawPanel(ctx, x - w / 2, y, w, h, { border: hexA(tm.primary, 0.6) });
    text(ctx, tm.name, x, y + 44, { size: 24, color: tm.primary, align: 'center' });
    text(ctx, u ? u.name : '—', x, y + 100, {
      size: 30, color: '#ffffff', align: 'center', glow: hexA(tm.primary, 0.5), glowBlur: 14,
    });
    if (u) wrapText(ctx, u.desc, x, y + 142, w - 60, 26, { size: 17, color: 'rgba(214,232,255,0.9)', align: 'center' });
  }
  text(ctx, 'ENTER — begin next round', ARENA_W / 2, ARENA_H - 120, {
    size: 24, color: '#ffffff', align: 'center', alpha: 0.6 + 0.4 * Math.sin(t * 4),
  });
}

function drawOfferCards(ctx, offers, cursor, team, t, y) {
  const cw = 320;
  const ch = 300;
  const gap = 36;
  const x0 = (ARENA_W - (offers.length * cw + (offers.length - 1) * gap)) / 2;

  offers.forEach((u, i) => {
    const x = x0 + i * (cw + gap);
    const sel = i === cursor;
    const lift = sel ? -12 + Math.sin(t * 4) * 3 : 0;
    drawPanel(ctx, x, y + lift, cw, ch, {
      border: sel ? hexA(team.primary, 0.95) : 'rgba(120,150,210,0.28)',
      borderWidth: sel ? 3 : 2,
      fill: sel ? hexA(team.dark, 0.9) : 'rgba(8,13,32,0.85)',
    });
    if (sel) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createLinearGradient(x, y + lift, x, y + lift + ch);
      g.addColorStop(0, hexA(team.primary, 0.16));
      g.addColorStop(1, hexA(team.primary, 0));
      ctx.fillStyle = g;
      roundRect(ctx, x, y + lift, cw, ch, 18);
      ctx.fill();
      ctx.restore();
    }
    drawUpgradeIcon(ctx, x + cw / 2, y + lift + 92, 40, sel ? team.accent : '#8fa8d0', u.icon);
    text(ctx, u.name, x + cw / 2, y + lift + 176, {
      size: 24, color: sel ? '#ffffff' : 'rgba(216,232,255,0.85)', align: 'center',
    });
    wrapText(ctx, u.desc, x + cw / 2, y + lift + 214, cw - 48, 26, {
      size: 17, color: 'rgba(196,218,252,0.88)', align: 'center',
    });
  });
}

function drawUpgradeIcon(ctx, cx, cy, r, color, kind) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU - Math.PI / 2;
    const px = cx + Math.cos(a) * r;
    const py = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.stroke();
  ctx.globalAlpha = 0.16;
  ctx.fill();
  ctx.globalAlpha = 1;

  const s = r * 0.5;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  switch (kind) {
    case 'clock':
      ctx.arc(cx, cy, s, 0, TAU);
      ctx.moveTo(cx, cy - s * 0.55); ctx.lineTo(cx, cy);
      ctx.lineTo(cx + s * 0.5, cy + s * 0.3);
      break;
    case 'build':
      ctx.moveTo(cx - s, cy + s * 0.5); ctx.lineTo(cx + s, cy + s * 0.5);
      ctx.moveTo(cx, cy - s); ctx.lineTo(cx, cy + s * 0.1);
      ctx.moveTo(cx - s * 0.5, cy - s * 0.45); ctx.lineTo(cx, cy - s);
      ctx.lineTo(cx + s * 0.5, cy - s * 0.45);
      break;
    case 'portal':
      ctx.ellipse(cx, cy, s * 0.68, s, 0, 0, TAU);
      ctx.moveTo(cx + s * 0.3, cy);
      ctx.arc(cx, cy, s * 0.3, 0, TAU);
      break;
    case 'wrench':
      ctx.moveTo(cx - s * 0.75, cy + s * 0.75); ctx.lineTo(cx + s * 0.3, cy - s * 0.3);
      ctx.moveTo(cx + s * 0.85, cy - s * 0.45);
      ctx.arc(cx + s * 0.5, cy - s * 0.5, s * 0.45, 0.5, 5.3);
      break;
    case 'shield':
      ctx.moveTo(cx, cy - s);
      ctx.lineTo(cx + s * 0.85, cy - s * 0.4);
      ctx.lineTo(cx + s * 0.6, cy + s * 0.7);
      ctx.lineTo(cx, cy + s);
      ctx.lineTo(cx - s * 0.6, cy + s * 0.7);
      ctx.lineTo(cx - s * 0.85, cy - s * 0.4);
      ctx.closePath();
      break;
    case 'grapple':
      ctx.moveTo(cx - s * 0.9, cy + s * 0.85); ctx.lineTo(cx + s * 0.1, cy - s * 0.2);
      ctx.moveTo(cx + s * 0.72, cy - s * 0.2);
      ctx.arc(cx + s * 0.3, cy - s * 0.4, s * 0.45, 0.4, 5.2);
      break;
    case 'ammo':
      for (let i = -1; i <= 1; i++) {
        ctx.moveTo(cx + i * s * 0.55, cy + s * 0.8);
        ctx.lineTo(cx + i * s * 0.55, cy - s * 0.8);
      }
      break;
    case 'boot':
      ctx.moveTo(cx - s * 0.6, cy - s * 0.8);
      ctx.lineTo(cx - s * 0.6, cy + s * 0.45);
      ctx.lineTo(cx + s * 0.9, cy + s * 0.45);
      ctx.lineTo(cx + s * 0.5, cy - s * 0.1);
      ctx.lineTo(cx - s * 0.1, cy - s * 0.1);
      break;
    default:
      ctx.moveTo(cx, cy - s); ctx.lineTo(cx, cy + s * 0.9);
      ctx.moveTo(cx - s * 0.6, cy - s * 0.35); ctx.lineTo(cx, cy - s);
      ctx.lineTo(cx + s * 0.6, cy - s * 0.35);
      break;
  }
  ctx.stroke();
  ctx.restore();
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
