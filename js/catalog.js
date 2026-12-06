// Test range catalogue (Part 1). Yields are real-world TNT equivalents (kg of TNT).
// kind: firework | he | fuel | nuclear. Fireworks have a 'fw' type for their own behaviour.
export const CATALOG = [
  { group: 'Fireworks', items: [
    { id: 'fountain', name: 'Ground fountain', kind: 'firework', fw: 'fountain', yieldKg: 0.05, note: '6 s spray of gold sparks' },
    { id: 'bottle', name: 'Bottle rocket', kind: 'firework', fw: 'rocket', yieldKg: 0.004, note: 'Whistles up, pops at ~60 m' },
    { id: 'shell3', name: '3-inch aerial shell', kind: 'firework', fw: 'peony', yieldKg: 0.08, burstHeight: 100, note: 'Coloured peony at ~100 m' },
    { id: 'shell6', name: '6-inch willow shell', kind: 'firework', fw: 'willow', yieldKg: 0.35, burstHeight: 190, note: 'Gold willow, long trails' },
    { id: 'crackle', name: 'Crackling cake', kind: 'firework', fw: 'cake', yieldKg: 0.3, note: '12 shots with crackle' },
  ]},
  { group: 'Conventional', items: [
    { id: 'm80', name: 'Flash-powder salute', kind: 'he', yieldKg: 0.006, note: 'Loud bang, tiny puff' },
    { id: 'dynamite', name: 'Dynamite stick', kind: 'he', yieldKg: 0.25, note: '190 g nitroglycerin dynamite' },
    { id: 'c4', name: 'C4 block (M112)', kind: 'he', yieldKg: 0.76, note: '0.57 kg C4, RE factor 1.34' },
    { id: 'charge10', name: 'Demolition charge', kind: 'he', yieldKg: 10, frag: false, note: '10 kg TNT on the sand' },
    { id: 'barrel', name: 'Fuel barrel', kind: 'fuel', yieldKg: 30, fuelKg: 160, note: '200 L of fuel, burst and ignited' },
    { id: 'bomb500', name: '500 lb bomb', kind: 'he', yieldKg: 100, frag: true, note: '~90 kg filler, steel case' },
    { id: 'bomb2000', name: '2000 lb bomb', kind: 'he', yieldKg: 450, frag: true, note: '~430 kg filler, steel case' },
    { id: 'tanker', name: 'Fuel tanker', kind: 'fuel', yieldKg: 2000, fuelKg: 20000, note: '25,000 L road tanker' },
    { id: 'moab', name: 'Heavy air-blast bomb', kind: 'he', yieldKg: 11000, frag: true, note: '11 t TNT equivalent' },
    { id: 'anfo', name: 'ANFO stack (Minor Scale)', kind: 'he', yieldKg: 4e6, note: '4,800 t ANFO, ~4 kt TNT (1985 test)' },
  ]},
  // Rockets fly from their rail (thrust, drag in thinning air, gravity) and the payload explodes on impact.
  // rocket: accel (m/s2 thrust), burn (s), drag (1/m, quadratic), len (m), r (body radius, m), elev (default degrees), glow (cd of the motor)
  { group: 'Rockets', items: [
    { id: 'rmodel', name: 'Model rocket', kind: 'rocket', yieldKg: 0.05, payload: { kind: 'he', yieldKg: 0.05 },
      rocket: { accel: 45, burn: 1.6, drag: 0.0025, len: 0.6, r: 0.02, elev: 85, glow: 2e4 }, note: 'Black-powder motor, 50 g bang charge' },
    { id: 'rhobby', name: 'High-power rocket', kind: 'rocket', yieldKg: 1, payload: { kind: 'he', yieldKg: 1 },
      rocket: { accel: 80, burn: 2.6, drag: 0.0006, len: 1.6, r: 0.05, elev: 70, glow: 1.5e5 }, note: 'Composite motor, 1 kg charge' },
    { id: 'rtac', name: 'Artillery rocket', kind: 'rocket', yieldKg: 20, payload: { kind: 'he', yieldKg: 20 },
      rocket: { accel: 300, burn: 2.0, drag: 0.00004, len: 2.9, r: 0.061, elev: 35, glow: 8e5 }, note: '122 mm class, 20 kg warhead' },
    { id: 'rheavy', name: 'Heavy rocket', kind: 'rocket', yieldKg: 250, payload: { kind: 'he', yieldKg: 250 },
      rocket: { accel: 120, burn: 6, drag: 0.00002, len: 7.6, r: 0.15, elev: 40, glow: 4e6 }, note: '300 mm class, 250 kg warhead' },
    { id: 'rbm', name: 'Ballistic missile', kind: 'rocket', yieldKg: 1000, payload: { kind: 'he', yieldKg: 1000 },
      rocket: { accel: 35, burn: 35, drag: 0.000005, len: 11, r: 0.44, elev: 75, glow: 3e7 }, note: 'Liquid-fuel, 1 t warhead, ~75 km' },
    { id: 'rnuke', name: 'Nuclear missile', kind: 'rocket', yieldKg: 150e6, payload: { kind: 'nuclear', yieldKg: 150e6 },
      rocket: { accel: 35, burn: 35, drag: 0.000005, len: 11, r: 0.44, elev: 75, glow: 3e7 }, note: '150 kt warhead, ~75 km' },
  ]},
  { group: 'Nuclear', items: [
    { id: 'n20t', name: 'Recoilless nuke', kind: 'nuclear', yieldKg: 2e4, note: '20 t, smallest fielded class' },
    { id: 'n1kt', name: 'Tactical, 1 kt', kind: 'nuclear', yieldKg: 1e6, note: '1 kiloton surface burst' },
    { id: 'n15kt', name: 'Hiroshima-class', kind: 'nuclear', yieldKg: 15e6, note: '15 kt' },
    { id: 'n21kt', name: 'Trinity-class', kind: 'nuclear', yieldKg: 21e6, note: '21 kt, first test (1945)' },
    { id: 'n1mt', name: 'Strategic, 1 Mt', kind: 'nuclear', yieldKg: 1e9, note: '1 megaton surface burst' },
    { id: 'n15mt', name: 'Castle Bravo-class', kind: 'nuclear', yieldKg: 15e9, note: '15 Mt (1954)' },
    { id: 'n50mt', name: 'Tsar Bomba-class', kind: 'nuclear', yieldKg: 50e9, note: '50 Mt, largest ever (1961)' },
  ]},
];

export const ALL_ITEMS = CATALOG.flatMap(g => g.items);
// What actually explodes: a rocket's payload, or the item itself
export function blastItem(item) {
  return item.kind === 'rocket' ? { id: item.id + '-payload', name: item.name, ...item.payload } : item;
}
export function itemById(id) { return ALL_ITEMS.find(i => i.id === id); }
