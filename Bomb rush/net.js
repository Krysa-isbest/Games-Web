// Online play (PeerJS): one player hosts and runs the whole match; friends join with a 5-letter code.
// Messages are small JSON objects with a type in `t`.
export const net = {
  role: 'off',          // 'off' | 'host' | 'client'
  code: '', slot: 0, name: 'Player', seed: 0,
  players: [],          // [{ slot, name }] humans in the room
  peers: [],            // host: client connections (each has .slot)
  conn: null, peer: null, started: false,
  onMsg: null,          // client: (msg) => void
  onHostMsg: null,      // host: (slot, msg) => void
  onLobby: null,        // (players) => void
  onStatus: null,       // (text) => void
};
const PREFIX = 'bombrush-v1-';
const status = t => { if (net.onStatus) net.onStatus(t); };
const lobby = () => { if (net.onLobby) net.onLobby(net.players); };
function code5() { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; let s = ''; for (let i = 0; i < 5; i++) s += A[Math.floor(Math.random() * A.length)]; return s; }
function PeerCls() { return globalThis.Peer || null; }

export function hostRoom(name, seed) {
  const P = PeerCls();
  if (!P) { status('Online play could not load (no internet?).'); return; }
  net.role = 'host'; net.name = name; net.seed = seed; net.slot = 0; net.code = code5();
  net.players = [{ slot: 0, name }];
  net.peer = new P(PREFIX + net.code);
  net.peer.on('open', () => { status(`Room ${net.code} is open. Friends join with this code.`); lobby(); });
  net.peer.on('connection', conn => {
    conn.on('data', d => onHostData(conn, d));
    conn.on('close', () => onLeave(conn));
    conn.on('error', () => onLeave(conn));
  });
  net.peer.on('error', e => {
    if (e.type === 'unavailable-id') { net.peer.destroy(); hostRoom(name, seed); return; }   // code taken: pick another
    status('Network problem: ' + e.type);
  });
}
function onHostData(conn, d) {
  if (!d || typeof d !== 'object') return;
  if (d.t === 'hello') {
    const free = [1, 2, 3].find(s => !net.players.some(p => p.slot === s));
    if (free === undefined || net.started) { conn.send({ t: 'full', started: net.started }); setTimeout(() => conn.close(), 400); return; }
    conn.slot = free; net.peers.push(conn);
    net.players.push({ slot: free, name: String(d.name || 'Player').slice(0, 14) });
    conn.send({ t: 'welcome', slot: free, seed: net.seed, code: net.code });
    broadcast({ t: 'lobby', players: net.players });
    lobby(); status(`${net.players.length} in the room.`);
    return;
  }
  if (conn.slot !== undefined && net.onHostMsg) net.onHostMsg(conn.slot, d);
}
function onLeave(conn) {
  const i = net.peers.indexOf(conn); if (i < 0) return;
  net.peers.splice(i, 1);
  net.players = net.players.filter(p => p.slot !== conn.slot);
  broadcast({ t: 'lobby', players: net.players });
  lobby();
  if (net.onHostMsg) net.onHostMsg(conn.slot, { t: 'left' });
}
export function joinRoom(code, name) {
  const P = PeerCls();
  if (!P) { status('Online play could not load (no internet?).'); return; }
  net.role = 'client'; net.code = String(code).trim().toUpperCase(); net.name = name;
  net.peer = new P();
  net.peer.on('open', () => {
    status(`Joining ${net.code}…`);
    const c = net.peer.connect(PREFIX + net.code, { reliable: true, serialization: 'json' });
    net.conn = c;
    c.on('open', () => c.send({ t: 'hello', name }));
    c.on('data', d => {
      if (d && d.t === 'lobby') { net.players = d.players; lobby(); }
      if (d && d.t === 'full') status(d.started ? 'That match has already started.' : 'That room is full.');
      if (net.onMsg) net.onMsg(d);
    });
    c.on('close', () => { if (net.onMsg) net.onMsg({ t: 'hostgone' }); });
  });
  net.peer.on('error', e => status(e.type === 'peer-unavailable' ? 'No room with that code.' : 'Network problem: ' + e.type));
}
// client → host
export function send(m) { if (net.conn && net.conn.open) net.conn.send(m); }
// host → everyone / one player
export function broadcast(m) { for (const c of net.peers) if (c.open) c.send(m); }
export function sendTo(slot, m) { const c = net.peers.find(p => p.slot === slot); if (c && c.open) c.send(m); }
export const isHost = () => net.role === 'host';
export const isClient = () => net.role === 'client';
