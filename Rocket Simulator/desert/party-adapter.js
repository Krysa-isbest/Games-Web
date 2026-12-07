// Party adapter for Rocket Simulator. Used by the games hub's party lobby (party.js).
// The game exposes window.RocketSim (end of js/main.js) for this, so nothing here clicks through menus.
// The leader's game hosts its range (the newest save, or a new career); the others join that range.
(window.PartyAdapters = window.PartyAdapters || {}).rocketsim = {
  max: 6,

  H(c) { return c.win.RocketSim; },

  async ready(c) {
    await c.wait(() => this.H(c) && this.H(c).ready(), 90000, 'the game to load');
  },

  async host(c) {
    this.H(c).setName(c.name);
    const code = await this.H(c).hostRoom();
    c.status('Range ' + code + ' is open. Friends land on your range as they join.');
    return code;
  },

  async join(c, code) {
    this.H(c).setName(c.name);
    await this.H(c).joinRoom(code);
    c.status('On the leader\'s range.');
  }
};
