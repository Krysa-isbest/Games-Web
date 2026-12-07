// Online co-op (PeerJS, star): one player hosts the range and owns everything that matters (devices,
// chains, firing, the bank, the save); up to 5 friends join with a 5-letter code and send requests.
// Messages are JSON objects with a type in `t`. Anything longer than MAX_MSG characters is cut into
// parts and put back together on the other side (PeerJS refuses big JSON messages).
// A connection 'error' is not a leave: only a closed line is.
export const MAX_PLAYERS = 6;
export const MAX_MSG = 14000;
const PART = 12000;
let PREFIX = 'rocketsim-v1-';
// another map can use its own rooms (and a smaller crew)
export function setRoom(prefix, max) { PREFIX = prefix; net.max = max; }
const RETRIES = 5;

export const net = {
  role: 'off',          // 'off' | 'host' | 'client'
  max: MAX_PLAYERS,
  code: '', slot: 0, name: 'Operator',
  players: [],          // [{ slot, name }]
  peers: [],            // host: client connections (each has .slot)
  conn: null, peer: null,
  onMsg: null,          // client: (msg) => void
  onHostMsg: null,      // host: (slot, msg) => void   (also { t: 'joined' } and { t: 'left' })
  onPlayers: null,      // (players) => void
  onStatus: null,       // (text) => void
  onGone: null,         // client: the host is gone for good
};
export const isHost = () => net.role === 'host';
export const isClient = () => net.role === 'client';
export const online = () => net.role !== 'off';

const status = (t) => net.onStatus && net.onStatus(t);
const players = () => net.onPlayers && net.onPlayers(net.players);
function code5() { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; let s = ''; for (let i = 0; i < 5; i++) s += A[Math.floor(Math.random() * A.length)]; return s; }
const PeerCls = () => globalThis.Peer || null;

// ---------- sending, with big messages cut into parts ----------
let partId = 0;
export function encode(m) {
  const s = JSON.stringify(m);
  if (s.length <= MAX_MSG) return [m];
  const k = (++partId).toString(36), n = Math.ceil(s.length / PART), out = [];
  for (let i = 0; i < n; i++) out.push({ t: 'part', k, i, n, s: s.slice(i * PART, (i + 1) * PART) });
  return out;
}
// one assembler per connection: returns the whole message once every part is in, else null
export function assembler() {
  const open = new Map();
  return (d) => {
    if (!d || typeof d !== 'object') return null;
    if (d.t !== 'part') return d;
    let a = open.get(d.k);
    if (!a) { a = { got: 0, parts: new Array(d.n) }; open.set(d.k, a); }
    if (a.parts[d.i] == null) { a.parts[d.i] = d.s; a.got++; }
    if (a.got < d.n) return null;
    open.delete(d.k);
    try { return JSON.parse(a.parts.join('')); } catch { return null; }
  };
}
function trySend(conn, m) {
  if (!conn || !conn.open) return false;
  try { for (const p of encode(m)) conn.send(p); return true; } catch (e) { console.warn('Rocket Simulator: could not send', m && m.t, e); return false; }
}
const backlog = (conn) => { const dc = conn && (conn.dataChannel || conn._dc); return dc ? dc.bufferedAmount || 0 : 0; };

// ---------- host ----------
export function hostRoom(name) {
  return new Promise((resolve, reject) => {
    const P = PeerCls();
    if (!P) { reject(new Error('Online play could not load (no internet?)')); return; }
    net.role = 'host'; net.name = name; net.slot = 0; net.code = code5();
    net.players = [{ slot: 0, name }];
    net.peers = [];
    const peer = net.peer = new P(PREFIX + net.code);
    peer.on('open', () => { status(`Room ${net.code} is open.`); players(); resolve(net.code); });
    peer.on('connection', (conn) => {
      const asm = assembler();
      conn.on('data', (raw) => { const d = asm(raw); if (d) onHostData(conn, d); });
      conn.on('close', () => onLeave(conn));
      conn.on('error', (e) => { console.warn('Rocket Simulator: connection problem', e && (e.type || e.message || e)); setTimeout(() => { if (!conn.open) onLeave(conn); }, 1500); });
    });
    // lost the matchmaking server: friends already in stay connected
    peer.on('disconnected', () => { try { peer.reconnect(); } catch { /* gone for good */ } });
    peer.on('error', (e) => {
      if (e.type === 'unavailable-id' && peer === net.peer) { peer.destroy(); hostRoom(name).then(resolve, reject); return; } // code taken
      status('Network problem: ' + e.type);
      if (!peer.open) reject(new Error('Network problem: ' + e.type));
    });
  });
}
function onHostData(conn, d) {
  if (d.t === 'hello') {
    if (conn.slot !== undefined) return;
    const free = [1, 2, 3, 4, 5].find(s => s < net.max && !net.players.some(p => p.slot === s));
    if (free === undefined) { trySend(conn, { t: 'full' }); setTimeout(() => conn.close(), 400); return; }
    conn.slot = free;
    net.peers.push(conn);
    net.players.push({ slot: free, name: String(d.name || 'Operator').slice(0, 16) });
    trySend(conn, { t: 'welcome', slot: free, code: net.code });
    pushPlayers();
    status(`${net.players.length} on the range.`);
    if (net.onHostMsg) net.onHostMsg(free, { t: 'joined' });
    return;
  }
  if (conn.slot !== undefined && net.peers.includes(conn) && net.onHostMsg) net.onHostMsg(conn.slot, d);
}
function onLeave(conn) {
  const i = net.peers.indexOf(conn);
  if (i < 0) return;
  net.peers.splice(i, 1);
  net.players = net.players.filter(p => p.slot !== conn.slot);
  pushPlayers();
  if (net.onHostMsg) net.onHostMsg(conn.slot, { t: 'left' });
}
export function pushPlayers() { broadcast({ t: 'players', players: net.players }); players(); }
export function broadcast(m) { for (const c of net.peers) trySend(c, m); }
// for updates a newer one replaces anyway (positions): skipped for a clogged line
export function broadcastLossy(m) { for (const c of net.peers) if (backlog(c) < 256 * 1024) trySend(c, m); }
export function sendTo(slot, m) { trySend(net.peers.find(c => c.slot === slot), m); }

