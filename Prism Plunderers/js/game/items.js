// Every item in the game: what it is, how it stacks, what it weighs (kg), what the Trader pays (Scrap Credits),
// and what it does. Inventory rules live in inventory.js, weapon behaviour in weapons.js.
//
// cat: weapon | melee | ammo | heal | shieldtool | throwable | shield | kit | material | valuable
// quick: true when it can sit in a quick-use slot (the Q wheel)
// The update after part 12 (the designer's "What i would add in the next update.txt"): a sixth rarity (mythic), new
// materials, bandages, a stim that pumps stamina instead of healing, three ammo types (and two for later guns),
// shields with durability as well as charge (chargers refill the charge, the Repair Kit fixes durability), new
// grenades, kits (like augments), and the Stormer's and the Citadel's parts.
export const RARITY = {
  common:    { name: 'Common',    color: '#c9ced6' },
  uncommon:  { name: 'Uncommon',  color: '#6fd88f' },
  rare:      { name: 'Rare',      color: '#5aa9ff' },
  epic:      { name: 'Epic',      color: '#b77dff' },
  legendary: { name: 'Legendary', color: '#ffb224' },
  mythic:    { name: 'Mythic',    color: '#ff4f6e' },
};

export const CATEGORY = {
  weapon: 'Weapon', melee: 'Melee weapon', ammo: 'Ammo', heal: 'Healing', shieldtool: 'Shield tool',
  throwable: 'Throwable', shield: 'Shield', kit: 'Kit', material: 'Crafting material', valuable: 'Valuable',
};

// a kit (like an augment): how many quick-use and safe pocket slots you get, extra backpack slots, the weight you
// can carry and which shields you can wear. With no kit at all you get BASE_KIT.
export const BASE_KIT = { quick: 2, safe: 1, bag: 0, weight: 50, shields: ['light'] };

