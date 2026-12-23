// Items that have a real model (design 27). Pure data: the generator uses the real size and the display tray, the host
// uses the reaction, the 3D side finds the meshes in models/<section>.glb (nodes "<node>" = detailed, "<node>.shelf" =
// simple version for the shelf, "<node>.open" = after its reaction).
//   m      node name in the section's file; missing = the item's id. Items that differ only by their label share a node
//   d      real size [w, h, d] in metres, h up, label towards +z
//   tray   stands in an open cardboard display box on shelves: most columns, rows, layers; ori = pile.js orientation
//   react  { kind, speed: m/s of the hit that sets it off, d: size afterwards, mass: kg afterwards (missing = no change) }
//          kinds: pop (bag), glass, dent (cans), dust (paper bags), splat (eggs, tomato), splash (drink cartons)
//   bare   { d: size, left: [...] } for items sold in real packaging: node "<node>.bare" is the product without it,
//          left = what stays behind (LEFTOVERS). Used by the unpacking in the loadout and in fights (design 27.9)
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

// everything else: node | w h d in mm | the items that use it (none = the item with the node's name)
//                  [| reaction, its speed, w h d afterwards, kg afterwards] [| w h d without the packaging, leftovers]
const T = (cols, rows, layers) => ({ cols, rows, layers, ori: 0 });
const TRAY = { sachet: T(3, 4, 1), toothpaste: T(2, 4, 3), toothbrush: T(4, 5, 1), razor: T(3, 5, 1), soap: T(4, 4, 2), handtube: T(5, 4, 1), matches: T(6, 4, 4), sponge: T(3, 4, 2), polish: T(4, 3, 3),
  pills: T(3, 6, 2), plasters: T(5, 5, 1), drops: T(5, 5, 1), bandage: T(5, 4, 1), vitamin: T(6, 4, 1), thermometer: T(2, 5, 3),
  nails_box: T(3, 4, 3), screws: T(3, 4, 3),
  batteries: T(4, 6, 1), usb_stick: T(4, 6, 1), screen_protector: T(4, 6, 1), phone_case: T(4, 6, 1), playing_cards: T(5, 4, 2), seed_packets: T(4, 7, 1), easter_eggs: T(3, 4, 1), stapler: T(2, 4, 2), rubber_ball: T(5, 4, 1), sticky_notes: T(4, 3, 2) };
