// Transport (design 16). Star: clients talk to the host (p0), the host relays. PeerJS room codes ZS-XXXXX.
// Ported from Prism Plunderers' net.js (room codes only). Messages are JSON; big ones go in pieces (a data
// channel only promises about 16 KB). Everything is sent reliable (design 16.1 fallback).
export const MAX = 4;
export const NET = { role: 'solo', id: 'p0', code: '', conns: new Map(), handlers: {}, peer: null, why: '',
  onConn: _pid => {}, onDrop: _pid => {} };
export const on = (t, fn) => { NET.handlers[t] = fn; };
export const online = () => NET.role !== 'solo';
export const isHost = () => NET.role !== 'guest';

const BIG = 12000, parts = new Map();
const BEAT = 2000, SILENT = 15000, heard = new Map();        // ms between two signs of life; a link that is silent this long is gone | pid -> last heard
let beatAt = 0, beating = false;
let partN = 0;
function raw(conn, msg) {
  try {
    const s = typeof msg === 'string' ? msg : JSON.stringify(msg);
    if (s.length <= BIG) { conn.send(s); return; }
    const id = ++partN, n = Math.ceil(s.length / BIG);
    for (let i = 0; i < n; i++) conn.send(JSON.stringify({ t: '_part', id, i, n, d: s.slice(i * BIG, (i + 1) * BIG) }));
  } catch (e) { console.warn('[net] send failed', e); }
}
// to = a player id, or '*' for everyone (a client's '*' goes through the host to the others)
export function send(to, msg) {
  if (NET.role === 'solo') return;
  msg.from ??= NET.id;
  if (NET.role === 'guest') { msg.to = to; const h = NET.conns.get('p0'); if (h) raw(h, msg); return; }
  if (to === '*') { const s = JSON.stringify(msg); for (const c of NET.conns.values()) raw(c, s); return; }
  const c = NET.conns.get(to);
  if (c) raw(c, msg);
}
export const broadcast = msg => send('*', msg);

function receive(fromConn, data) {
  let msg;
  try { msg = JSON.parse(data); } catch { return; }
  heard.set(fromConn, performance.now());
  if (msg.t === '_beat') return;
  if (msg.t === '_part') {
    const key = fromConn + ':' + msg.id, got = parts.get(key) || { n: 0, d: [] };
    if (got.d[msg.i] == null) { got.d[msg.i] = msg.d; got.n++; }
    parts.set(key, got);
    if (got.n < msg.n) return;
    parts.delete(key);
    receive(fromConn, got.d.join(''));
    return;
  }
  if (NET.role === 'host') {
    msg.from = fromConn;                                   // a client cannot pretend to be someone else
    if (msg.to && msg.to !== 'p0') {
      if (msg.to === '*') { const s = JSON.stringify(msg); for (const [pid, c] of NET.conns) if (pid !== fromConn) raw(c, s); }
      else { const c = NET.conns.get(msg.to); if (c) raw(c, msg); return; }
    }
  }
  const h = NET.handlers[msg.t];
  if (!h) { console.warn('[net] unknown message', msg.t); return; }          // design 16.3: ignored and logged
  try { h(msg, msg.from); } catch (e) { console.error('[net] handler', msg.t, e); }
}
function addConn(pid, conn) { heard.set(pid, performance.now()); NET.conns.set(pid, conn); NET.onConn(pid); }
// a closed tab or a lost connection: PeerJS alone notices it only after half a minute or later, and until then everybody would
// wait for a player who is not there any more. So a tab says goodbye, and both sides send a sign of life all the time
function startBeat() {
  if (beating) return;
  beating = true;
  window.addEventListener('pagehide', e => { if (!e.persisted) leaveNet(); });
  setInterval(() => {
    const t = performance.now(), late = t - beatAt > BEAT * 3;                // this computer itself stood still: nobody else is to blame
    beatAt = t;
    for (const [pid, c] of [...NET.conns]) {
      if (late) heard.set(pid, t);
      else if (t - (heard.get(pid) ?? t) > SILENT) { console.info('[net] silent, dropped', pid); try { c.close(); } catch { /* gone */ } dropConn(pid); continue; }
      raw(c, '{"t":"_beat"}');
    }
  }, BEAT);
}
function dropConn(pid) {
  if (!NET.conns.has(pid)) return;
  NET.conns.delete(pid); heard.delete(pid);
  for (const k of [...parts.keys()]) if (k.startsWith(pid + ':')) parts.delete(k);
  NET.onDrop(pid);
}
const freePid = () => ['p1', 'p2', 'p3'].find(p => !NET.conns.has(p));

