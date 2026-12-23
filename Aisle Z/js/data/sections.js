// Store sections (design 7.5.3). `floor` = base weight when a main-floor shelf run picks its section (0 = never on
// the main floor, the section lives in its own room or fixture). `color` is the aisle sign and label base colour.
export const SECTIONS = {
  pantry:     { cs: 'Trvanlivé', en: 'Pantry', color: '#c8742c', floor: 3 },
  dairy:      { cs: 'Chlazené', en: 'Dairy & Fridge', color: '#2f7fc1', floor: 0 },
  drinks:     { cs: 'Nápoje', en: 'Drinks', color: '#1a9e94', floor: 0, floorIfNoRoom: 'D', floorW: 2 },
  spirits:    { cs: 'Lihoviny', en: 'Spirits', color: '#7a3b8f', floor: 0 },
  frozen:     { cs: 'Mražené', en: 'Frozen', color: '#4aa8d8', floor: 0 },
  bakery:     { cs: 'Pečivo', en: 'Bakery', color: '#c9922e', floor: 0, floorIfNoRoom: 'B', floorW: 1.2 },
  produce:    { cs: 'Ovoce a zelenina', en: 'Produce', color: '#5e9e3a', floor: 0 },
  snacks:     { cs: 'Sladkosti', en: 'Snacks', color: '#e0533d', floor: 2 },
  household:  { cs: 'Domácnost', en: 'Household', color: '#3c78a8', floor: 2 },
  hygiene:    { cs: 'Drogerie', en: 'Hygiene', color: '#9c6fc2', floor: 1.6 },
  pharmacy:   { cs: 'Lékárna', en: 'Pharmacy', color: '#2e9e6f', floor: 0.8 },
  cooking:    { cs: 'Vaření', en: 'Cooking', color: '#b5462f', floor: 1.6 },
  hardware:   { cs: 'Kutilství', en: 'Hardware', color: '#ef7d1a', floor: 1.2 },
  weapons:    { cs: 'Nářadí a zbraně', en: 'Tools & Weapons', color: '#8a1f1f', floor: 0 },
  tech:       { cs: 'Technika', en: 'Technology', color: '#2b3a9f', floor: 1.2 },
  sport:      { cs: 'Sport a outdoor', en: 'Sport & Outdoor', color: '#2a8f4a', floor: 1 },
  toys:       { cs: 'Hračky a hry', en: 'Toys & Games', color: '#e94e9a', floor: 1 },
  garden:     { cs: 'Zahrada', en: 'Garden', color: '#4f8a2b', floor: 0.8 },
  auto:       { cs: 'Autodoplňky', en: 'Auto', color: '#5a5f66', floor: 0.6 },
  stationery: { cs: 'Papírnictví', en: 'Stationery', color: '#3f63c9', floor: 0.8 },
  textile:    { cs: 'Textil', en: 'Textile', color: '#a8596e', floor: 0.7 },
  pet:        { cs: 'Zvířata', en: 'Pet', color: '#a0703a', floor: 0.8 },
  baby:       { cs: 'Dětské', en: 'Baby', color: '#6fa8d0', floor: 0.6 },
  seasonal:   { cs: 'Sezóna', en: 'Seasonal', color: '#c4302b', floor: 0.6 },
  backstock:  { cs: 'Sklad', en: 'Backstock', color: '#6b6b6b', floor: 0 },
  crafted:    { cs: 'Vyrobené', en: 'Home-made', color: '#8a6a3a', floor: 0 },      // from the workbench, never on a shelf
};

// moods (design 7.1): multipliers on section weights
export const MOODS = {
  normal:  { cs: 'Běžný den', en: 'Normal day', mul: {} },
  friday:  { cs: 'Pátek večer', en: 'Friday evening', mul: { drinks: 2, spirits: 2, snacks: 1.5 } },
  morning: { cs: 'Ráno', en: 'Morning', mul: { bakery: 2, dairy: 1.5 } },
  winter:  { cs: 'Zima', en: 'Winter', mul: { pantry: 1.5, frozen: 1.5, cooking: 1.3 } },
};
