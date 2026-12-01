// Party adapter for Rat Simulator. Used by the hub's party lobby (party.js) to work the game's own
// Host co-op / Join co-op menus: it never changes the game. If the game's menu changes, update the ids here.
// The game connects with a PeerJS room code only (no Tailscale code swap).
(window.PartyAdapters = window.PartyAdapters || {}).rats = {
  max: 4,

  async ready(c) {
    await c.wait(() => c.$('#btn-host') && c.get('!!(window.RS && RS.G && RS.UI && RS.G.scene === "menu")'), 90000, 'the game to load');
    await c.sleep(300);
  },

  name(c) { c.type('#player-name', c.name); },

  // The leader hosts and lands on the map choice. Friends wait there until the leader picks a map.
  async host(c) {
    this.name(c);
    c.click('#btn-host');
    // c.wait swallows errors thrown inside the check, so an error comes back as { err }
    const r = await c.wait(() => {
      const err = c.get('RS.G.lastError');
      if (err) return { err };
      const code = c.get('RS.Sync.mode === "host" && RS.Sync.code');
      return code ? { code } : null;
    }, 40000, 'a room code');
    if (r.err) throw new Error(r.err);
    c.status('Room ' + r.code + ' is open. Pick a map when everyone is in.');
    return r.code;
  },

  async join(c, code) {
    this.name(c);
    c.click('#btn-join');
    await c.wait(() => c.visible('#join-code'), 10000, 'the Join window');
    c.type('#join-code', code);
    c.click('#btn-join-go');
    // in = the host welcomed us (waiting room or the running map); otherwise the game says what went wrong
    const r = await c.wait(() => {
      const err = c.get('RS.G.lastError');
      if (err) return { err };
      return c.get('RS.Sync.mode === "client" && RS.Sync.myPid >= 0') ? { ok: true } : null;
    }, 45000, 'the host\'s game');
    if (r.err) throw new Error(r.err);
  }
};
