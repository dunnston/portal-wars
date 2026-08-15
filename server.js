#!/usr/bin/env node
/**
 * Portal Wars server.
 *
 * Serves the game over HTTP *and* relays LAN matches over WebSocket on /net —
 * one process, zero dependencies, so a host just runs `node server.js` and
 * reads out their IP address.
 *
 *   node server.js [port]
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.argv[2] || process.env.PORT || 5273);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
};

// ---------------------------------------------------------------- static
const server = http.createServer((req, res) => {
  let urlPath;
  try {
    urlPath = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch {
    res.writeHead(400).end('Bad request');
    return;
  }
  if (urlPath === '/') urlPath = '/index.html';

  if (urlPath === '/rooms') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ rooms: [...rooms.keys()], players: sockets.size }));
    return;
  }

  const filePath = path.join(ROOT, path.normalize(urlPath).replace(/^(\.\.[/\\])+/, ''));
  if (!filePath.startsWith(ROOT)) {
    res.writeHead(403).end('Forbidden');
    return;
  }

  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain' }).end('404 Not Found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    fs.createReadStream(filePath).pipe(res);
  });
});

// ------------------------------------------------------------- websocket
// A minimal RFC 6455 server: handshake, single-frame text messages, ping/pong
// and close. That is the entire surface the game needs, and it keeps the
// project dependency-free.
const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const OPCODE = { CONT: 0x0, TEXT: 0x1, BINARY: 0x2, CLOSE: 0x8, PING: 0x9, PONG: 0xa };

let nextSocketId = 1;
const sockets = new Map();     // id -> conn
const rooms = new Map();       // code -> { code, seed, peers: [conn, conn] }

server.on('upgrade', (req, socket) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname !== '/net') { socket.destroy(); return; }

  const key = req.headers['sec-websocket-key'];
  if (!key) { socket.destroy(); return; }

  const accept = crypto.createHash('sha1').update(key + GUID).digest('base64');
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n'
    + 'Upgrade: websocket\r\n'
    + 'Connection: Upgrade\r\n'
    + `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
  );
  socket.setNoDelay(true);     // latency matters far more than throughput here

  const conn = {
    id: nextSocketId++,
    socket,
    room: null,
    slot: -1,
    buffer: Buffer.alloc(0),
    alive: true,
  };
  sockets.set(conn.id, conn);

  socket.on('data', (chunk) => {
    conn.buffer = Buffer.concat([conn.buffer, chunk]);
    let frame;
    // A single TCP chunk may hold several frames, or a partial one.
    while ((frame = decodeFrame(conn.buffer))) {
      conn.buffer = conn.buffer.subarray(frame.total);
      handleFrame(conn, frame);
      if (!conn.alive) break;
    }
  });

  socket.on('close', () => dropConnection(conn));
  socket.on('error', () => dropConnection(conn));
});

function handleFrame(conn, frame) {
  if (frame.opcode === OPCODE.CLOSE) { closeConnection(conn); return; }
  if (frame.opcode === OPCODE.PING) { sendRaw(conn, OPCODE.PONG, frame.payload); return; }
  if (frame.opcode === OPCODE.PONG) return;
  if (frame.opcode !== OPCODE.TEXT && frame.opcode !== OPCODE.CONT) return;

  let msg;
  try {
    msg = JSON.parse(frame.payload.toString('utf8'));
  } catch {
    return;
  }
  routeMessage(conn, msg);
}

function routeMessage(conn, msg) {
  if (msg.t === 'hello') {
    if (conn.room) return;
    if (msg.host) {
      const code = makeRoomCode();
      const room = { code, seed: crypto.randomInt(0, 0xffffffff), peers: [conn, null] };
      rooms.set(code, room);
      conn.room = room;
      conn.slot = 0;
      send(conn, { t: 'room', code, slot: 0 });
      log(`room ${code} opened`);
    } else {
      const code = String(msg.code || '').toUpperCase();
      const room = rooms.get(code);
      if (!room) { send(conn, { t: 'err', msg: `No match found with code ${code}` }); return; }
      if (room.peers[1]) { send(conn, { t: 'err', msg: 'That match is already full' }); return; }
      room.peers[1] = conn;
      conn.room = room;
      conn.slot = 1;
      send(conn, { t: 'room', code, slot: 1 });
      // Both present: start them together with a shared seed.
      for (const p of room.peers) {
        if (p) send(p, { t: 'start', code, slot: p.slot, seed: room.seed });
      }
      log(`room ${code} full — match starting`);
    }
    return;
  }

  // Everything else is relayed verbatim to the other peer.
  const room = conn.room;
  if (!room) return;
  const other = room.peers[1 - conn.slot];
  if (other) send(other, msg);
}

function dropConnection(conn) {
  if (!conn.alive) return;
  conn.alive = false;
  sockets.delete(conn.id);
  const room = conn.room;
  if (room) {
    const other = room.peers[1 - conn.slot];
    if (other && other.alive) send(other, { t: 'left' });
    rooms.delete(room.code);
    log(`room ${room.code} closed`);
  }
  try { conn.socket.destroy(); } catch { /* ignore */ }
}

