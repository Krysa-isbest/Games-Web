// Online play (PeerJS): one player hosts and runs the whole match; friends join with a 5-letter code.
// Messages are small JSON objects with a type in `t`. Every message stays under MAX_MSG characters:
// PeerJS refuses bigger JSON messages with an error (that error used to kick friends out of the match).
export const net = {
  role: 'off',          // 'off' | 'host' | 'client'
  code: '', slot: 0, name: 'Player', seed: 0,
  players: [],          // [{ slot, name, team, prof, token }] humans in the room
  peers: [],            // host: client connections (each has .slot)
  gone: {},             // host: token -> player who dropped out mid-match (they can come back)
  conn: null, peer: null, started: false,
  mode: 'ffa',          // the host's teams setting, shown to everyone in the lobby
  team: 0,              // the team this player wants in 2 vs 2 (0 blue, 1 red)
  prof: null,           // what others see of you: { lvl, title, hat, perks }
  token: '',            // this browser tab's id, so the host knows you when you reconnect
  onMsg: null,          // client: (msg) => void
  onHostMsg: null,      // host: (slot, msg) => void
  onLobby: null,        // (players) => void
  onStatus: null,       // (text) => void
  onFail: null,         // client: joining didn't work (no room, full, started)
};
export const MAX_MSG = 15000;
const RETRIES = 8;   // tries to get back into a match after the line drops (about 15-60 s)
const PREFIX = 'bombrush-v1-';
const status = t => { if (net.onStatus) net.onStatus(t); };
const lobby = () => { if (net.onLobby) net.onLobby(net.players); };
function code5() { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; let s = ''; for (let i = 0; i < 5; i++) s += A[Math.floor(Math.random() * A.length)]; return s; }
function PeerCls() { return globalThis.Peer || null; }
try { net.token = sessionStorage.getItem('bombrush-token') || ''; } catch (e) { /* storage blocked */ }
if (!net.token) { net.token = Math.random().toString(36).slice(2, 12); try { sessionStorage.setItem('bombrush-token', net.token); } catch (e) { /* storage blocked */ } }
const publicPlayers = () => net.players.map(p => ({ slot: p.slot, name: p.name, team: p.team, prof: p.prof }));

function trySend(conn, m) {
  if (!conn || !conn.open) return false;
  try { conn.send(m); return true; } catch (e) { console.warn('Bomb Rush: could not send', m && m.t, e); return false; }
}
// how much is still waiting to go out on a connection (big = the line is clogged)
const backlog = conn => {
  const dc = conn && (conn.dataChannel || conn._dc);
  return (dc ? dc.bufferedAmount || 0 : 0) + (conn && conn.bufferSize ? conn.bufferSize * 16000 : 0);   // + messages PeerJS is still holding back
};