export const ITEMS = {
  // ---------- weapons (DESIGN 9) ----------
  scrap_pistol: {
    name: 'Scrap Pistol', cat: 'weapon', rarity: 'common', value: 120, weight: 1.2, icon: 'pistol', model: 'pistol',
    desc: 'A sidearm hammered together from salvage. One shot per pull of the trigger.',
    weapon: { mode: 'semi', damage: 22, interval: 0.3, mag: 12, reload: 1.4, ammo: 'light_ammo', spreadHip: 1.5, spreadAim: 0.35, bloom: 0.9, recoil: 0.022, range: 90, noise: 30 },
  },
  pulse_carbine: {
    name: 'Pulse Carbine', cat: 'weapon', rarity: 'uncommon', value: 420, weight: 3.4, icon: 'carbine', model: 'carbine',
    desc: 'An automatic carbine with a Prism coil. Fast, accurate when aimed, hungry for cells.',
    weapon: { mode: 'auto', damage: 18, interval: 0.12, mag: 30, reload: 2.2, ammo: 'pulse_cell', spreadHip: 2.4, spreadAim: 0.45, bloom: 0.35, recoil: 0.011, range: 130, noise: 34 },
  },
  crowbar: {
    name: 'Crowbar', cat: 'melee', rarity: 'common', value: 40, weight: 1.5, icon: 'crowbar', model: 'crowbar',
    desc: 'Opens crates. Also opens Scatters.',
    melee: { damage: 35, swing: 0.8, hitAt: 0.38, reach: 2.3 },
  },
  // (v0.15, "guns we can make in the next update") five new guns for the ammo that was waiting for them.
  // pellets: shots per pull (spread over pelletSpread degrees); launch: fires its ammo's `throw` shell instead of a
  // bullet (the grenade code flies it); zoom: how much aiming zooms in
  ranger_rifle: {
    name: 'Ranger Rifle', cat: 'weapon', rarity: 'uncommon', value: 650, weight: 3.6, icon: 'rifle', model: 'rifle',
    desc: 'An automatic rifle on medium ammo. Hits harder than the carbine, kicks more.',
    weapon: { mode: 'auto', damage: 24, interval: 0.14, mag: 25, reload: 2.3, ammo: 'medium_ammo', spreadHip: 2.6, spreadAim: 0.4, bloom: 0.45, recoil: 0.014, range: 140, noise: 40 },
  },
  scattergun: {
    name: 'Scattergun', cat: 'weapon', rarity: 'uncommon', value: 700, weight: 3.8, icon: 'shotgun', model: 'shotgun',
    desc: 'Loads heavy rounds as buckshot: 8 pellets of 14 each. Brutal up close, useless far off.',
    weapon: { mode: 'semi', damage: 14, pellets: 8, pelletSpread: 3.2, interval: 0.85, mag: 6, reload: 2.8, ammo: 'heavy_ammo', spreadHip: 1.2, spreadAim: 0.6, bloom: 1.2, recoil: 0.05, range: 38, noise: 46 },
  },
  longshot: {
    name: 'Longshot', cat: 'weapon', rarity: 'rare', value: 1600, weight: 5.2, icon: 'sniper', model: 'sniper',
    desc: 'A bolt-action sniper rifle on heavy ammo: 140 a shot. Aim and it zooms in; from the hip it is hopeless.',
    weapon: { mode: 'semi', damage: 140, interval: 1.3, mag: 5, reload: 3.0, ammo: 'heavy_ammo', spreadHip: 4.5, spreadAim: 0.05, bloom: 2.2, recoil: 0.06, range: 280, noise: 56, zoom: 2.4 },
  },
  prism_lance: {
    name: 'Prism Lance', cat: 'weapon', rarity: 'epic', value: 3200, weight: 4.4, icon: 'lance', model: 'lance',
    desc: 'Prism tech turned against them: bolts of bottled energy, 95 each. Runs on energy ammo.',
    weapon: { mode: 'semi', damage: 95, interval: 0.55, mag: 8, reload: 2.4, ammo: 'energy_ammo', spreadHip: 1.2, spreadAim: 0.15, bloom: 0.8, recoil: 0.03, range: 180, noise: 38, energy: true },
  },
  breacher: {
    name: 'Breacher', cat: 'weapon', rarity: 'rare', value: 2200, weight: 5.6, icon: 'launcher', model: 'launcher',
    desc: 'A launcher for explosive rounds: each one bursts where it hits, 150 within 4.5 m. Mind your own feet.',
    weapon: { mode: 'semi', damage: 0, launch: true, interval: 0.9, mag: 4, reload: 3.2, ammo: 'explosive_rounds', spreadHip: 1.5, spreadAim: 0.4, bloom: 1.5, recoil: 0.07, range: 120, noise: 50 },
  },
  // ---------- ammo ----------
  light_ammo:       { name: 'Light ammo',       cat: 'ammo', rarity: 'common', value: 2,  weight: 0.02, stack: 60, icon: 'ammo',   desc: 'Rounds for the Scrap Pistol.' },
  medium_ammo:      { name: 'Medium ammo',      cat: 'ammo', rarity: 'common', value: 3,  weight: 0.03, stack: 60, icon: 'ammo2',  desc: 'Rifle rounds for the Ranger Rifle.' },
  heavy_ammo:       { name: 'Heavy ammo',       cat: 'ammo', rarity: 'common', value: 5,  weight: 0.06, stack: 30, icon: 'ammo3',  desc: 'Big rounds for the Scattergun (as buckshot) and the Longshot.' },
  pulse_cell:       { name: 'Pulse cells',      cat: 'ammo', rarity: 'common', value: 3,  weight: 0.03, stack: 90, icon: 'cells',  desc: 'Charge cells for the Pulse Carbine.' },
  energy_ammo:      { name: 'Energy ammo',      cat: 'ammo', rarity: 'rare',   value: 14, weight: 0.05, stack: 40, icon: 'energy', desc: 'Prism energy, bottled. For the Prism Lance.' },
  explosive_rounds: { name: 'Explosive rounds', cat: 'ammo', rarity: 'rare',   value: 22, weight: 0.08, stack: 20, icon: 'ammo3',  desc: 'Shells for the Breacher. Each bursts where it hits.',
    throw: { kind: 'impact', damage: 150, radius: 4.5, inner: 1.5, fuse: 5, speed: 34 } },
  // ---------- quick use: heals ----------
  bandage:        { name: 'Bandage',        cat: 'heal', rarity: 'common',   value: 30, weight: 0.1,  stack: 5, quick: true, icon: 'bandage', use: { time: 2, heal: 100 }, desc: 'Heals 100 health. Takes 2 s; getting hit stops it.' },
  herbal_bandage: { name: 'Herbal Bandage', cat: 'heal', rarity: 'uncommon', value: 75, weight: 0.15, stack: 5, quick: true, icon: 'herb',    use: { time: 3, heal: 200 }, desc: 'Heals 200 health. Takes 3 s; getting hit stops it.' },
  medkit:         { name: 'Medkit',         cat: 'heal', rarity: 'uncommon', value: 80, weight: 0.6,  stack: 3, quick: true, icon: 'medkit',  use: { time: 1.6, heal: 150 }, desc: 'Heals 150 health, fast: 1.6 s. Getting hit stops it.' },
  stim:           { name: 'Stim',           cat: 'heal', rarity: 'common',   value: 40, weight: 0.2,  stack: 5, quick: true, icon: 'stim',    use: { time: 0.6, stamina: 'max', rush: 3 }, desc: 'Fills your stamina, and for 3 s sprinting costs none. It does not heal.' },
  // ---------- quick use: shield tools (DESIGN 7.2: chargers refill the charge, the Repair Kit fixes durability) ----------
  prism_charger:    { name: 'Prism Charger',    cat: 'shieldtool', rarity: 'common',   value: 45,  weight: 0.3, stack: 5, quick: true, icon: 'cell',   use: { time: 2.5, charge: 100 }, desc: 'Recharges 100 shield. Takes 2.5 s; getting hit stops it. Cannot fix a worn-out shield.' },
  shield_recharger: { name: 'Shield Recharger', cat: 'shieldtool', rarity: 'uncommon', value: 110, weight: 0.5, stack: 3, quick: true, icon: 'cell2',  use: { time: 3.5, charge: 200 }, desc: 'Recharges 200 shield. Takes 3.5 s; getting hit stops it. Found in medical cabinets, or made from 5 rubber parts and a Prism Charger.' },
  repair_kit:       { name: 'Repair Kit',       cat: 'shieldtool', rarity: 'epic',     value: 600, weight: 0.8, stack: 2, quick: true, icon: 'wrench', use: { time: 8, repair: true },  desc: 'Repairs any shield: full durability and a full charge. Takes 8 s; getting hit stops it.' },
  // ---------- quick use: grenades ----------
  frag_grenade:     { name: 'Frag Grenade',     cat: 'throwable', rarity: 'common',   value: 60,  weight: 0.5, stack: 3, quick: true, icon: 'grenade', throw: { kind: 'frag', damage: 90, radius: 5, inner: 1.5, fuse: 4, speed: 17 }, desc: '90 damage within 5 m, 4 s after you throw it. It bounces. It hurts you too.' },
  impact_grenade:   { name: 'Impact Grenade',   cat: 'throwable', rarity: 'common',   value: 55,  weight: 0.45, stack: 3, quick: true, icon: 'impact', throw: { kind: 'impact', damage: 75, radius: 4, inner: 1.2, fuse: 6, speed: 18 }, desc: '75 damage within 4 m, the moment it hits something.' },
  tactical_grenade: { name: 'Tactical Grenade', cat: 'throwable', rarity: 'common',   value: 40,  weight: 0.4, stack: 3, quick: true, icon: 'smoke',  throw: { kind: 'smoke', radius: 6, time: 12, fuse: 1.2, speed: 15 }, desc: 'A smoke screen 6 m wide for 12 s. The Prism cannot see you through it.' },
  lure_grenade:     { name: 'Lure Grenade',     cat: 'throwable', rarity: 'uncommon', value: 90,  weight: 0.4, stack: 3, quick: true, icon: 'lure',   throw: { kind: 'lure', radius: 45, time: 10, fuse: 1, speed: 16 }, desc: 'Beeps and flashes for 10 s: Prism within 45 m go to look. For getting past a patrol.' },
  cluster_grenade:  { name: 'Cluster Grenade',  cat: 'throwable', rarity: 'uncommon', value: 140, weight: 0.7, stack: 3, quick: true, icon: 'cluster', throw: { kind: 'cluster', damage: 60, radius: 4, inner: 1.2, fuse: 2.5, speed: 16, bomblets: 6, bombDamage: 45, bombRadius: 3 }, desc: 'Bursts after 2.5 s (60 within 4 m) and throws out 6 bomblets that go off where they land, 45 each.' },
  sticky_grenade:   { name: 'Sticky Grenade',   cat: 'throwable', rarity: 'uncommon', value: 120, weight: 0.5, stack: 3, quick: true, icon: 'sticky', throw: { kind: 'sticky', damage: 120, radius: 3.5, inner: 1.2, fuse: 6, stick: 2, speed: 17 }, desc: 'Sticks to the first thing it hits, a wall or a Prism, and goes off 2 s later: 120 within 3.5 m.' },
  seeker_grenade:   { name: 'Seeker Grenade',   cat: 'throwable', rarity: 'rare',     value: 260, weight: 0.9, stack: 2, quick: true, icon: 'seeker', throw: { kind: 'seeker', damage: 220, radius: 3, inner: 1.2, range: 30, fuse: 7, speed: 15 }, desc: 'Heavy. Finds the nearest Prism within 30 m and flies into it: enough to bring a Fly down in one hit.' },
  // ---------- shields (DESIGN 7.2: a charge that chargers refill, and durability that only a Repair Kit restores) ----------
  shield_light:  { name: 'Light Shield',  cat: 'shield', rarity: 'common',   value: 150, weight: 2,   icon: 'shield', shield: 'light',  desc: '30% defence. Charge 200 (chargers refill it), durability 1000 (a Repair Kit restores it).' },
  shield_medium: { name: 'Medium Shield', cat: 'shield', rarity: 'uncommon', value: 350, weight: 3,   icon: 'shield', shield: 'medium', desc: '40% defence. Charge 300, durability 1500. Kits decide which shields you can wear.' },
  shield_heavy:  { name: 'Heavy Shield',  cat: 'shield', rarity: 'rare',     value: 700, weight: 4.5, icon: 'shield', shield: 'heavy',  desc: '50% defence. Charge 400, durability 2000. Only the best kits take a heavy shield.' },
  // ---------- kits (like augments: they set your quick-use and safe slots, extra backpack, carry weight and shields) ----------
  free_kit:   { name: 'Free Kit',      cat: 'kit', rarity: 'common',   value: 1,    weight: 0.4, icon: 'kit', kit: { quick: 3, safe: 0, bag: 0, weight: 55, shields: ['light'] }, desc: 'The kit that comes with the free loadout. No safe pocket.' },
  scav_kit:   { name: 'Scavenger Kit', cat: 'kit', rarity: 'common',   value: 180,  weight: 0.5, icon: 'kit', kit: { quick: 3, safe: 1, bag: 2, weight: 60, shields: ['light'] }, desc: 'A sturdy start: a bigger pack and a safe pocket.' },
  field_kit:  { name: 'Field Kit',     cat: 'kit', rarity: 'uncommon', value: 520,  weight: 0.6, icon: 'kit', kit: { quick: 4, safe: 1, bag: 4, weight: 65, shields: ['light', 'medium'] }, desc: 'All four quick-use slots, and room for a medium shield.' },
  looter_kit: { name: 'Looter Kit',    cat: 'kit', rarity: 'uncommon', value: 560,  weight: 0.6, icon: 'kit', kit: { quick: 3, safe: 2, bag: 6, weight: 75, shields: ['light'], search: 0.8 }, desc: 'Carry more, keep more, search faster (20 %). Light shields only.' },
  combat_kit: { name: 'Combat Kit',    cat: 'kit', rarity: 'rare',     value: 1300, weight: 0.8, icon: 'kit', kit: { quick: 4, safe: 1, bag: 2, weight: 70, shields: ['light', 'medium', 'heavy'], reload: 0.9 }, desc: 'Takes any shield, reloads 10 % faster.' },
  raider_kit: { name: 'Raider Kit',    cat: 'kit', rarity: 'rare',     value: 1500, weight: 0.8, icon: 'kit', kit: { quick: 4, safe: 2, bag: 6, weight: 75, shields: ['light', 'medium', 'heavy'] }, desc: 'The best kit there is: any shield, a big pack, two safe pockets.' },
  // ---------- Prism parts: crafting materials and valuables ----------
  prism_alloy:    { name: 'Prism alloy',          cat: 'material', rarity: 'common',    value: 35,   weight: 0.5, stack: 10, icon: 'alloy',   desc: 'Hard, light metal from a Prism shell. Used for crafting.' },
  prism_circuit:  { name: 'Prism circuit',        cat: 'material', rarity: 'uncommon',  value: 80,   weight: 0.2, stack: 10, icon: 'circuit', desc: 'Still warm. Used for crafting.' },
  thruster_coil:  { name: 'Thruster coil',        cat: 'material', rarity: 'uncommon',  value: 95,   weight: 0.4, stack: 5,  icon: 'coil',    desc: 'The coil that kept a flyer in the air.' },
  fly_engine:     { name: 'Fly engine',           cat: 'material', rarity: 'uncommon',  value: 120,  weight: 0.6, stack: 5,  icon: 'engine',  desc: 'A Fly\'s little engine. It still spins when you blow on it. Seeker Grenades need one.' },
  prism_optic:    { name: 'Prism optic',          cat: 'material', rarity: 'uncommon',  value: 110,  weight: 0.2, stack: 5,  icon: 'optic',   desc: 'A robot eye. It looks back.' },
  fink_lens:      { name: 'Fink scanner lens',    cat: 'valuable', rarity: 'rare',      value: 260,  weight: 0.3, stack: 3,  icon: 'lens',    desc: 'The lens a Fink scans you with. Collectors pay well.' },
  swatter_barrel: { name: 'Swatter barrel',       cat: 'valuable', rarity: 'rare',      value: 240,  weight: 2.5, stack: 1,  icon: 'barrel',  desc: 'A minigun barrel, still blackened.' },
  scatter_core:   { name: 'Scatter charge core',  cat: 'valuable', rarity: 'rare',      value: 190,  weight: 0.6, stack: 3,  icon: 'core',    desc: 'The charge a Scatter did not get to use. Handle gently.' },
  roach_plate:    { name: 'Roach carapace plate', cat: 'material', rarity: 'epic',      value: 320,  weight: 3,   stack: 3,  icon: 'plate',   desc: 'Armour plating off a Roach. Top-tier crafting material.' },
  roach_reactor:  { name: 'Roach Reactor',        cat: 'valuable', rarity: 'legendary', value: 2500, weight: 6,   stack: 1,  icon: 'reactor', desc: 'The heart of a Roach. Worth a fortune to the Trader.' },
  // the Stormer's (DESIGN 10.7)
  storm_capacitor:  { name: 'Storm capacitor',      cat: 'valuable', rarity: 'rare',      value: 340,  weight: 1.2, stack: 3, icon: 'battery', desc: 'From a Stormer\'s lightning cannon. It crackles when you shake it.' },
  storm_plate:      { name: 'Stormer armour plate', cat: 'material', rarity: 'epic',      value: 420,  weight: 3.5, stack: 3, icon: 'plate',   desc: 'A lavender armour plate shot off a Stormer. The best kits are made of it.' },
  stormer_thruster: { name: 'Stormer Thruster',     cat: 'material', rarity: 'epic',      value: 900,  weight: 4,   stack: 1, icon: 'thrust',  desc: 'The crystal cone that held a Stormer up.' },
  stormer_core:     { name: 'Stormer Core',         cat: 'valuable', rarity: 'legendary', value: 3200, weight: 5,   stack: 1, icon: 'reactor', desc: 'The heart of a Stormer. Even the Trader goes quiet when you put it down.' },
  // the Citadel's (DESIGN 10.8)
  missile_guidance:   { name: 'Missile guidance chip', cat: 'valuable', rarity: 'rare',      value: 300,  weight: 0.3, stack: 3, icon: 'circuit', desc: 'The brain of a Citadel missile.' },
  citadel_plating:    { name: 'Citadel plating',       cat: 'material', rarity: 'epic',      value: 500,  weight: 4,   stack: 3, icon: 'plate',   desc: 'A slab off the tower. Nothing gets through it.' },
  fabricator_matrix:  { name: 'Fabricator matrix',     cat: 'material', rarity: 'epic',      value: 800,  weight: 1.5, stack: 2, icon: 'matrix',  desc: 'From a fabrication bay: it was building a robot when the bay died.' },
  spire_crystal:      { name: 'Spire crystal',         cat: 'valuable', rarity: 'legendary', value: 2800, weight: 2,   stack: 1, icon: 'shard',   desc: 'The tip of the Citadel\'s spire. It still glows.' },
  citadel_reactor:    { name: 'Citadel Reactor',       cat: 'valuable', rarity: 'mythic',    value: 9000, weight: 8,   stack: 1, icon: 'reactor', desc: 'The heart of a Citadel. Nothing else in the ruins comes close.' },
  // ---------- found in the city ----------
  scrap_metal:    { name: 'Metal parts',          cat: 'material', rarity: 'common',    value: 12,   weight: 0.8, stack: 20, icon: 'scrap',   desc: 'Bent steel from the old city. The workshop melts it down.' },
  plastic_parts:  { name: 'Plastic parts',        cat: 'material', rarity: 'common',    value: 8,    weight: 0.2, stack: 20, icon: 'plastic', desc: 'Cases, knobs, panels. Light, and the workshop always needs more.' },
  rubber_parts:   { name: 'Rubber parts',         cat: 'material', rarity: 'common',    value: 10,   weight: 0.3, stack: 20, icon: 'rubber',  desc: 'Seals, hoses, a tyre or two. Shield Rechargers take five.' },
  fabric:         { name: 'Fabric',               cat: 'material', rarity: 'common',    value: 9,    weight: 0.2, stack: 20, icon: 'fabric',  desc: 'Canvas and cloth. Bandages and kits are made of it.' },
  wires:          { name: 'Wires',                cat: 'material', rarity: 'uncommon',  value: 22,   weight: 0.3, stack: 15, icon: 'wires',   desc: 'Copper, stripped from the walls.' },
  battery:        { name: 'Battery',              cat: 'material', rarity: 'uncommon',  value: 45,   weight: 0.5, stack: 5,  icon: 'battery', desc: 'Still holds a little charge.' },
  electronics:    { name: 'Electronics',          cat: 'material', rarity: 'uncommon',  value: 60,   weight: 0.4, stack: 10, icon: 'board',   desc: 'Circuit boards from before the Prism came.' },
  old_phone:      { name: 'Old phone',            cat: 'valuable', rarity: 'uncommon',  value: 90,   weight: 0.2, stack: 5,  icon: 'phone',   desc: 'The screen is cracked. The last message was never sent.' },
  gold_watch:     { name: 'Gold watch',           cat: 'valuable', rarity: 'rare',      value: 300,  weight: 0.1, stack: 3,  icon: 'watch',   desc: 'It stopped at 4:12.' },
  data_drive:     { name: 'Data drive',           cat: 'valuable', rarity: 'rare',      value: 380,  weight: 0.1, stack: 3,  icon: 'drive',   desc: 'Records from the year 2999. Someone will pay to read them.' },
  prism_shard:    { name: 'Prism shard',          cat: 'valuable', rarity: 'epic',      value: 650,  weight: 0.4, stack: 3,  icon: 'shard',   desc: 'A crystal from a Prism nest. It hums in your hand.' },
};
export const stackOf = id => ITEMS[id].stack || 1;
// old saves: items that were renamed or replaced (save.js migrates them; the rest of the game never sees these ids)
export const RENAMED = { shield_cell: 'shield_recharger' };