const ROWS = `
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
pear|72 114 72|
tp|210 195 210|toilet_paper
towels|230 225 116|paper_towels
dish|72 215 46|dish_soap
jug|190 285 98|detergent
binroll|210 54 54|bin_bags
sponge|95 65 32|||95 65 32 card
floor|90 285 58|floor_cleaner
spray|101 250 58|window_cleaner
foil|311 47.2 46|||300 38 40 card
cling|311 47.2 46|cling_film||300 38 40 card
candles|128 158 24|||126 158 21 card
matches|53 36 14|
bulbs|122 113.2 62|light_bulbs||118 110 60 card
polish|72 26 72|shoe_polish
bleach|90 250 90|
shampoo|72 205 42|
shower|80 190 42|shower_gel
toothpaste|191 43.2 36|||176 46 34 card
toothbrush|62 225 23|||15 190 21 card blister
aerosol|46 155 46|deodorant|dent 7 47 150 44
razor|100 145 19|razor_blades||42 92 15 card blister
pads|180 100 78|sanitary_pads
soap|93 61.2 34|||84 53 29 card
handtube|48 145 36|hand_cream
tissues|221 86 115|
wipes|190 105 62|wet_wipes
buds|78 84 78|cotton_buds
bandage|53 99.2 52|bandage_roll||48 94 50 card
plasters|73 99.2 20|||78 82 6 card
pills|106 61.2 20|painkillers cold_tablets||96 52 8 card
pump|42 145 42|antiseptic
drops|67 91.2 22|cough_drops||58 82 11 card
vitamin|32 110 32|vitamin_c
thermometer|151 43.2 22|||128 20 12 card
axe|176 700 28|
fire_axe|264 906 34|
machete|80 634 28|
crowbar|119 754 24|
sledgehammer|180 900 68|
hunting_knife|52 300 24|
golf_club|104 952 92|
shiv|30 220 21|
nails_box|121 71.2 80|||46 107 46 card
screws|121 71.2 80|||46 71 46 card
adhesive_tape|105 150 27|||101 101 25 card
duct_tape|111 111 50|||111 111 49 card
hammer|127 326 34|
saw|126 552 27|
screwdriver|80 260 33|||31 220 31 card
ruler|35 300 3|
garden_hose|376 388 104|
rope|152 280 80|
cable_ties|90 230 14|||30 200 13 card
padlock|95 150 28|||53 90 24 card blister
plank|100 1200 25|
paint_can|174 190 180|
wire|148 148 31|
cordless_drill|341 291.2 130|||278 192 64 card
impact_driver|301 261.2 120|||188 192 64 card
circular_saw|431 301.2 280|||310 236 150 card
angle_grinder|401 181.2 220|||346 100 200 card
jigsaw|361 281.2 120|||236 236 80 card
orbital_sander|281 241.2 170|||236 142 126 card
leaf_blower|721 281.2 250|||690 218 92 card
power_tool_set|601 421.2 260|||560 410 180 card
tool_bag|444 318 240|
bench_vise|302 216 192|
baseball_bat|66 850 66|
football|220 220 220|
skipping_rope|110 230 36|||80 194 34 card
frisbee|270 32 270|
bike_pump|120 450 48|
bike_lock|164 250 34|||164 250 38 card
sleeping_bag|446 246 232|
tent|596 190 160|
fishing_rod|78 1400 60|
camping_stove|321 121.2 290|||300 96 276 card
frying_pan|270 480 50|
pot|300 166 232|
pressure_cooker|412 196 236|
kitchen_knife|48 300 20|
cutting_board|240 400 18|
mug|118 84.5 92|
baking_tray|408 306 33|
cutlery_set|301 241.2 45|||130 216 9 card
plates|276 86.2 275|||260 65 260 card
corkscrew|95 215 35|||89 163 36 card blister
can_opener|90 240 47|||54 172 41 card
kettle|241 261.2 200|||200 222 156 card
toaster|331 221.2 200|||312 186 176 card
hand_mixer|241 251.2 120|||178 231 78 card
blender|241 411.2 210|||210 380 160 card
microwave|541 341.2 430|||482 280 381 card
air_fryer|361 391.2 360|||264 314 336 card
electric_grill|401 191.2 340|||312 107 314 card
rice_cooker|301 301.2 300|||270 262 248 card
coffee_grinder|131 221.2 130|||92 200 94 card
induction_hob|341 401.2 75|||300 43 360 card
baking_dish|346 64.3 218||glass 6 200 60 212 0.6
preserving_jar|92 149 92||glass 6 86 74 86 0.2
glass_set|241 126.2 165||glass 6.5 236 124 162|214 108 141 card
radio|261 191.2 100|||224 180 84 card
torch|48 200 48|
batteries|90 150 17.2|||60 50.5 14 card blister
phone_cable|95 200 19.6|||64 138 12 card blister
extension_cord|201 246.2 75|||178 236 66 card
lantern|151 266.2 150|||120 248 124 card
alarm_clock|116 136.2 75|||100 122 40 card
wall_clock|316 316.2 50|||300 300 36 card
headphones|201 226.2 95|||174 186 68 card
usb_stick|90 130 11.6|||19 57 8.4 card blister
power_bank|86 166.2 30|||70 146 15.4 card
smart_speaker|131 141.2 130|||102 103 102 card
portable_speaker|216 96.2 95|||192 83 74 card
game_controller|191 171.2 75|||158 112 56 card
router|271 216.2 80|||220 182 150 card
led_strip|130 185 18.6|||118 126 18 card blister
action_camera|111 151.2 60|||62 56 33 card
calculator|110 190 17.2|||78 150 14.4 card blister
phone|91 171.2 50|||75 158 11 card
tablet|201 276.2 45|||180 250 9 card
laptop|401 291.2 75|||360 240 322 card
smartwatch|91 141.2 70|||42 70 78 card
monitor|641 441.2 160|||540 414 166 card
television|961 621.2 150|||890 560 224 card
phone_case|95 195 14|||78 162 12 card
screen_protector|95 175 3|||72 152 1.6 card
plush_bear|210 296 170|
playing_cards|65 93.2 21|||62 90 16.5 card
board_game|401 281.2 60|
toy_car|201 111.2 90|||165 62 74 card
water_pistol|203 176 48|
kite|122 550 30|||400 548 28 card
puzzle|351 261.2 55|
blocks|351 261.2 100|||128 141 96 card
watering_can|442 306 186|
garden_gloves|178 270 49|
fertilizer|340 500 130|
shovel|184 1100 40|
rake|88 1500 380|
flower_pots|174 216 174|
seed_packets|90 140 5|
bird_seed|160 250 70|
car_battery|290 190 176|
jump_cables|254 300 88|
car_wax|100 40 100|
engine_oil|194 292 110|
tyre_pump|231 211.2 130|||200 180 106 card
reflective_vest|240 300 32|
warning_triangle|420 392 84|
pens|90 200 13|||48 147 11 card
notebook|210 297 7|
scissors|95 245 15|||78 204 14 card
stapler|171 76.2 55|||150 50 34 card
markers|121 166.2 24|||106 137 19 card
sticky_notes|78 65 78|
envelopes|229 163.6 29|
socks|166 270 49|
gloves|178 270 49|
rain_jacket|240 330 55|
towels|300 175 213|
blanket|431 179 333|
woolly_hat|224 250 142|
dog_food|100 122 100||dent 7 101 118 94
cat_litter|360 500 150|
dog_leash|92 290 28|
pet_bowl|198 55 198|
rubber_ball|70 70 70|
nappies|380 270 196|
baby_wipes|190 105 62|
baby_food|62 80 62||glass 6 62 48 62 0.1
baby_bottle|63 176 63|
baby_powder|70 143 52|
xmas_lights|211 241.2 65|||202 215 40 card
baubles|250 190 70|||182 66 118 card
easter_eggs|115 130 58|
pumpkin|276 246 276|
wrapping_paper|700 52 52|`;
const metres = a => a.map(v => +(v / 1000).toFixed(5));
for (const row of ROWS.trim().split('\n')) {
  const [node, size, ids, rx, bare] = row.split('|'), r = rx ? rx.split(' ') : null, b = bare ? bare.split(' ') : null;
  for (const id of (ids || node).trim().split(' ')) {
    const e = MODELS[id] = { d: metres(size.split(' ').map(Number)) };
    if (id !== node) e.m = node;
    if (TRAY[node]) e.tray = TRAY[node];
    if (r) { e.react = { kind: r[0], speed: +r[1], d: metres(r.slice(2, 5).map(Number)) }; if (r[5]) e.react.mass = +r[5]; }
    if (b) e.bare = { d: metres(b.slice(0, 3).map(Number)), left: b.slice(3) };
  }
}
// sections whose models exist: models/<name>.glb is loaded only when a shop has one of its items
export const MODEL_SECTIONS = ['snacks', 'pantry', 'dairy', 'drinks', 'spirits', 'frozen', 'bakery', 'produce', 'household', 'hygiene', 'pharmacy', 'weapons', 'hardware', 'sport', 'cooking', 'tech', 'toys', 'garden', 'auto', 'stationery', 'textile', 'pet', 'baby', 'seasonal', 'crafted'];
// cordless tools: the node without packaging has no battery in it; "battery" (hardware) fits all of them, ".burnt" is the
// tool with a dead motor and ".part1" to ".part3" are the pieces it falls into (design 27.12, used from slice 2 on)
export const CORDLESS = ['cordless_drill', 'impact_driver', 'circular_saw', 'angle_grinder', 'jigsaw', 'orbital_sander', 'leaf_blower'];
// what stays behind after unpacking (models/packing.glb, printed with the label of the item it came from)
export const LEFTOVERS = { card: { d: [0.15, 0.2, 0.012] }, blister: { d: [0.07, 0.18, 0.024] } };

export const modelOf = it => MODELS[it.id] || null;
export const reactOf = it => MODELS[it.id]?.react || null;
// the thing without its packaging {d, left: what stays behind}, null = it is not sold in any
export const bareOf = it => MODELS[it.id]?.bare || null;
// kg of one carried or lying piece; st = 1 after its reaction (an empty bag weighs almost nothing), 2 = unpacked
export const massOf = (it, st = 0) => (st === 1 && MODELS[it.id]?.react?.mass) || it.mass;
