'use strict';
/* =====================================================================
   GLOBAL CHAT for Banger Games (bottom-right corner)
   Everyone who has the site open is in the same chat, e.g. to post a
   party code or a link. No account and no database.
   Messages go through free public MQTT brokers over WebSocket (the same
   message is sent to two brokers, so the chat keeps working if one is
   down; duplicates are ignored by id). ntfy.sh was used before, but it
   started refusing messages sent from web pages (403), 2026-12-19.
   History: brokers don't keep old messages, so every sender also saves
   the day's last messages as one "retained" message that new visitors
   get right away. At midnight the chat starts empty again.
   It is public: anyone who finds the page can read and write.
   ===================================================================== */
(() => {
  const ROOT = 'banger-games-hub/q7x3k';
  const T_MSG = ROOT + '/chat', T_HIST = ROOT + '/history';
  const BROKERS = ['wss://broker.hivemq.com:8884/mqtt', 'wss://broker.emqx.io:8084/mqtt'];
  const LIB = 'https://unpkg.com/mqtt@5.10.1/dist/mqtt.min.js';
  const MAX_LEN = 200, COOLDOWN = 4000, KEEP = 150, HIST = 40;
  const NET = window.PartyNet || null;
  const CLIENT = Math.random().toString(36).slice(2, 10); // marks my own messages (this tab)

  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const store = {
    get: (k, d) => { try { return localStorage.getItem(k) ?? d; } catch (e) { return d; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { } }
  };
  const midnight = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const hhmm = t => new Date(t).toTimeString().slice(0, 5);

  const C = { open: store.get('chat_open', '0') === '1', msgs: [], ids: new Set(), unseen: 0, last: 0, clients: [], state: 'connecting', day: midnight(), since: Date.now() - 5000 };

  /* ---------------- Connection ---------------- */
  function loadLib() {
    return new Promise((res, rej) => {
      if (window.mqtt) return res();
      const s = document.createElement('script');
      s.src = LIB; s.async = true;
      s.onload = () => window.mqtt ? res() : rej();
      s.onerror = rej;
      document.head.appendChild(s);
    });
  }
  function refreshState() {
    if (C.clients.some(c => c.connected)) setState('live');
    else setState(C.clients.length ? 'connecting' : 'off');
  }
  async function connect() {
    try { await loadLib(); } catch (e) { setState('off'); setTimeout(connect, 30000); return; }
    BROKERS.forEach(url => {
      let cl;
      try {
        cl = window.mqtt.connect(url, { clientId: 'bgh_' + CLIENT + '_' + Math.random().toString(36).slice(2, 6), clean: true, keepalive: 30, connectTimeout: 10000, reconnectPeriod: 5000 });
      } catch (e) { return; }
      C.clients.push(cl);
      cl.on('connect', () => { cl.subscribe([T_MSG, T_HIST], { qos: 0 }); refreshState(); });
      ['close', 'offline', 'error'].forEach(ev => cl.on(ev, refreshState));
      cl.on('message', (topic, payload) => {
        let d; try { d = JSON.parse(payload.toString()); } catch (e) { return; }
        if (topic === T_MSG) add(d);
        else if (topic === T_HIST && d && d.day === C.day && Array.isArray(d.list)) d.list.forEach(add);
      });
    });
    refreshState();
  }
  function add(d) {
    if (!d || typeof d.id !== 'string' || C.ids.has(d.id)) return; // the same message comes from both brokers
    if (typeof d.m !== 'string' || !d.m.trim()) return;
    const t = +d.t || 0;
    if (t < C.day || t > Date.now() + 10 * 60000) return;  // only today's (and no messages from the future)
    C.ids.add(d.id);
    const msg = { id: d.id, t, n: String(d.n || 'Player').slice(0, 16), m: d.m.slice(0, MAX_LEN), c: String(d.c || ''), me: d.c === CLIENT };
    C.msgs.push(msg);
    C.msgs.sort((a, b) => a.t - b.t);
    if (C.msgs.length > KEEP) C.msgs.splice(0, C.msgs.length - KEEP);
    if (!msg.me && t > C.since && (!C.open || document.hidden)) C.unseen++;
    paint();
  }
  function sendMsg() {
    const inp = $('gc-msg'), text = inp.value.trim().slice(0, MAX_LEN);
    if (!text) return;
    const live = C.clients.filter(c => c.connected);
    if (!live.length) { note('Could not send: no connection. Trying again…'); return; }
    const wait = C.last + COOLDOWN - Date.now();
    if (wait > 0) { note('Wait ' + Math.ceil(wait / 1000) + ' s before the next message.'); return; }
    C.last = Date.now();
    inp.value = '';
    const name = ($('gc-name').value.trim() || 'Player').slice(0, 16);
    const msg = { id: CLIENT + '-' + Date.now().toString(36), t: Date.now(), n: name, m: text, c: CLIENT };
    add(msg); // show it right away
    const hist = JSON.stringify({ day: C.day, list: C.msgs.slice(-HIST).map(({ id, t, n, m, c }) => ({ id, t, n, m, c })) });
    live.forEach(cl => {
      cl.publish(T_MSG, JSON.stringify(msg), { qos: 0 });
      cl.publish(T_HIST, hist, { qos: 0, retain: true }); // so people who open the page later see it too
    });
  }

  /* ---------------- UI ---------------- */
  function build() {
    const el = document.createElement('div');
    el.id = 'gchat';
    el.innerHTML = `<button id="gc-tab" title="Chat with everyone on the site">💬 Chat<b id="gc-n"></b></button>
      <div id="gc-box">
        <div class="gc-head"><b>Everyone</b><i id="gc-st" title=""></i>
          <input id="gc-name" maxlength="16" placeholder="Your name" autocomplete="off" title="Your name (the same as in the party)">
          <button class="pt-x" id="gc-x" title="Hide">×</button></div>
        <p class="gc-note">Public: everyone on the site sees this. It empties every day.</p>
        <div class="gc-list" id="gc-list"></div>
        <p class="gc-warn" id="gc-warn"></p>
        <div class="gc-row"><input id="gc-msg" maxlength="${MAX_LEN}" placeholder="Post a party code or a link…" autocomplete="off"><button class="pt-btn sm" id="gc-send">Send</button></div>
      </div>`;
    document.body.appendChild(el);
    const name = $('gc-name');
    name.value = NET ? NET.name() : store.get('party_name', '');
    name.oninput = () => NET ? NET.setName(name.value) : store.set('party_name', name.value);
    $('gc-tab').onclick = () => setOpen(true);
    $('gc-x').onclick = () => setOpen(false);
    $('gc-send').onclick = sendMsg;
    $('gc-msg').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); sendMsg(); } };
    $('gc-list').onclick = e => {
      const b = e.target.closest('.gc-code');
      if (!b) return;
      if (!NET || !NET.join(b.dataset.code)) note('Leave your party first, then click the code again.');
    };
    document.addEventListener('visibilitychange', () => { if (!document.hidden && C.open) { C.unseen = 0; paint(); } });
    setOpen(C.open);
  }
  function setOpen(on) {
    C.open = on;
    store.set('chat_open', on ? '1' : '0');
    document.body.classList.toggle('gc-open', on);
    if (on) { C.unseen = 0; if (NET) $('gc-name').value = NET.name(); }
    paint(true);
    if (on) setTimeout(() => $('gc-msg').focus(), 50);
  }
  function setState(s) {
    C.state = s;
    const st = $('gc-st');
    if (st) { st.className = s; st.title = { live: 'Connected', connecting: 'Connecting…', off: 'Offline: trying again soon' }[s]; }
  }
  let noteTimer = 0;
  function note(text) {
    const w = $('gc-warn');
    w.textContent = text; w.style.display = 'block';
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => w.style.display = 'none', 4000);
  }
  // links open in a new tab; party codes get a Join button. So that a shouted word ("GREAT") isn't one,
  // a code needs a digit, or the message says code / party / join, or is nothing but the code.
  function fmt(text) {
    const hint = /\b(code|party|join)\b/i.test(text) || /^\s*\S{5}\s*$/.test(text);
    return text.split(/(\s+)/).map(w => {
      if (/^https?:\/\/\S+$/i.test(w)) return `<a href="${esc(w)}" target="_blank" rel="noopener noreferrer">${esc(w)}</a>`;
      const code = w.replace(/[.,!?:;)]+$/, '');
      if (NET && /^[A-HJ-NP-Z2-9]{5}$/.test(code) && (hint || /\d/.test(code))) return `<button class="gc-code" data-code="${code}" title="Join this party">${code} ▸ Join</button>` + esc(w.slice(code.length));
      return esc(w);
    }).join('');
  }
  function paint(jump) {
    const list = $('gc-list');
    if (!list) return;
    const atEnd = list.scrollHeight - list.scrollTop - list.clientHeight < 40;
    list.innerHTML = C.msgs.length
      ? C.msgs.map(c => `<p${c.me ? ' class="me"' : ''}><small>${hhmm(c.t)}</small> <b>${esc(c.n)}</b> ${fmt(c.m)}</p>`).join('')
      : '<p class="gc-empty">No messages today yet.</p>';
    if (jump || atEnd) list.scrollTop = list.scrollHeight;
    const n = $('gc-n');
    n.textContent = C.unseen > 9 ? '9+' : C.unseen || '';
    n.style.display = C.unseen ? '' : 'none';
  }

  // a new day: empty the chat
  setInterval(() => {
    if (midnight() === C.day) return;
    C.day = midnight(); C.msgs = []; C.ids.clear(); C.unseen = 0;
    paint();
  }, 60000);

  build();
  setState('connecting');
  connect();
})();
