'use strict';
// All the game's tables: rats, mutations, prices, shop, skills, vehicles, quests, story, bestiary.
// Both the host and the friends load this, so anything here may be a function (it never goes over the network).
window.RS = window.RS || {};
RS.VERSION = '0.1';

RS.D = (() => {
    const D = {};

    // ---------- rats ----------
    D.TYPES = {
        runner:  { name: 'Runner',  base: 12, flee: 5.0, wander: 1.3, sight: 5.0, sleepy: 0,    color: '#7a5a3e',
                   desc: 'Fast, nervous and never far from a hole. It sees you coming from far away. Corner it, or put a trap between it and its nest.' },
        sleeper: { name: 'Sleeper', base: 8,  flee: 3.3, wander: 0.9, sight: 3.0, sleepy: 0.75, color: '#7a5a3e',
                   desc: 'Sleeps most of the time. Sneak up on it (C) and it never wakes. Loud running wakes it from far away.' },
        thief:   { name: 'Thief',   base: 15, flee: 4.3, wander: 1.4, sight: 3.5, sleepy: 0.08, color: '#7a5a3e',
                   desc: 'Clever and greedy. It steals bait out of cheap traps and opens your storage cages when nobody is at the camp.' }
    };
    D.TYPE_KEYS = ['runner', 'sleeper', 'thief'];

    // w = spawn weight. Order matters for the bestiary.
    D.FURS = {
        brown: { name: 'Brown', mult: 1,    w: 50, col: '#7b5b3f', dark: '#5a412c' },
        grey:  { name: 'Grey',  mult: 1.15, w: 30, col: '#86868c', dark: '#5f5f66' },
        black: { name: 'Black', mult: 1.4,  w: 16, col: '#2b2a2f', dark: '#18171b' },
        white: { name: 'White', mult: 2.2,  w: 4,  col: '#e9e5dc', dark: '#bdb7ab' }
    };
    D.FUR_KEYS = ['brown', 'grey', 'black', 'white'];

    // need = net strength (or trap) needed. speed = how fast it runs. scale = how big it looks.
    D.SIZES = {
        normal: { name: '',      mult: 1,   w: 78, scale: 1,    speed: 1,    need: 1 },
        small:  { name: 'Small', mult: 1.6, w: 8,  scale: 0.62, speed: 1.28, need: 1,
                  desc: 'Tiny and quick. Slips straight through Snap Cages: use a net or a Mesh Cage.' },
        big:    { name: 'Big',   mult: 2.2, w: 10, scale: 1.35, speed: 0.88, need: 2,
                  desc: 'Slower but strong. Tears through the Old Net: needs a Sturdy Net or better.' },
        huge:   { name: 'Huge',  mult: 4.5, w: 4,  scale: 1.85, speed: 0.7,  need: 3,
                  desc: 'Slow and very strong. Needs a Steel Net, or an Iron Cage.' }
    };
    D.SIZE_KEYS = ['small', 'big', 'huge'];      // bestiary (normal is the base entry)

    // tier: used by "Silver or better" quests. flee/sight: precious rats run harder.
    D.MATS = {
        none:    { name: '',        mult: 1,   w: 800, tier: 0 },
        rusty:   { name: 'Rusty',   mult: 1.5, w: 80,  tier: 1, col: '#9c5430', hi: '#c97a4a', desc: 'Flaky orange coat. Cheap, but worth more than a plain rat.' },
        copper:  { name: 'Copper',  mult: 2.5, w: 55,  tier: 2, col: '#c4743a', hi: '#f0a868', desc: 'A coat like an old penny.' },
        silver:  { name: 'Silver',  mult: 5,   w: 35,  tier: 3, col: '#b9c0ca', hi: '#f2f5fa', desc: 'Shiny and cold to touch.' },
        gold:    { name: 'Gold',    mult: 12,  w: 20,  tier: 4, col: '#e3b22a', hi: '#fff0a0', desc: 'Pure gold fur. Mags gets very quiet when she sees one.' },
        diamond: { name: 'Diamond', mult: 30,  w: 8,   tier: 5, col: '#9ce6fa', hi: '#ffffff', flee: 1.25, sight: 1.4, desc: 'Clear as ice. It runs harder and sees further than any other rat.' },
        rainbow: { name: 'Rainbow', mult: 100, w: 2,   tier: 6, col: '#ff6bd5', hi: '#ffffff', flee: 1.35, sight: 1.5, desc: 'Every colour at once. Almost nobody has caught one.' }
    };
    D.MAT_KEYS = ['rusty', 'copper', 'silver', 'gold', 'diamond', 'rainbow'];

    D.EXTRAS = {
        none:    { name: '',        mult: 1, w: 920 },
        glowing: { name: 'Glowing', mult: 2, w: 60, desc: 'Gives off a green light. Easy to spot in the dark tunnels.' },
        ghost:   { name: 'Ghost',   mult: 4, w: 20, desc: 'Almost see-through. You only spot it when it moves.' }
    };
    D.EXTRA_KEYS = ['glowing', 'ghost'];

    // weighted pick from a table, `boost` multiplies the weight of everything but the first key
    D.roll = (table, rnd, boost = 1) => {
        const keys = Object.keys(table);
        let sum = 0;
        const ws = keys.map((k, i) => { const w = table[k].w * (i === 0 ? 1 : boost); sum += w; return w; });
        let r = rnd() * sum;
        for (let i = 0; i < keys.length; i++) { r -= ws[i]; if (r <= 0) return keys[i]; }
        return keys[0];
    };

    // price of one rat (item = { ty, fu, sz, ma, ex })
    D.price = it => Math.max(1, Math.round(D.TYPES[it.ty].base * D.FURS[it.fu].mult * D.SIZES[it.sz].mult * D.MATS[it.ma].mult * D.EXTRAS[it.ex].mult));
    D.ratName = it => [D.SIZES[it.sz].name, D.EXTRAS[it.ex].name, D.MATS[it.ma].name, D.FURS[it.fu].name, D.TYPES[it.ty].name].filter(Boolean).join(' ');
    D.ratKey = it => it.ty + '|' + it.fu + '|' + it.sz + '|' + it.ma + '|' + it.ex;
    D.isRare = it => it.sz !== 'normal' || it.ma !== 'none' || it.ex !== 'none' || it.fu === 'white';

    // ---------- catchers ----------
    D.NETS = [
        { name: 'Old Net',    price: 0,    reach: 1.5, str: 1, multi: 1, cd: 0.75, desc: 'Holds normal and small rats.' },
        { name: 'Sturdy Net', price: 400,  reach: 1.8, str: 2, multi: 1, cd: 0.7,  desc: 'Holds Big rats too.' },
        { name: 'Steel Net',  price: 1600, reach: 2.1, str: 3, multi: 2, cd: 0.65, desc: 'Holds Huge rats. Catches up to 2 at once.' },
        { name: 'Golden Net', price: 6000, reach: 2.5, str: 3, multi: 3, cd: 0.55, desc: 'Long reach, fast, catches up to 3 at once.' }
    ];
    D.TRAPS = {
        1: { name: 'Snap Cage', price: 50,  small: false, huge: false, steal: 0.7,  desc: 'Cheap. Small rats slip through, Huge ones break it, Thieves often steal the bait.' },
        2: { name: 'Mesh Cage', price: 150, small: true,  huge: false, steal: 0.25, unlock: 'mesh', desc: 'Fine mesh: holds Small rats. Huge ones still break out.' },
        3: { name: 'Iron Cage', price: 450, small: true,  huge: true,  steal: 0,    unlock: 'iron', desc: 'Holds anything, and Thieves can\'t get the bait out.' }
    };
    D.ITEMS = {
        bait: { name: 'Bait ×5', price: 20, give: 5, desc: 'Cheese rind. A baited trap pulls in rats from about 6 m away.' },
        lure: { name: 'Sound Lure', price: 70, give: 1, desc: 'Throw it (3, then click). It squeaks for 14 s and pulls nearby rats to it, even sleepers close by.' }
    };
    D.START_INV = { t1: 2, t2: 0, t3: 0, bait: 5, lure: 1 };

    // ---------- skills (per player, bought with party money) ----------
    D.SKILLS = {
        quiet:   { name: 'Quiet Feet',    prices: [150, 450, 1200], vals: [1, 0.75, 0.55, 0.4],  fmt: v => 'Noise ×' + v, desc: 'You make less noise, so rats notice you later.' },
        hands:   { name: 'Quick Hands',   prices: [200, 600, 1500], vals: [1, 0.85, 0.7, 0.6],   fmt: v => 'Net cooldown ×' + v, desc: 'Swing the net faster.' },
        arms:    { name: 'Long Arms',     prices: [250, 700, 1800], vals: [0, 0.25, 0.5, 0.8],   fmt: v => '+' + v + ' m reach', desc: 'Your net reaches further.' },
        pockets: { name: 'Big Pockets',   prices: [150, 500, 1400], vals: [6, 10, 14, 20],       fmt: v => v + ' rats in your bag', desc: 'Carry more rats.' },
        legs:    { name: 'Sprinter',      prices: [200, 600, 1500], vals: [1, 1.08, 1.16, 1.25], fmt: v => 'Run ×' + v, desc: 'Run faster and tire slower.' },
        swim:    { name: 'Swimmer',       prices: [300, 900],       vals: [1, 0.65, 0.4],        fmt: v => 'Water slows ×' + v, desc: 'Wade through flooded tunnels faster.' },
        whisper: { name: 'Rat Whisperer', prices: [400, 1200],      vals: [1, 1.3, 1.6],         fmt: v => 'Lures ×' + v, desc: 'Your lures reach further and squeak longer.' },
        eyes:    { name: 'Night Eyes',    prices: [200, 700],       vals: [1, 1.2, 1.45],        fmt: v => 'Light ×' + v, desc: 'Your flashlight shines further.' },
        haggle:  { name: 'Haggler',       prices: [500, 1500, 4000], vals: [1, 1.05, 1.1, 1.18], fmt: v => 'Sell ×' + v, desc: 'Mags pays you more when you sell.' }
    };
    D.SKILL_KEYS = Object.keys(D.SKILLS);
    D.skill = (p, k) => D.SKILLS[k].vals[(p && p.skills && p.skills[k]) || 0];

    // ---------- vehicles (party owned) ----------
    D.VEHICLES = {
        cart:    { name: 'Push Cart', price: 350, rail: false, cargo: 12, rack: 4, seats: 1, speed: 0,
                   desc: 'Push it around (it goes anywhere you walk). Holds 12 rats and 4 traps. You can\'t swing the net while pushing.' },
        handcar: { name: 'Handcar', price: 1500, rail: true, cargo: 20, rack: 6, seats: 2, speed: 6.5, accel: 3.2, passengerNet: true,
                   desc: 'Runs on the rails. The driver pumps, a second player can ride and swing the net. Holds 20 rats and 6 traps. Trains will smash it.' },
        railcar: { name: 'Maintenance Railcar', price: 5000, rail: true, cargo: 40, rack: 12, seats: 4, speed: 10, accel: 4.5, passengerNet: true, light: true,
                   desc: 'Fast electric car with a headlight and a horn (H). 4 seats, 40 rats, 12 traps.' }
    };
    D.VEH_KEYS = ['cart', 'handcar', 'railcar'];

    // ---------- storage ----------
    D.STORAGE = [
        { cap: 20,  price: 0 },
        { cap: 40,  price: 300 },
        { cap: 80,  price: 1200 },
        { cap: 150, price: 4000 }
    ];
    D.LOCKBOX_PRICE = 800;

    // ---------- Mags' quests (rewards only from handing over the asked rats, never from selling) ----------
    const matAtLeast = t => it => D.MATS[it.ma].tier >= t;
    D.QUESTS = [
        { title: 'Fresh meat', n: 3, m: () => true, need: 'any 3 rats',
          ask: 'Bring me three rats. Any kind. Let\'s see if you can catch anything at all.',
          reward: { bait: 10, t1: 2, story: 's1' }, rtext: '10 bait, 2 Snap Cages, and Mags tells you who she is' },
        { title: 'Night shift', n: 3, m: it => it.fu === 'black', need: '3 black rats',
          ask: 'Three black rats. They like the darkest corners, away from the station lamps.',
          reward: { lure: 3, money: 150, story: 's2' }, rtext: '3 Sound Lures, $150, a story' },
        { title: 'Sleepy heads', n: 2, m: it => it.ty === 'sleeper', need: '2 Sleepers',
          ask: 'Two Sleepers. Creep up on them with C held down. They snore like my Harold did.',
          reward: { unlock: 'mesh', t2: 2, story: 's3' }, rtext: 'Mesh Cages in the shop + 2 free, a story' },
        { title: 'Something shiny', n: 1, m: matAtLeast(1), need: '1 rat with a metal coat (Rusty or better)',
          ask: 'Bring me a rat with metal in its coat. Rusty is enough. Yes, metal. You heard me.',
          reward: { money: 300, storage: 1, story: 's4' }, rtext: '$300, free storage upgrade (40 rats), a story' },
        { title: 'Big boy', n: 1, m: it => it.sz === 'big' || it.sz === 'huge', need: '1 Big or Huge rat',
          ask: 'A Big one. Your Old Net won\'t hold it, get a Sturdy Net first. Then I\'ll give you something nice.',
          reward: { free: 'handcar', story: 's5' }, rtext: 'Mags\' old Handcar for free, a story' },
        { title: 'Lights in the dark', n: 1, m: it => it.ex === 'glowing', need: '1 Glowing rat',
          ask: 'A Glowing rat. You\'ll see it before it sees you. Mostly.',
          reward: { perk: 'headlamp', story: 's6' }, rtext: 'Headlamps: everyone\'s light shines 25% further, a story' },
        { title: 'Sticky fingers', n: 2, m: it => it.ty === 'thief', need: '2 Thieves',
          ask: 'Two Thieves. The little devils keep opening my cages at night.',
          reward: { perk: 'lockbox', story: 's7' }, rtext: 'A Lockbox: Thieves can\'t open your storage, a story' },
        { title: 'Silver lining', n: 1, m: matAtLeast(3), need: '1 Silver rat (or shinier)',
          ask: 'Silver. Or anything shinier, I\'m not fussy.',
          reward: { perk: 'whistle', lure: 2, story: 's8' }, rtext: 'Harold\'s Whistle: lures pull from 50% further, 2 lures, a story' },
        { title: 'Heavy lifting', n: 1, m: it => it.sz === 'huge', need: '1 Huge rat',
          ask: 'A Huge one. You\'ll need a Steel Net. The Collector pays me double for those.',
          reward: { unlock: 'iron', t3: 2, money: 500 }, rtext: 'Iron Cages in the shop + 2 free, $500' },
        { title: 'Ghost stories', n: 1, m: it => it.ex === 'ghost', need: '1 Ghost rat',
          ask: 'People say there are see-through rats now. Bring me one. I need to see it with my own eyes.',
          reward: { money: 2000, story: 's9' }, rtext: '$2000, a story' },
        { title: 'Gold rush', n: 1, m: matAtLeast(4), need: '1 Gold rat (or shinier)',
          ask: 'A Gold rat. Then we talk about what\'s really going on down here.',
          reward: { discount: 'railcar', story: 's10' }, rtext: 'The Railcar for half price, a story' },
        { title: 'The source', n: 1, m: matAtLeast(5), need: '1 Diamond rat (or Rainbow)',
          ask: 'A Diamond rat. Clear as ice. They only show up near the source of all this.',
          reward: { money: 5000, story: 's11', ending: true }, rtext: '$5000 and the end of the Subway story' }
    ];
    // after the story: odd jobs, made up by the host (key = which attribute, val = value)
    D.ODD_JOBS = [
        { cat: 'fu', val: 'black', n: [3, 5] }, { cat: 'fu', val: 'grey', n: [4, 6] }, { cat: 'fu', val: 'white', n: [1, 2] },
        { cat: 'ty', val: 'runner', n: [3, 5] }, { cat: 'ty', val: 'sleeper', n: [3, 5] }, { cat: 'ty', val: 'thief', n: [2, 4] },
        { cat: 'sz', val: 'small', n: [1, 3] }, { cat: 'sz', val: 'big', n: [1, 3] }, { cat: 'sz', val: 'huge', n: [1, 1] },
        { cat: 'ma', val: 'rusty', n: [1, 3] }, { cat: 'ma', val: 'copper', n: [1, 2] }, { cat: 'ma', val: 'silver', n: [1, 1] },
        { cat: 'ex', val: 'glowing', n: [1, 2] }
    ];
    D.oddName = j => {
        const t = { fu: D.FURS, ty: D.TYPES, sz: D.SIZES, ma: D.MATS, ex: D.EXTRAS }[j.cat][j.val].name;
        if (j.cat === 'ty') return j.n + ' ' + t + (j.n > 1 ? 's' : '');
        return j.n + ' ' + t + ' rat' + (j.n > 1 ? 's' : '');
    };

    // ---------- Mags' story pages ----------
    D.STORY = {
        s1: { title: 'Who is Mags?', text: 'My name is Margaret Hale. Mags. Thirty-one years I worked the signals on this line. Red, green, red, green. I could tell you where every train was just by the sound of the rails. Then they closed the Old Line, and a year later I couldn\'t pay the rent. Funny. I ended up right back where I started.' },
        s2: { title: 'The spill', text: 'Six years ago something leaked into the lower tunnels. Green water, and a smell like old pennies. Men in white suits came for a week, then they bricked up the deep shafts and closed the line. Nobody ever told us what it was.' },
        s3: { title: 'Harold', text: 'My husband Harold drove the last train out of Canal Street the night they closed it. He used to say the rats knew the timetable better than the passengers did. He\'s been gone four winters now. I still talk to him on the platform sometimes.' },
        s4: { title: 'The Collector', text: 'I don\'t keep the rats. A man comes every Sunday, collar up, never takes his gloves off. He pays good money for the strange ones and asks no questions. I don\'t like him. But money is money, love, and you need it more than I need my pride.' },
        s5: { title: 'My old handcar', text: 'Here, take the keys. I\'ve kept that handcar oiled for six years, just in case. Pump hard, and listen for the horn. If you hear it and you\'re still on the rails, you\'re already late.' },
        s6: { title: 'Glow', text: 'The glowing ones started two years ago. Then the metal coats. Rats don\'t grow copper fur, love. Something down there is changing them, and it\'s getting stronger every year.' },
        s7: { title: 'Why I write it down', text: 'Every rat you bring me, I write down. Size, coat, colour. That bestiary isn\'t for the Collector. It\'s for me. One day someone will ask what happened down here, and I\'ll have the proof in my own handwriting.' },
        s8: { title: 'Harold\'s whistle', text: 'This was Harold\'s. He blew it to call the platform cats. Turns out rats come running too, if you blow it right. Look after it for me.' },
        s9: { title: 'Ghosts', text: 'You can see right through it... Harold always joked the tunnels were haunted, and I always laughed. I\'m not laughing now. These come from the drainage hall, where the water comes up from below.' },
        s10: { title: 'What\'s really down here', text: 'The Collector\'s glove slipped last Sunday. His hand was silver. Like the rats. He works for the company that ran the lab under the city. They aren\'t collecting rats. They\'re collecting the evidence. Their own.' },
        s11: { title: 'The source', text: 'Diamond. Clear as ice. This one came up through the pump room, from the old sewers. That\'s where it all comes from, below us. My knees won\'t take me down there. But yours will. When you\'re ready, the Sewers are waiting. And so am I.' }
    };
    D.STORY_KEYS = Object.keys(D.STORY);

    // ---------- bestiary ----------
    // entry key: type:cat:val (cat = base / fu / sz / ma / ex)
    D.bestEntries = ty => {
        const out = [{ k: ty + ':base:-', cat: 'base', val: '-' }];
        D.FUR_KEYS.forEach(v => out.push({ k: ty + ':fu:' + v, cat: 'fu', val: v }));
        D.SIZE_KEYS.forEach(v => out.push({ k: ty + ':sz:' + v, cat: 'sz', val: v }));
        D.MAT_KEYS.forEach(v => out.push({ k: ty + ':ma:' + v, cat: 'ma', val: v }));
        D.EXTRA_KEYS.forEach(v => out.push({ k: ty + ':ex:' + v, cat: 'ex', val: v }));
        return out;
    };
    D.bestKeysOf = it => {
        const k = [it.ty + ':base:-', it.ty + ':fu:' + it.fu];
        if (it.sz !== 'normal') k.push(it.ty + ':sz:' + it.sz);
        if (it.ma !== 'none') k.push(it.ty + ':ma:' + it.ma);
        if (it.ex !== 'none') k.push(it.ty + ':ex:' + it.ex);
        return k;
    };
    D.BEST_SECTIONS = {
        fu: { name: 'Coats',     money: 150 },
        sz: { name: 'Sizes',     money: 300 },
        ma: { name: 'Materials', money: 3000 },
        ex: { name: 'Oddities',  money: 800 }
    };
    D.BEST_PAGES = {
        runner:  { perk: 'shoes',   money: 1000, text: 'Runner\'s Shoes: everyone runs 10% faster' },
        sleeper: { perk: 'lullaby', money: 1000, text: 'Lullaby: sleeping rats are much harder to wake' },
        thief:   { perk: 'sticky',  money: 1000, text: 'Sticky Bait: Thieves can\'t steal bait any more' }
    };
    D.PERKS = {
        headlamp: 'Headlamps (everyone\'s light +25%)', lockbox: 'Lockbox (Thieves can\'t open storage)', whistle: 'Harold\'s Whistle (lures +50%)',
        shoes: 'Runner\'s Shoes (+10% speed)', lullaby: 'Lullaby (sleepers wake less)', sticky: 'Sticky Bait (no bait stealing)'
    };

    // ---------- maps ----------
    D.MAPS = [
        { id: 'subway', name: 'The Subway', open: true, blurb: 'The Old Line was closed six years ago. The trains still run. The rats never left.' },
        { id: 'sewers', name: 'The Sewers', open: false, blurb: 'Finish the Subway story to find out what is down there.' },
        { id: 'docks', name: 'The Docks', open: false, blurb: 'Coming later.' },
        { id: 'lab', name: 'The Old Lab', open: false, blurb: 'Coming later.' }
    ];

    D.MAGS_LINES = [
        'Mind the trains, love. They don\'t stop for anybody.',
        'The black ones hide where the lamps don\'t reach.',
        'Sleepers? Hold C and creep. Like a cat.',
        'Put a cage between a Runner and its hole, and let it run into it.',
        'Water\'s coming up in the low tunnels again. Rats wash in with it.',
        'Thieves love my storage. Somebody keep an eye on it.',
        'A squeaky lure and a cage next to it. Works every time.',
        'Harold would have liked you lot.',
        'Every new rat goes in my book. Have a look at the bestiary.'
    ];

    D.COLORS = ['#ffb02e', '#4cc9f0', '#f72585', '#90e04c'];
    return D;
})();