// ---------- client ----------
// Resolves with the slot once the host says welcome. A line that drops later is retried a few times
// (the host sends the whole range again); after that onGone fires.
export function joinRoom(code, name) {
  return new Promise((resolve, reject) => {
    const P = PeerCls();
    if (!P) { reject(new Error('Online play could not load (no internet?)')); return; }
    net.role = 'client'; net.code = String(code).trim().toUpperCase(); net.name = name;
    const peer = net.peer = new P();
    let welcomed = false, tries = 0, settled = false;
    const fail = (msg) => { if (!settled) { settled = true; reject(new Error(msg)); } };
    const gone = () => { if (net.peer === peer && net.onGone) net.onGone(); };
    const retry = () => {
      if (net.peer !== peer) return;
      if (++tries > RETRIES) { gone(); return; }
      status(`Line to the host lost · trying again (${tries}/${RETRIES})…`);
      setTimeout(() => {
        if (net.peer !== peer || peer.destroyed) return;
        if (peer.disconnected) { try { peer.reconnect(); } catch { /* next try */ } setTimeout(connect, 1500); } else connect();
      }, 2000);
    };
    const connect = () => {
      let c = null;
      try { c = peer.connect(PREFIX + net.code, { reliable: true, serialization: 'json' }); } catch { /* offline */ }
      if (!c) { if (welcomed) retry(); else fail('Could not reach the room.'); return; }
      net.conn = c;
      const asm = assembler();
      let closed = false;
      const onClose = () => {
        if (closed || c !== net.conn) return;
        closed = true;
        if (welcomed) retry(); else fail('The room closed the line.');
      };
      c.on('open', () => trySend(c, { t: 'hello', name }));
      c.on('data', (raw) => {
        const d = asm(raw);
        if (!d) return;
        if (d.t === 'full') { fail(`That room is full (${net.max} players).`); return; }
        if (d.t === 'welcome') {
          net.slot = d.slot; tries = 0;
          if (!welcomed) { welcomed = true; settled = true; resolve(d.slot); }
          status('On the range.');
        }
        if (d.t === 'players') { net.players = d.players; players(); }
        if (net.onMsg) net.onMsg(d);
      });
      c.on('error', (e) => console.warn('Rocket Simulator: connection problem', e && (e.type || e.message || e)));
      c.on('close', onClose);
      // a retry that never got through
      setTimeout(() => { if (!c.open && !closed && c === net.conn) { onClose(); try { c.close(); } catch { /* never opened */ } } }, 8000);
    };
    peer.on('open', () => { if (!welcomed && !net.conn) { status(`Joining ${net.code}…`); connect(); } });
    peer.on('disconnected', () => { if (welcomed) try { peer.reconnect(); } catch { /* retry() handles it */ } });
    peer.on('error', (e) => {
      if (welcomed) { if (net.conn && !net.conn.open) retry(); return; }
      fail(e.type === 'peer-unavailable' ? 'No room with that code.' : 'Network problem: ' + e.type);
    });
  });
}
export function send(m) { return trySend(net.conn, m); }

// back to playing alone
export function leaveRoom() {
  const p = net.peer;
  Object.assign(net, { role: 'off', code: '', slot: 0, players: [], peers: [], conn: null, peer: null });
  try { if (p) p.destroy(); } catch { /* already gone */ }
  players();
}