// ---------- fake links for the offline checks ----------
export function fakeHost() { Object.assign(NET, { role: 'host', id: 'p0', code: 'ZS-TEST1' }); }
export function fakeLink(pid, conn) { addConn(pid, conn); return { receive: d => receive(pid, d), drop: () => dropConn(pid) }; }
export function fakeGuest(conn) { Object.assign(NET, { role: 'guest', id: 'p?' }); return fakeLink('p0', conn); }

// ---------- PeerJS room codes ----------
async function loadPeerJS() {
  if (window.Peer) return;
  await new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js';
    s.onload = res; s.onerror = () => rej(new Error('net.noPeer'));
    document.head.append(s);
  });
}
const PREFIX = 'zombie-store-';
const STUN = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:global.stun.twilio.com:3478' }];
const peerOpts = () => ({ config: { iceServers: STUN } });
// error keys are translated by the UI (lang files, net.*)
const errKey = e => {
  const t = e?.type || '';
  if (t === 'peer-unavailable') return 'net.noRoom';
  if (t === 'network' || t === 'server-error' || t === 'socket-error') return 'net.noServer';
  if (t === 'unavailable-id') return 'net.codeTaken';
  return e?.message?.startsWith('net.') ? e.message : 'net.failed';
};
const timeout = (ms, key) => new Promise((_, rej) => setTimeout(() => rej(new Error(key)), ms));
export const normCode = c => { const s = String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); return s.startsWith('ZS') ? s.slice(2) : s; };

export async function hostRoom() {
  await loadPeerJS();
  const code = Array.from({ length: 5 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.random() * 32 | 0]).join('');
  const peer = new window.Peer(PREFIX + code.toLowerCase(), peerOpts());
  await Promise.race([new Promise((res, rej) => { peer.on('open', res); peer.on('error', e => rej(new Error(errKey(e)))); }), timeout(15000, 'net.noServer')]);
  Object.assign(NET, { peer, code: 'ZS-' + code, role: 'host', id: 'p0' });
  startBeat();
  peer.on('disconnected', () => { try { peer.reconnect(); } catch { /* gone */ } });
  peer.on('connection', dc => {
    dc.on('open', () => {
      const pid = freePid();
      if (!pid) { dc.send(JSON.stringify({ t: 'FULL' })); setTimeout(() => dc.close(), 300); return; }
      dc.on('data', d => receive(pid, d));
      dc.on('close', () => dropConn(pid));
      dc.on('error', e => console.warn('[net] link error', pid, e));
      addConn(pid, { send: s => dc.send(s), close: () => dc.close() });
    });
  });
  return NET.code;
}
export async function joinRoom(code) {
  await loadPeerJS();
  const c = normCode(code);
  if (c.length !== 5) throw new Error('net.badCode');
  const peer = new window.Peer(peerOpts());
  try {
    await Promise.race([new Promise((res, rej) => { peer.on('open', res); peer.on('error', e => rej(new Error(errKey(e)))); }), timeout(15000, 'net.noServer')]);
    const dc = peer.connect(PREFIX + c.toLowerCase(), { reliable: true });
    await Promise.race([new Promise((res, rej) => { dc.on('open', res); peer.on('error', e => rej(new Error(errKey(e)))); }), timeout(15000, 'net.timeout')]);
    Object.assign(NET, { peer, code: 'ZS-' + c, role: 'guest', why: '' });
    startBeat();
    peer.on('disconnected', () => { try { peer.reconnect(); } catch { /* gone */ } });
    dc.on('data', d => receive('p0', d));
    dc.on('close', () => dropConn('p0'));
    addConn('p0', { send: s => dc.send(s), close: () => dc.close() });
  } catch (e) { try { peer.destroy(); } catch { /* gone */ } throw e; }
}

export function leaveNet() {
  for (const c of NET.conns.values()) try { c.close(); } catch { /* closed */ }
  NET.conns.clear();
  try { NET.peer?.destroy?.(); } catch { /* gone */ }
  Object.assign(NET, { role: 'solo', id: 'p0', peer: null, code: '', why: '' });
}
