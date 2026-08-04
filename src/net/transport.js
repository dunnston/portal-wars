import { MSG, PROTOCOL_VERSION } from './protocol.js';

/**
 * transport.js — the only place that knows about WebSockets.
 *
 * `LockstepSession` talks to this interface (`send`, `onMessage`, `onClose`),
 * so swapping in WebRTC data channels for internet play later means writing one
 * more class here and nothing else changes.
 */
export class WebSocketTransport {
  constructor(url) {
    this.url = url;
    this.ws = null;
    this._msgHandlers = [];
    this._closeHandlers = [];
    this._openHandlers = [];
    this.queue = [];
    this.open = false;
  }

  connect() {
    return new Promise((resolve, reject) => {
      let settled = false;
      try {
        this.ws = new WebSocket(this.url);
      } catch (e) {
        reject(e);
        return;
      }

      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          try { this.ws.close(); } catch { /* ignore */ }
          reject(new Error('Connection timed out'));
        }
      }, 8000);

      this.ws.onopen = () => {
        clearTimeout(timer);
        this.open = true;
        for (const m of this.queue) this.ws.send(m);
        this.queue.length = 0;
        for (const h of this._openHandlers) h();
        if (!settled) { settled = true; resolve(this); }
      };

      this.ws.onmessage = (ev) => {
        let msg;
        try {
          msg = JSON.parse(ev.data);
        } catch {
          return;               // ignore anything we can't parse
        }
        for (const h of this._msgHandlers) h(msg);
      };

      this.ws.onclose = () => {
        this.open = false;
        for (const h of this._closeHandlers) h();
      };

      this.ws.onerror = () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(new Error('Could not reach the server'));
        }
      };
    });
  }

  send(obj) {
    const data = JSON.stringify(obj);
    if (this.open && this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.send(data);
    else this.queue.push(data);
  }

  onMessage(fn) { this._msgHandlers.push(fn); }
  onClose(fn) { this._closeHandlers.push(fn); }
  onOpen(fn) { this._openHandlers.push(fn); }

  close() {
    try { this.ws?.close(); } catch { /* ignore */ }
    this.open = false;
  }
}

/** Default relay URL: the same host that served the page. */
export function defaultServerUrl() {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${location.host}/net`;
}

/**
 * Creates or joins a room, resolving once both peers are present.
 * @returns {Promise<{transport, code, slot, seed}>}
 */
export function connectRoom({ url, code, host, onRoom }) {
  const transport = new WebSocketTransport(url || defaultServerUrl());

  return new Promise((resolve, reject) => {
    let done = false;
    const fail = (msg) => {
      if (done) return;
      done = true;
      transport.close();
      reject(new Error(msg));
    };

    transport.onMessage((msg) => {
      if (msg.t === MSG.ERROR) { fail(msg.msg || 'Server refused the connection'); return; }
      if (msg.t === MSG.ROOM) {
        // We're in; surface the code immediately so a host can read it out,
        // then keep waiting for the peer before resolving.
        transport.roomCode = msg.code;
        transport.slot = msg.slot;
        onRoom?.(msg.code, msg.slot);
      }
      if (msg.t === MSG.START && !done) {
        done = true;
        resolve({ transport, code: msg.code, slot: msg.slot, seed: msg.seed >>> 0 });
      }
    });

    transport.onClose(() => fail('Disconnected before the match started'));

    transport.connect()
      .then(() => {
        transport.send({
          t: MSG.HELLO,
          v: PROTOCOL_VERSION,
          host: !!host,
          code: host ? null : String(code || '').toUpperCase().trim(),
        });
      })
      .catch((e) => fail(e.message));
  });
}
