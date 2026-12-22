// Items that have a real model (design 27). Pure data: the generator uses the real size and the display tray, the host
// uses the reaction, the 3D side finds the meshes in models/<section>.glb (nodes "<node>" = detailed, "<node>.shelf" =
// simple version for the shelf, "<node>.open" = after its reaction).
//   m      node name in the section's file; missing = the item's id. Items that differ only by their label share a node
//   d      real size [w, h, d] in metres, h up, label towards +z
//   tray   stands in an open cardboard display box on shelves: most columns, rows, layers; ori = pile.js orientation
//   react  { kind, speed: m/s of the hit that sets it off, d: size afterwards, mass: kg afterwards (missing = no change) }
//          kinds: pop (bag), glass, dent (cans), dust (paper bags), splat (eggs, tomato), splash (drink cartons)
// A gentle drop from the hands lands at about 5.5 m/s, a throw at 8 or more.
export const MODELS = {
  chips: { d: [0.2, 0.3, 0.09], react: { kind: 'pop', speed: 6.5, d: [0.2, 0.27, 0.05], mass: 0.02 } },
  pretzel_sticks: { d: [0.12, 0.2, 0.035] },
  chocolate: { d: [0.078, 0.165, 0.011], tray: { cols: 4, rows: 4, layers: 1, ori: 0 } },
  chewing_gum: { d: [0.078, 0.052, 0.014], tray: { cols: 4, rows: 4, layers: 1, ori: 0 } },
  gummy_bears: { d: [0.14, 0.2, 0.04] },
  lollipop: { d: [0.033, 0.12, 0.033], tray: { cols: 6, rows: 3, layers: 1, ori: 0 } },
  peanuts: { d: [0.12, 0.18, 0.05] },
  popcorn: { d: [0.13, 0.18, 0.06] },
  crackers: { d: [0.2, 0.054, 0.054] },
  wafer: { d: [0.15, 0.045, 0.016], tray: { cols: 2, rows: 4, layers: 4, ori: 2 } },
};

// food and drinks: node | w h d in mm | the items that use it (none = the item with the node's name)
//                  [| reaction, its speed, w h d afterwards, kg afterwards]
const TRAY = { sachet: { cols: 3, rows: 4, layers: 1, ori: 0 } };
const FOOD = `
can|75 110 75|beans_can goulash_can sausage_can peas_can corn_can compote_can|dent 7 76 107 70
tin|85 42 85|tuna_can
spaghetti|75 280 35|
paperbag|100 165 70|flour sugar salt breadcrumbs|dust 6 110 130 85 0.1
pouch|130 200 60|rice lentils oatmeal
bottle|78 280 78|oil vinegar
squeeze|65 200 44|ketchup honey
tube|60 180 46|mayo
jar|74 95 74|jam mustard
bigjar|82 130 82|peanut_butter instant_coffee
sachet|120 160 14|soup_sachet paprika
cup|98 108 104|noodles
cereal|191 301.2 65|
cocoa|96 146.2 50|
tea|136 76.2 65|
roll|240 55 55|biscuits
milk|72 235 72||splash 6.5 90 200 80 0.05
half|66 165 66|kefir|splash 6.5 80 140 74 0.04
cream|54 125 54||splash 6.5 66 108 60 0.03
yoghurt|70 80 76|yoghurt sour_cream
hummus|115 50 115|
margarine|145 65 100|
cheese|127 75 45|
butter|107 65 40|butter tvaroh
slices|140 200 15|cheese_slices ham_slices
eggs|245 70 107||splat 4.5 245 80 150 0.3
salami|262 60 50|
vacuum|170 200 30|parky
pate|74 30 74|
ham|200 100 105|cooked_ham
salad|170 71 130|ready_salad
pet2|100 333 100|cola
pet15|88 315 88|lemonade water sparkling_water iced_tea
juice|75 235 75|orange_juice apple_juice|splash 6.5 90 200 82 0.05
slimcan|53 135 53|energy_drink cold_coffee|dent 7 54 131 49
dcan|66 168 66|cider|dent 7 67 163 61
beer|68 245 68|lager dark_beer nealko|glass 6 68 125 68 0.2
wine|75 310 75|red_wine white_wine|glass 6 75 145 75 0.3
sekt|88 315 88|sparkling_wine|glass 6 88 190 88 0.4
beercrate|400 270 300|beer_crate
waterpack|265 315 177|water_pack
colapack|201 333 201|cola_pack
juicepack|228 235 153|juice_pack
spirit|78 288 78|rum vodka gin|glass 6 78 140 78 0.3
square|80 262 80|whisky slivovice|glass 6 80 125 80 0.3
herbal|86 280 86|herbal_liqueur bitter_liqueur|glass 6 84 170 84 0.35
brandy|100 247 100||glass 6 96 158 96 0.35
icetub|165 110 110|ice_cream_tub
bar|170 60 25|ice_cream_bar
pizza|290 290 32|frozen_pizza
bag|190 240 55|frozen_peas frozen_veg
bigbag|220 300 70|frozen_fries frozen_dumplings
smallbag|160 200 50|frozen_berries
fish|201 126.2 45|fish_fingers
schnitzel|241 171.2 48|frozen_schnitzel
spinach|151 106.2 38|frozen_spinach
ice|220 340 100|ice_bag
bread|300 105 155|
toast|265 100 98|toast_bread
rohlik|200 38 60|
baguette|420 46 62|
croissant|150 48 85|
bagel|110 36 110|
hot_dog|184 52 68|
pretzel|160 30 135|
cake_slice|102 88 57|
donut|98 52 98|
buchta|110 55 100|
apple|79 84 79|
orange|84 81 84|
lemon|58 78 58|
banana|195 65 36|
potatoes|210 330 105|
onion|74 86 74|
carrot|180 36 36|
tomato|72 60 72||splat 6 120 26 120 0.08
cucumber|300 46 42|
pepper|84 107 84|
cabbage|190 175 190|
garlic|54 56 54|
lettuce|205 165 205|
grapes|185 85 110|
pear|72 114 72|`;
const metres = a => a.map(v => +(v / 1000).toFixed(5));
for (const row of FOOD.trim().split('\n')) {
  const [node, size, ids, rx] = row.split('|'), r = rx ? rx.split(' ') : null;
  for (const id of (ids || node).trim().split(' ')) {
    const e = MODELS[id] = { d: metres(size.split(' ').map(Number)) };
    if (id !== node) e.m = node;
    if (TRAY[node]) e.tray = TRAY[node];
    if (r) { e.react = { kind: r[0], speed: +r[1], d: metres(r.slice(2, 5).map(Number)) }; if (r[5]) e.react.mass = +r[5]; }
  }
}
// sections whose models exist: models/<name>.glb is loaded only when a shop has one of its items
export const MODEL_SECTIONS = ['snacks', 'pantry', 'dairy', 'drinks', 'spirits', 'frozen', 'bakery', 'produce'];

export const modelOf = it => MODELS[it.id] || null;
export const reactOf = it => MODELS[it.id]?.react || null;
// kg of one carried or lying piece; st = 1 after its reaction (an empty bag weighs almost nothing)
export const massOf = (it, st = 0) => (st && MODELS[it.id]?.react?.mass) || it.mass;