function closeConnection(conn) {
  try { sendRaw(conn, OPCODE.CLOSE, Buffer.alloc(0)); } catch { /* ignore */ }
  dropConnection(conn);
}

function send(conn, obj) {
  if (!conn || !conn.alive) return;
  sendRaw(conn, OPCODE.TEXT, Buffer.from(JSON.stringify(obj), 'utf8'));
}

function sendRaw(conn, opcode, payload) {
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  header[0] = 0x80 | opcode;    // FIN + opcode
  try {
    conn.socket.write(Buffer.concat([header, payload]));
  } catch {
    dropConnection(conn);
  }
}

/** @returns {{opcode:number,payload:Buffer,total:number}|null} null if incomplete. */
function decodeFrame(buf) {
  if (buf.length < 2) return null;
  const opcode = buf[0] & 0x0f;
  const masked = (buf[1] & 0x80) !== 0;
  let len = buf[1] & 0x7f;
  let offset = 2;

  if (len === 126) {
    if (buf.length < offset + 2) return null;
    len = buf.readUInt16BE(offset);
    offset += 2;
  } else if (len === 127) {
    if (buf.length < offset + 8) return null;
    const big = buf.readBigUInt64BE(offset);
    if (big > 0x100000n) return null;      // 1MB cap; nothing legitimate is close
    len = Number(big);
    offset += 8;
  }

  let mask;
  if (masked) {
    if (buf.length < offset + 4) return null;
    mask = buf.subarray(offset, offset + 4);
    offset += 4;
  }

  if (buf.length < offset + len) return null;
  const payload = Buffer.from(buf.subarray(offset, offset + len));
  if (masked) {
    for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];
  }
  return { opcode, payload, total: offset + len };
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // no I/O/0/1 mixups
function makeRoomCode() {
  let code;
  do {
    code = '';
    for (let i = 0; i < 4; i++) code += CODE_ALPHABET[crypto.randomInt(0, CODE_ALPHABET.length)];
  } while (rooms.has(code));
  return code;
}

function log(msg) {
  console.log(`  [net] ${msg}`);
}

function localAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const net of list || []) {
      if (net.family === 'IPv4' && !net.internal) out.push(net.address);
    }
  }
  return out;
}

server.listen(PORT, () => {
  console.log(`\n  Portal Wars — Rift Arena`);
  console.log(`  ------------------------------------------`);
  console.log(`  Local:   http://localhost:${PORT}`);
  for (const ip of localAddresses()) {
    console.log(`  Network: http://${ip}:${PORT}   <- share this for LAN play`);
  }
  console.log(`  ------------------------------------------`);
  console.log(`  LAN relay listening on ws://…:${PORT}/net\n`);
});
