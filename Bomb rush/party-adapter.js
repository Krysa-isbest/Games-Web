// Party adapter for Bomb Rush. Used by the hub's party lobby (party.js).
// The game exposes window.BombRush (end of game.js) for this, so nothing here clicks through menus.
// The leader's game hosts a room, the others join it, and everyone waits in the game's lobby:
// the leader starts the match with BLOW IT UP (it never starts by itself).
(window.PartyAdapters = window.PartyAdapters || {}).bombrush = {
  max: 4,

  H(c) { return c.win.BombRush; },

  async ready(c) {
    await c.wait(() => this.H(c) && this.H(c).ready(), 90000, 'the game to load');
  },

  async host(c) {
    this.H(c).setName(c.name);
    const code = await this.H(c).hostRoom();
    c.status('Room ' + code + ' is open. Press BLOW IT UP in the game when everyone is in the lobby.');
    return code;
  },

  async join(c, code) {
    this.H(c).setName(c.name);
    await this.H(c).joinRoom(code);
    c.status('In the lobby. Waiting for the leader to light the fuse…');
  }
};