export function hostRoom(name, seed) {
  const P = PeerCls();
  if (!P) { status('Online play could not load (no internet?).'); return; }
  net.role = 'host'; net.name = name; net.seed = seed; net.slot = 0; net.code = code5();
  net.players = [{ slot: 0, name, team: net.team, prof: net.prof, token: net.token }];
  net.peer = new P(PREFIX + net.code);
  net.peer.on('open', () => { status(`Room ${net.code} is open. Friends join with this code.`); lobby(); });
  net.peer.on('connection', conn => {
    conn.on('data', d => onHostData(conn, d));
    conn.on('close', () => onLeave(conn));
    // an error isn't always the end (a message too big, a hiccup): only a closed line means they left
    conn.on('error', e => { console.warn('Bomb Rush: connection problem', e && (e.type || e.message || e)); setTimeout(() => { if (!conn.open) onLeave(conn); }, 1500); });
  });
  net.peer.on('disconnected', () => { try { net.peer.reconnect(); } catch (e) { /* gone for good */ } });   // lost the matchmaking server: friends already in stay connected
  net.peer.on('error', e => {
    if (e.type === 'unavailable-id') { net.peer.destroy(); hostRoom(name, seed); return; }   // code taken: pick another
    status('Network problem: ' + e.type);
  });
}
function onHostData(conn, d) {
  if (!d || typeof d !== 'object') return;
  if (d.t === 'hello') {
    const token = String(d.token || '').slice(0, 16);
    // back before we even noticed their old line died: swap the old line for the new one
    const still = net.started && token && net.players.find(p => p.slot !== 0 && p.token === token);
    if (still) {
      const old = net.peers.find(c => c.slot === still.slot);
      if (old) { net.peers.splice(net.peers.indexOf(old), 1); try { old.close(); } catch (e) { /* already dead */ } }
      conn.slot = still.slot; net.peers.push(conn);
      trySend(conn, { t: 'welcome', slot: still.slot, seed: net.seed, code: net.code, rejoin: true });
      if (net.onHostMsg) net.onHostMsg(still.slot, { t: 'rejoin' });
      return;
    }
    const back = net.started && token && net.gone[token];
    if (back) {   // dropped out mid-match and came back: same house, same everything
      delete net.gone[token];
      if (net.players.some(p => p.slot === back.slot)) { trySend(conn, { t: 'full', started: true }); return; }
      conn.slot = back.slot; net.peers.push(conn); net.players.push(back);
      trySend(conn, { t: 'welcome', slot: back.slot, seed: net.seed, code: net.code, rejoin: true });
      if (net.onHostMsg) net.onHostMsg(back.slot, { t: 'rejoin' });
      lobby();
      return;
    }
    const free = [1, 2, 3].find(s => !net.players.some(p => p.slot === s));
    if (free === undefined || net.started) { trySend(conn, { t: 'full', started: net.started }); setTimeout(() => conn.close(), 400); return; }
    conn.slot = free; net.peers.push(conn);
    net.players.push({ slot: free, name: String(d.name || 'Player').slice(0, 14), team: d.team === 1 ? 1 : 0, prof: d.prof && typeof d.prof === 'object' ? d.prof : null, token });
    trySend(conn, { t: 'welcome', slot: free, seed: net.seed, code: net.code });
    pushLobby();
    lobby(); status(`${net.players.length} in the room.`);
    return;
  }
  if (d.t === 'team' && conn.slot !== undefined && !net.started) {   // a friend picked blue or red
    const p = net.players.find(q => q.slot === conn.slot);
    if (p) { p.team = d.team === 1 ? 1 : 0; pushLobby(); lobby(); }
    return;
  }
  if (d.t === 'prof' && conn.slot !== undefined && !net.started) {   // a friend changed hat, title or perk
    const p = net.players.find(q => q.slot === conn.slot);
    if (p && d.prof && typeof d.prof === 'object') { p.prof = d.prof; pushLobby(); lobby(); }
    return;
  }
  if (conn.slot !== undefined && net.peers.includes(conn) && net.onHostMsg) net.onHostMsg(conn.slot, d);
}
function onLeave(conn) {
  const i = net.peers.indexOf(conn); if (i < 0) return;
  net.peers.splice(i, 1);
  const p = net.players.find(q => q.slot === conn.slot);
  net.players = net.players.filter(q => q.slot !== conn.slot);
  if (net.started && p && p.token) net.gone[p.token] = p;   // they may come back
  pushLobby();
  lobby();
  if (net.onHostMsg) net.onHostMsg(conn.slot, { t: 'left' });
}
export function joinRoom(code, name) {
  const P = PeerCls();
  if (!P) { status('Online play could not load (no internet?).'); return; }
  net.role = 'client'; net.code = String(code).trim().toUpperCase(); net.name = name;
  net.peer = new P();
  let tries = 0, opened = false, refused = false;
  const gone = () => { if (net.onMsg) net.onMsg({ t: 'hostgone' }); };
  // mid-match the line dropped: try to get back in (same house, the host knows us by our token)
  const retry = () => {
    if (tries >= RETRIES) { gone(); return; }
    tries++;
    if (net.onMsg) net.onMsg({ t: 'lost', n: tries, of: RETRIES });
    setTimeout(() => {
      if (!net.peer || net.peer.destroyed) { gone(); return; }
      if (net.peer.disconnected) { try { net.peer.reconnect(); } catch (e) { /* the next try */ } setTimeout(connect, 1500); }   // back on the matchmaking server first
      else connect();
    }, 1500);
  };
  const connect = () => {
    let c = null;
    try { c = net.peer.connect(PREFIX + net.code, { reliable: true, serialization: 'json' }); } catch (e) { /* offline */ }
    if (!c) { retry(); return; }
    net.conn = c;
    let done = false;
    const fail = () => {
      if (done || c !== net.conn) return;   // already handled, or an old line we replaced
      done = true;
      if (opened && net.started && !refused) retry(); else gone();
    };
    c._fail = fail;
    c.on('open', () => { opened = true; tries = 0; trySend(c, { t: 'hello', name, team: net.team, prof: net.prof, token: net.token }); });
    c.on('data', d => {
      if (d && d.t === 'lobby') { net.players = d.players; net.mode = d.mode || 'ffa'; lobby(); }
      if (d && d.t === 'full') { refused = true; status(d.started ? 'That match has already started.' : 'That room is full.'); if (!net.started && net.onFail) { net.onFail(); return; } }
      if (net.onMsg) net.onMsg(d);
    });
    c.on('error', e => console.warn('Bomb Rush: connection problem', e && (e.type || e.message || e)));
    c.on('close', fail);
    if (opened) setTimeout(() => { if (!c.open && !done) { fail(); try { c.close(); } catch (e) { /* never opened */ } } }, 7000);   // a retry that never got through
  };
  net.peer.on('open', () => { if (!opened) { status(`Joining ${net.code}…`); connect(); } });
  net.peer.on('disconnected', () => { if (net.started) try { net.peer.reconnect(); } catch (e) { /* retry() tries again */ } });
  net.peer.on('error', e => {
    if (opened && net.started) {   // while getting back in: this try failed (the host may be gone)
      if (net.conn && !net.conn.open && net.conn._fail) net.conn._fail();
      return;
    }
    status(e.type === 'peer-unavailable' ? 'No room with that code.' : 'Network problem: ' + e.type);
    if (!opened && net.onFail) net.onFail();   // never got in: free the lobby to try another code
  });
}
// back to no room at all (a failed join, or leaving the lobby)
export function leaveRoom() {
  const p = net.peer;
  Object.assign(net, { role: 'off', code: '', slot: 0, players: [], peers: [], gone: {}, conn: null, peer: null, started: false });
  try { if (p) p.destroy(); } catch (e) { /* already gone */ }
}
// client → host
export function send(m) { trySend(net.conn, m); }
// host → everyone / one player
export function pushLobby() { broadcast({ t: 'lobby', players: publicPlayers(), mode: net.mode }); }
export function broadcast(m) { for (const c of net.peers) trySend(c, m); }
// for updates that a newer one replaces anyway: skipped for anyone whose line is clogged
export function broadcastLossy(m) { for (const c of net.peers) if (backlog(c) < 256 * 1024) trySend(c, m); }
export function sendTo(slot, m) { trySend(net.peers.find(p => p.slot === slot), m); }
export const isHost = () => net.role === 'host';
export const isClient = () => net.role === 'client';