// What each robot can drop: [item, min, max, chance]
export const LOOT = {
  fink:    [['prism_alloy', 1, 2, 1], ['prism_circuit', 1, 1, 0.6], ['fink_lens', 1, 1, 0.35], ['plastic_parts', 1, 3, 0.3]],
  fly:     [['prism_alloy', 1, 2, 1], ['fly_engine', 1, 1, 0.35], ['prism_optic', 1, 1, 0.2], ['pulse_cell', 10, 25, 0.35]],
  swatter: [['prism_alloy', 2, 3, 1], ['thruster_coil', 1, 2, 0.6], ['prism_circuit', 1, 1, 0.5], ['swatter_barrel', 1, 1, 0.4], ['medium_ammo', 20, 40, 0.5]],
  scatter: [['prism_alloy', 1, 1, 0.8], ['scatter_core', 1, 1, 0.3], ['rubber_parts', 1, 2, 0.3]],
  roach:   [['roach_reactor', 1, 1, 1], ['roach_plate', 2, 3, 1], ['prism_circuit', 2, 3, 1], ['prism_optic', 1, 2, 0.8], ['shield_recharger', 1, 2, 0.6], ['heavy_ammo', 10, 20, 0.4]],
  stormer: [['stormer_core', 1, 1, 1], ['stormer_thruster', 1, 1, 0.75], ['storm_plate', 2, 3, 1], ['storm_capacitor', 1, 2, 0.8], ['prism_circuit', 2, 4, 1],
    ['energy_ammo', 10, 25, 0.6], ['explosive_rounds', 6, 12, 0.5], ['repair_kit', 1, 1, 0.25], ['prism_lance', 1, 1, 0.08]],
  // the Citadel's cache, for the whole squad (DESIGN 10.8: the mythic reactor and epic materials)
  citadel: [['citadel_reactor', 1, 1, 1], ['citadel_plating', 3, 5, 1], ['fabricator_matrix', 1, 2, 1], ['spire_crystal', 1, 1, 0.6], ['missile_guidance', 2, 3, 1],
    ['prism_shard', 2, 3, 1], ['storm_plate', 1, 2, 0.6], ['roach_plate', 1, 2, 0.6], ['energy_ammo', 25, 40, 1], ['explosive_rounds', 12, 20, 0.8], ['repair_kit', 1, 2, 0.8],
    ['shield_heavy', 1, 1, 0.35], ['raider_kit', 1, 1, 0.25], ['seeker_grenade', 1, 2, 0.6], ['prism_lance', 1, 1, 0.3], ['longshot', 1, 1, 0.2]],
};

// rolls a robot's drop with a seeded random function. Returns [{ id, n }]
export function rollLoot(type, rnd) {
  const out = [];
  for (const [id, min, max, chance] of LOOT[type] || []) {
    if (rnd() < chance) out.push({ id, n: min + Math.floor(rnd() * (max - min + 1)) });
  }
  return out;
}

// Containers in The Ruins: what each kind can hold, as [item, min, max, chance outside / in a yellow zone / in
// the red zone]. hold = seconds to search it. Better zones roll better odds. filler: what a container that rolled
// nothing holds instead (60 % of the time; without one it can be quite empty).
// Step 5d (v0.5.4): fewer heals and less ammo, more things to sell, and much better loot in the red zone; two new
// kinds, the safe (offices and shops downtown: watches, data drives, phones) and the military crate (checkpoints,
// the army convoy, the base: grenades, shield tools, shields, now and then a carbine).
// The update after part 12: the new materials (plastic, rubber, fabric), bandages, chargers, the new ammo and
// grenades, kits, and the Repair Kit as an epic find.
export const CONTAINERS = {
  crate:   { name: 'supply crate', hold: 1.4, size: 8, filler: ['light_ammo', 12], loot: [['light_ammo', 15, 40, .4, .35, .25], ['pulse_cell', 20, 45, .12, .3, .35],
    ['medium_ammo', 15, 30, .15, .15, .12], ['stim', 1, 1, .15, .14, .12], ['bandage', 1, 2, .16, .14, .12], ['medkit', 1, 1, .06, .08, .1], ['frag_grenade', 1, 2, .08, .16, .22],
    ['impact_grenade', 1, 2, .06, .1, .12], ['tactical_grenade', 1, 1, .06, .08, .08], ['prism_charger', 1, 1, .08, .12, .16], ['shield_light', 1, 1, .04, .04, 0], ['shield_medium', 1, 1, 0, .06, .1],
    ['shield_heavy', 1, 1, 0, 0, .05], ['battery', 1, 1, .08, .15, .15], ['electronics', 1, 1, .03, .2, .3], ['data_drive', 1, 1, 0, .04, .12], ['scrap_metal', 1, 3, .25, .12, 0],
    ['plastic_parts', 1, 3, .25, .15, .05], ['scav_kit', 1, 1, .015, .02, .02]] },
  locker:  { name: 'locker', hold: 1.0, size: 6, filler: ['scrap_metal', 1], loot: [['scrap_metal', 1, 3, .5, .35, .15], ['wires', 1, 2, .3, .3, .15], ['fabric', 1, 3, .35, .25, .15],
    ['battery', 1, 1, .12, .25, .3], ['old_phone', 1, 1, .12, .4, .5], ['gold_watch', 1, 1, .015, .18, .35], ['light_ammo', 10, 25, .2, .15, .1], ['bandage', 1, 1, .08, .08, .08],
    ['shield_recharger', 1, 1, .02, .03, .04], ['data_drive', 1, 1, 0, .07, .15], ['scav_kit', 1, 1, .02, .03, .03], ['field_kit', 1, 1, 0, .015, .02]] },
  medcab:  { name: 'medical cabinet', hold: 1.0, size: 4, filler: ['bandage', 1], loot: [['bandage', 1, 2, .5, .45, .4], ['stim', 1, 2, .35, .35, .35], ['herbal_bandage', 1, 1, .12, .2, .3],
    ['medkit', 1, 1, .15, .25, .35], ['prism_charger', 1, 1, .15, .2, .25], ['shield_recharger', 1, 1, .1, .15, .22]] },
  toolbox: { name: 'workbench', hold: 1.2, size: 4, filler: ['scrap_metal', 2], loot: [['scrap_metal', 2, 5, .7, .55, .4], ['wires', 1, 3, .4, .4, .35], ['rubber_parts', 1, 3, .35, .3, .2],
    ['plastic_parts', 1, 3, .3, .25, .15], ['electronics', 1, 2, .1, .45, .5], ['battery', 1, 1, .2, .3, .35], ['repair_kit', 1, 1, .01, .03, .05], ['gold_watch', 1, 1, 0, .04, .08]] },
  case:    { name: 'weapon case', hold: 2.0, size: 4, filler: ['light_ammo', 20], loot: [['scrap_pistol', 1, 1, .45, .3, .15], ['pulse_carbine', 1, 1, .1, .3, .5], ['light_ammo', 20, 48, .5, .4, .3],
    ['pulse_cell', 30, 60, .2, .4, .55], ['medium_ammo', 20, 40, .2, .2, .2], ['heavy_ammo', 10, 20, .05, .12, .18], ['frag_grenade', 1, 2, .15, .3, .4], ['data_drive', 1, 1, .02, .06, .2],
    // (v0.15) the new guns
    ['ranger_rifle', 1, 1, .12, .2, .25], ['scattergun', 1, 1, .12, .18, .2], ['longshot', 1, 1, 0, .04, .1], ['breacher', 1, 1, 0, .03, .08], ['explosive_rounds', 3, 8, 0, .05, .1]] },
  cache:   { name: 'Prism cache', hold: 2.5, size: 6, filler: null, loot: [['prism_alloy', 2, 4, 1, 1, 1], ['prism_circuit', 1, 2, .5, .6, .7], ['prism_optic', 1, 1, .2, .3, .4], ['prism_shard', 1, 1, .05, .15, .3],
    ['thruster_coil', 1, 2, .3, .35, .4], ['energy_ammo', 5, 15, .05, .12, .2], ['prism_lance', 1, 1, 0, .005, .02]] },
  car:     { name: 'car wreck', hold: 1.2, size: 4, filler: null, loot: [['scrap_metal', 1, 3, .6, .5, .5], ['rubber_parts', 1, 3, .45, .4, .4], ['wires', 1, 2, .25, .25, .25], ['battery', 1, 1, .25, .25, .25],
    ['light_ammo', 8, 20, .15, .15, .15], ['fabric', 1, 2, .2, .2, .2], ['old_phone', 1, 1, .08, .1, .12], ['bandage', 1, 1, .05, .05, .05]] },
  safe:    { name: 'safe', hold: 3.0, size: 4, filler: ['old_phone', 1], loot: [['gold_watch', 1, 2, .35, .45, .55], ['data_drive', 1, 1, .2, .3, .45], ['old_phone', 1, 2, .5, .5, .45],
    ['electronics', 1, 2, .2, .25, .3], ['prism_shard', 1, 1, 0, .02, .05], ['looter_kit', 1, 1, 0, .01, .02]] },
  military: { name: 'military crate', hold: 2.0, size: 6, filler: ['light_ammo', 20], loot: [['frag_grenade', 1, 2, .45, .5, .55], ['impact_grenade', 1, 2, .2, .25, .3],
    ['tactical_grenade', 1, 2, .15, .2, .2], ['lure_grenade', 1, 1, .05, .1, .15], ['seeker_grenade', 1, 1, 0, .02, .06], ['prism_charger', 1, 2, .25, .3, .3], ['shield_recharger', 1, 1, .1, .15, .2],
    ['repair_kit', 1, 1, .02, .05, .08], ['shield_light', 1, 1, .15, .1, .05], ['shield_medium', 1, 1, .08, .15, .2], ['shield_heavy', 1, 1, 0, .03, .08], ['pulse_carbine', 1, 1, .06, .1, .15],
    ['pulse_cell', 30, 60, .4, .45, .5], ['light_ammo', 20, 48, .4, .35, .3], ['heavy_ammo', 10, 25, .1, .15, .2], ['medkit', 1, 1, .12, .15, .18],
    ['field_kit', 1, 1, .02, .04, .06], ['combat_kit', 1, 1, 0, .01, .025], ['raider_kit', 1, 1, 0, 0, .01],
    // (v0.15) the new guns and grenades
    ['ranger_rifle', 1, 1, .05, .08, .1], ['scattergun', 1, 1, .04, .07, .09], ['breacher', 1, 1, 0, .02, .05], ['explosive_rounds', 3, 8, .02, .06, .1],
    ['medium_ammo', 20, 40, .2, .25, .3], ['sticky_grenade', 1, 2, .1, .15, .2], ['cluster_grenade', 1, 1, .05, .1, .15]] },
};
const ZONE_COLUMN = { outer: 3, yellow: 4, red: 5 };
// what a container holds, rolled with a seeded random function the first time it is searched
export function rollContainer(type, zone, rnd) {
  const def = CONTAINERS[type], k = ZONE_COLUMN[zone] || 3, out = [];
  for (const e of def.loot) if (rnd() < e[k]) out.push({ id: e[0], n: e[1] + Math.floor(rnd() * (e[2] - e[1] + 1)) });
  if (!out.length && def.filler && rnd() < 0.6) out.push({ id: def.filler[0], n: def.filler[1] });   // rarely quite empty
  return out;
}
