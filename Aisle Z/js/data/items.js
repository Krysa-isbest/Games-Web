// Item catalog (design 5.1 + 7.5.3). One line per item:
//   id | name cs | name en | price Kč | mass kg | length m | material | shape (shapes.js) | weight | flags
// weight: 1 rare-ish, 2 normal, 4 staple (7.5.2). Flags (letters, any order):
//   r rare (left in 10% of shops)  t two-handed  c cutting  g glass, breakable (5.3)  m melee category
//   f food  x heal  k roller grill only (hot dog)  n the till does not buy it
// Materials (9.2): wood steel scrap plastic rubber glass cloth electronics organic chemicals.
// Items heavier than 12 kg are not pickable (design 4: push/drag only, not built yet).
import { SHAPES } from './shapes.js';

const DATA = {
  pantry: `
beans_can|Fazole v plechovce|Canned beans|29|0.42|0.11|steel|can|2|f
goulash_can|Guláš v konzervě|Canned goulash|79|0.4|0.11|steel|can|4|f
sausage_can|Párky v plechovce|Canned sausages|45|0.4|0.11|steel|can|2|f
peas_can|Sterilovaný hrášek|Canned peas|25|0.4|0.11|steel|can|2|f
corn_can|Sterilovaná kukuřice|Canned sweetcorn|27|0.34|0.11|steel|can|2|f
tuna_can|Tuňák v oleji|Canned tuna|49|0.16|0.09|steel|tin|2|f
compote_can|Ovocný kompot|Canned fruit compote|39|0.5|0.11|steel|can|2|f
spaghetti|Špagety|Spaghetti|32|0.5|0.3|organic|box|2|f
rice|Rýže|Rice|39|1|0.2|organic|sack|2|f
lentils|Čočka|Lentils|35|0.5|0.17|organic|sack|2|f
flour|Mouka hladká|Flour|19|1|0.22|organic|sack|4|f
sugar|Cukr krystal|Sugar|25|1|0.18|organic|sack|2|f
salt|Sůl|Salt|9|1|0.16|organic|sack|2|f
oil|Slunečnicový olej|Cooking oil|49|0.95|0.3|plastic|pet|2|f
vinegar|Ocet|Vinegar|15|1|0.28|plastic|pet|2|f
ketchup|Kečup|Ketchup|39|0.5|0.2|plastic|pet|2|f
mustard|Hořčice|Mustard|19|0.2|0.12|plastic|pjar|2|f
mayo|Majonéza|Mayonnaise|35|0.25|0.18|plastic|tube|2|f
soup_sachet|Instantní polévka|Instant soup sachet|12|0.07|0.16|plastic|flat|2|f
noodles|Instantní nudle|Instant noodles|15|0.07|0.12|plastic|tub|2|f
cereal|Cereálie|Cereal|69|0.5|0.3|organic|box|2|f
oatmeal|Ovesné vločky|Oatmeal|25|0.5|0.2|organic|sack|2|f
honey|Med|Honey|119|0.5|0.15|plastic|pet|1|f
jam|Džem|Jam|45|0.34|0.1|plastic|pjar|2|f
peanut_butter|Arašídové máslo|Peanut butter|69|0.35|0.12|plastic|pjar|2|f
paprika|Paprika sladká|Paprika spice|19|0.1|0.12|plastic|flat|2|f
breadcrumbs|Strouhanka|Breadcrumbs|15|0.5|0.2|organic|sack|2|f
cocoa|Kakao|Cocoa powder|49|0.15|0.14|organic|box|2|f
instant_coffee|Instantní káva|Instant coffee|129|0.2|0.14|plastic|pjar|2|f
tea|Čaj sáčkový|Tea bags|39|0.04|0.13|organic|sbox|2|f
biscuits|Sušenky|Biscuits|25|0.2|0.2|organic|roll|2|f`,
  dairy: `
milk|Mléko 1 l|Milk 1 l|25|1.03|0.2|organic|carton|4|f
kefir|Kefír|Kefir|22|0.5|0.17|organic|carton|2|f
yoghurt|Jogurt|Yoghurt|15|0.15|0.08|plastic|tub|2|f
cheese|Sýr eidam 250 g|Cheese 250 g|49|0.25|0.12|organic|sbox|2|f
cheese_slices|Plátkový sýr|Sliced cheese|39|0.1|0.14|organic|tray|2|f
butter|Máslo|Butter|59|0.25|0.11|organic|sbox|2|f
eggs|Vejce 10 ks|Eggs (10 pack)|49|0.65|0.25|organic|tray|2|f
cream|Smetana ke šlehání|Cream|29|0.25|0.12|organic|carton|2|f
tvaroh|Tvaroh|Cottage cheese (tvaroh)|25|0.25|0.11|organic|sbox|2|f
ham_slices|Šunka plátky|Sliced ham|45|0.1|0.16|organic|tray|2|f
salami|Salám|Salami|59|0.3|0.25|organic|veg|2|f
parky|Párky|Vacuum sausages (párky)|49|0.4|0.2|organic|tray|2|f
pate|Paštika|Liver pâté|19|0.12|0.09|steel|tin|2|f
hummus|Hummus|Hummus|45|0.2|0.11|plastic|tub|2|f
cooked_ham|Vařená šunka|Cooked ham|89|0.5|0.2|organic|loaf|2|f
margarine|Margarín|Margarine|35|0.4|0.13|plastic|tub|2|f
sour_cream|Zakysaná smetana|Sour cream|19|0.2|0.09|plastic|tub|2|f
ready_salad|Hotový salát|Ready salad|55|0.3|0.14|plastic|tray|2|f`,
  drinks: `
cola|Kola 2 l|Cola 2 l|39|2.1|0.32|plastic|bigpet|4|f
lemonade|Limonáda 1,5 l|Lemonade|29|1.55|0.3|plastic|bigpet|2|f
orange_juice|Pomerančový džus|Orange juice|45|1.05|0.24|plastic|carton|2|f
apple_juice|Jablečný džus|Apple juice|42|1.05|0.24|plastic|carton|2|f
water|Neperlivá voda|Mineral water|15|1.55|0.32|plastic|bigpet|4|f
sparkling_water|Perlivá voda|Sparkling water|15|1.55|0.32|plastic|bigpet|2|f
energy_drink|Energetický nápoj|Energy drink|35|0.27|0.17|steel|dcan|2|f
iced_tea|Ledový čaj|Iced tea|29|1.55|0.3|plastic|bigpet|2|f
lager|Pivo světlé 0,5 l|Lager beer 0.5 l|25|0.85|0.25|glass|bottle|4|fg
dark_beer|Pivo tmavé 0,5 l|Dark beer 0.5 l|29|0.85|0.25|glass|bottle|2|fg
nealko|Nealkoholické pivo|Non-alcoholic beer|22|0.85|0.25|glass|bottle|2|fg
red_wine|Červené víno|Red wine|129|1.25|0.31|glass|wine|2|fg
white_wine|Bílé víno|White wine|119|1.25|0.31|glass|wine|2|fg
sparkling_wine|Sekt|Sparkling wine|149|1.6|0.31|glass|wine|2|fg
cider|Cider|Cider|39|0.53|0.17|steel|dcan|2|f
cold_coffee|Ledová káva|Cold coffee can|39|0.27|0.13|steel|dcan|2|f
beer_crate|Přepravka piva 12×0,33 l|Beer crate (12 × 0.33 l)|299|6.5|0.4|wood|crate|2|f
water_pack|Voda, balení 6×1,5 l|Water 6-pack|79|9.3|0.33|plastic|pack|2|f
cola_pack|Kola, balení 4×2 l|Cola 4-pack|149|8.4|0.33|plastic|pack|2|f
juice_pack|Džusy, balení 6×1 l|Juice 6-pack|229|6.3|0.33|plastic|pack|1|f`,
  spirits: `
rum|Tuzemský rum|Rum|219|1.15|0.29|glass|wine|2|fg
vodka|Vodka|Vodka|249|1.15|0.29|glass|wine|2|fg
gin|Gin|Gin|399|1.15|0.29|glass|wine|2|fg
whisky|Whisky|Whisky|699|1.2|0.3|glass|wine|1|fgr
herbal_liqueur|Bylinný likér|Herbal liqueur|289|1.15|0.28|glass|wine|2|fg
bitter_liqueur|Hořký likér|Bitter liqueur|259|1.15|0.28|glass|wine|2|fg
brandy|Brandy|Brandy|329|1.15|0.28|glass|wine|2|fg
slivovice|Slivovice|Plum brandy|459|1.15|0.29|glass|wine|1|fg`,
  frozen: `
ice_cream_tub|Zmrzlina 1 l|Ice cream tub|99|0.6|0.18|plastic|tub|2|f
ice_cream_bar|Nanuk|Ice cream bar|25|0.08|0.15|plastic|slim|2|f
frozen_pizza|Mražená pizza|Frozen pizza|79|0.35|0.3|organic|fbox|4|f
frozen_peas|Mražený hrášek|Frozen peas|39|0.45|0.24|plastic|bag|2|f
frozen_veg|Zeleninová směs|Frozen mixed vegetables|45|0.45|0.24|plastic|bag|2|f
fish_fingers|Rybí prsty|Fish fingers|69|0.3|0.2|organic|sbox|2|f
frozen_fries|Hranolky|Frozen fries|59|0.75|0.3|plastic|bag|2|f
frozen_dumplings|Knedlíky mražené|Frozen dumplings|49|0.6|0.26|plastic|bag|2|f
frozen_schnitzel|Kuřecí řízek mražený|Frozen chicken schnitzel|109|0.5|0.24|organic|box|2|f
frozen_berries|Lesní ovoce|Frozen berries|79|0.3|0.2|plastic|bag|2|f
frozen_spinach|Špenát|Frozen spinach|29|0.45|0.15|organic|sbox|2|f
ice_bag|Led v sáčku|Ice cube bag|39|2|0.35|plastic|bag|2|`,
  bakery: `
bread|Chléb|Bread loaf|45|0.9|0.3|organic|loaf|4|f
toast_bread|Toustový chléb|Toast bread|35|0.5|0.28|organic|loaf|2|f
rohlik|Rohlík|Roll (rohlík)|3|0.04|0.2|organic|roll|4|f
baguette|Bageta|Baguette|25|0.2|0.42|organic|stick|2|f
croissant|Croissant|Croissant|19|0.06|0.15|organic|roll|2|f
bagel|Bagel|Bagel|22|0.09|0.11|organic|tin|2|f
hot_dog|Párek v rohlíku|Hot dog|35|0.15|0.18|organic|roll|2|fk
pretzel|Preclík|Pretzel|19|0.1|0.15|organic|disc|2|f
cake_slice|Řez|Cake slice|39|0.12|0.1|organic|sbox|2|f
donut|Kobliha|Donut|15|0.07|0.1|organic|tin|2|f
buchta|Buchta|Buchta pastry|18|0.1|0.11|organic|sbox|2|f`,
  produce: `
apple|Jablko|Apple|9|0.2|0.08|organic|fruit|2|f
banana|Banán|Banana|7|0.18|0.2|organic|veg|2|f
orange|Pomeranč|Orange|10|0.22|0.085|organic|fruit|2|f
lemon|Citron|Lemon|8|0.12|0.075|organic|fruit|2|f
potatoes|Brambory 2 kg|Potatoes 2 kg|39|2|0.35|organic|sack|4|f
onion|Cibule|Onion|5|0.15|0.075|organic|fruit|2|f
carrot|Mrkev|Carrot|4|0.1|0.18|organic|veg|2|f
tomato|Rajče|Tomato|6|0.12|0.07|organic|fruit|2|f
cucumber|Okurka|Cucumber|15|0.35|0.3|organic|veg|2|f
pepper|Paprika|Pepper|12|0.18|0.09|organic|fruit|2|f
cabbage|Zelí|Cabbage|25|1.2|0.2|organic|fruit|2|f
garlic|Česnek|Garlic|9|0.05|0.05|organic|fruit|2|f
lettuce|Salát hlávkový|Lettuce|22|0.3|0.2|organic|fruit|2|f
grapes|Hroznové víno|Grapes|49|0.5|0.2|organic|tray|2|f
pear|Hruška|Pear|9|0.18|0.1|organic|fruit|2|f`,
  household: `
toilet_paper|Toaletní papír 8 rolí|Toilet paper|89|0.8|0.3|organic|tp|4|
paper_towels|Papírové utěrky|Paper towels|49|0.4|0.25|organic|tp|2|
dish_soap|Prostředek na nádobí|Dish soap|39|0.5|0.22|chemicals|pet|2|
detergent|Prací gel|Laundry detergent|199|2.2|0.3|chemicals|bigpet|2|
bin_bags|Pytle na odpad|Bin bags|29|0.3|0.2|plastic|sbox|2|
sponge|Houbička na nádobí|Sponge|12|0.02|0.1|plastic|sbox|2|
floor_cleaner|Čistič na podlahy|Floor cleaner|59|1|0.3|chemicals|pet|2|
window_cleaner|Čistič oken|Window cleaner|55|0.55|0.3|chemicals|spray|2|
foil|Alobal|Aluminium foil|39|0.2|0.32|steel|stick|2|
cling_film|Potravinová fólie|Cling film|35|0.2|0.32|plastic|stick|2|
candles|Svíčky|Candles|49|0.3|0.15|organic|sbox|2|
matches|Zápalky|Matches|9|0.02|0.06|wood|sbox|2|
light_bulbs|Žárovky|Light bulbs|79|0.1|0.12|electronics|sbox|2|
shoe_polish|Krém na boty|Shoe polish|45|0.07|0.07|chemicals|tin|2|
bleach|Bělidlo|Bleach|45|1.1|0.25|chemicals|pet|2|`,
  hygiene: `
shampoo|Šampon|Shampoo|79|0.42|0.22|plastic|pet|2|
shower_gel|Sprchový gel|Shower gel|59|0.27|0.2|plastic|pet|2|
toothpaste|Zubní pasta|Toothpaste|45|0.12|0.2|plastic|slim|2|
toothbrush|Zubní kartáček|Toothbrush|29|0.02|0.19|plastic|slim|2|
deodorant|Deodorant|Deodorant|79|0.2|0.15|steel|spray|2|
razor_blades|Žiletky|Razor blades|149|0.05|0.15|steel|blister|2|
sanitary_pads|Vložky|Sanitary pads|49|0.15|0.2|cloth|box|2|
soap|Mýdlo|Soap|19|0.1|0.09|chemicals|sbox|2|
hand_cream|Krém na ruce|Hand cream|49|0.08|0.15|plastic|tube|2|
tissues|Papírové kapesníky|Tissues|35|0.2|0.22|organic|sbox|2|
wet_wipes|Vlhčené ubrousky|Wet wipes|39|0.3|0.2|cloth|tray|2|
cotton_buds|Vatové tyčinky|Cotton buds|25|0.05|0.08|plastic|tub|2|`,
  pharmacy: `
bandage_roll|Obvaz|Bandage roll|25|0.05|0.1|cloth|sbox|2|x
plasters|Náplasti|Plasters|39|0.03|0.1|cloth|sbox|2|x
painkillers|Prášky proti bolesti|Painkillers|69|0.03|0.1|chemicals|sbox|2|x
antiseptic|Dezinfekční sprej|Antiseptic spray|89|0.15|0.15|chemicals|spray|2|x
cough_drops|Pastilky na kašel|Cough drops|59|0.04|0.08|organic|sbox|2|
vitamin_c|Vitamín C|Vitamin C tablets|79|0.1|0.1|chemicals|tube|2|
thermometer|Teploměr|Thermometer|149|0.04|0.13|electronics|slim|1|
cold_tablets|Tablety na nachlazení|Cold tablets|119|0.03|0.1|chemicals|sbox|2|`,
  cooking: `
frying_pan|Pánev|Frying pan|399|1.2|0.5|steel|pan|2|m
pot|Hrnec|Pot|349|1.5|0.3|steel|pot|2|m
kitchen_knife|Kuchyňský nůž|Kitchen knife|249|0.15|0.3|steel|blade|2|mc
cutting_board|Prkénko|Cutting board|149|0.8|0.4|wood|flat|2|m
cutlery_set|Sada příborů|Cutlery set|299|1|0.3|steel|box|2|
plates|Talíře, 6 ks (melamin)|Plates, 6 pcs|249|2|0.27|plastic|fbox|2|
mug|Smaltovaný hrnek|Enamel mug|99|0.3|0.1|steel|tub|2|
baking_tray|Plech na pečení|Baking tray|199|0.8|0.4|steel|flat|2|m
corkscrew|Vývrtka|Corkscrew|79|0.12|0.12|steel|slim|2|
can_opener|Otvírák na konzervy|Can opener|69|0.15|0.18|steel|slim|2|
kettle|Rychlovarná konvice|Electric kettle|599|1.2|0.25|electronics|appl|2|
toaster|Topinkovač|Toaster|699|1.6|0.3|electronics|appl|2|
hand_mixer|Ruční šlehač|Hand mixer|549|1.2|0.3|electronics|appl|2|
blender|Mixér|Blender|899|3.5|0.4|electronics|appl|2|
microwave|Mikrovlnná trouba|Microwave|1990|13|0.52|electronics|bigbox|2|
air_fryer|Horkovzdušná fritéza|Air fryer|1990|5.5|0.4|electronics|bigbox|2|
electric_grill|Elektrický gril|Electric grill|1490|3.5|0.45|electronics|appl|2|
pressure_cooker|Tlakový hrnec|Pressure cooker|1290|3|0.3|steel|pot|1|m
rice_cooker|Rýžovar|Rice cooker|899|2.5|0.35|electronics|appl|2|
coffee_grinder|Mlýnek na kávu|Coffee grinder|449|0.9|0.2|electronics|appl|2|
induction_hob|Indukční deska|Induction hob|1690|3|0.6|electronics|fbox|1|
baking_dish|Skleněná zapékací mísa|Glass baking dish|299|1.5|0.35|glass|tray|2|g
preserving_jar|Zavařovací sklenice|Preserving jar|29|0.35|0.15|glass|jar|2|g
glass_set|Sklenice, 6 ks|Drinking glass set|249|1.5|0.25|glass|appl|2|g`,
  snacks: `
chips|Brambůrky|Potato chips|39|0.15|0.3|plastic|bag|4|f
pretzel_sticks|Tyčinky|Pretzel sticks|25|0.1|0.2|organic|box|2|f
chocolate|Čokoláda|Chocolate bar|35|0.1|0.165|organic|slim|2|f
chewing_gum|Žvýkačky|Chewing gum|19|0.03|0.08|organic|sbox|2|f
gummy_bears|Gumoví medvídci|Gummy bears|35|0.2|0.2|organic|bag|2|f
lollipop|Lízátko|Lollipop|9|0.02|0.12|organic|tube|2|f
peanuts|Arašídy|Peanuts|35|0.2|0.18|organic|bag|2|f
popcorn|Popcorn do mikrovlnky|Popcorn|39|0.3|0.18|organic|box|2|f
crackers|Krekry|Crackers|29|0.15|0.2|organic|roll|2|f
wafer|Oplatka|Wafer bar|12|0.05|0.15|organic|slim|2|f`,
  weapons: `
axe|Sekera|Axe|899|1.6|0.7|steel|longtool|1|rmc
fire_axe|Požární sekera|Fire axe|1490|2.7|0.9|steel|longtool|1|rmct
machete|Mačeta|Machete|649|0.6|0.6|steel|blade|1|rmc
crowbar|Páčidlo|Crowbar|399|2.5|0.75|steel|bat|1|rm
sledgehammer|Perlík|Sledgehammer|999|4.5|0.9|steel|longtool|1|rmt
hunting_knife|Lovecký nůž|Hunting knife|799|0.3|0.3|steel|blade|1|rmc
golf_club|Golfová hůl|Golf club|1290|0.4|0.95|steel|bat|1|rm`,
  hardware: `
nails_box|Hřebíky|Nails box|59|0.5|0.12|steel|sbox|2|
screws|Vruty|Screws|79|0.4|0.12|steel|sbox|2|
adhesive_tape|Lepicí páska|Adhesive tape|29|0.1|0.1|plastic|tin|2|
duct_tape|Stříbrná páska|Duct tape|99|0.2|0.11|cloth|tin|2|
hammer|Kladivo|Hammer|249|0.6|0.33|steel|tool|2|m
saw|Pila|Saw|299|0.6|0.55|steel|blade|2|m
screwdriver|Šroubovák|Screwdriver|99|0.15|0.22|steel|slim|2|m
ruler|Pravítko|Ruler|20|0.02|0.3|plastic|slim|2|m
garden_hose|Zahradní hadice|Garden hose|399|2|0.45|rubber|disc|2|
rope|Lano|Rope|149|1|0.3|cloth|tub|2|
cable_ties|Stahovací pásky|Cable ties|49|0.1|0.2|plastic|blister|2|
padlock|Visací zámek|Padlock|149|0.3|0.12|steel|blister|2|
plank|Prkno|Wooden plank|129|2.5|1.2|wood|plank|2|mt
paint_can|Barva 2,5 l|Paint can|449|2.5|0.2|steel|tub|2|
wire|Drát|Wire|89|0.5|0.15|steel|tin|2|
cordless_drill|Aku vrtačka|Cordless drill|1990|2.5|0.4|electronics|appl|2|
impact_driver|Rázový utahovák|Impact driver|2490|2.2|0.35|electronics|appl|1|
circular_saw|Okružní pila|Circular saw|2990|5.5|0.45|electronics|bigbox|1|
angle_grinder|Úhlová bruska|Angle grinder|1490|3|0.4|electronics|appl|2|
jigsaw|Přímočará pila|Jigsaw|1690|3|0.38|electronics|appl|2|
orbital_sander|Vibrační bruska|Orbital sander|1290|2|0.3|electronics|appl|2|
leaf_blower|Foukač listí|Leaf blower|1990|3.5|0.7|electronics|bigbox|1|
power_tool_set|Sada aku nářadí|Boxed power tool set|7990|13.5|0.6|electronics|bigbox|1|r
tool_bag|Brašna na nářadí|Tool bag|499|1.2|0.45|cloth|bag|2|
bench_vise|Svěrák|Bench vise|1290|9|0.3|steel|appl|1|`,
  sport: `
baseball_bat|Baseballová pálka|Baseball bat|599|0.8|0.85|wood|bat|1|rm
football|Fotbalový míč|Football|399|0.43|0.22|rubber|ball|2|
skipping_rope|Švihadlo|Skipping rope|99|0.3|0.15|plastic|tub|2|
frisbee|Létající talíř|Frisbee|149|0.17|0.27|plastic|disc|2|
bike_pump|Pumpička na kolo|Bicycle pump|249|0.5|0.45|steel|tool|2|m
bike_lock|Zámek na kolo|Bike lock|349|1|0.3|steel|blister|2|m
sleeping_bag|Spací pytel|Sleeping bag|999|1.5|0.45|cloth|bigsack|2|
tent|Stan|Tent|1990|3|0.6|cloth|bigsack|1|
fishing_rod|Rybářský prut|Fishing rod|799|0.4|1.4|plastic|longtool|2|t
camping_stove|Vařič na kartuše|Camping stove|899|1.2|0.3|steel|appl|1|r`,
  toys: `
plush_bear|Plyšový medvěd|Plush bear|299|0.3|0.3|cloth|plush|2|
playing_cards|Hrací karty|Playing cards|79|0.1|0.09|organic|sbox|2|
board_game|Desková hra|Board game|899|1.2|0.4|organic|fbox|1|r
toy_car|Autíčko|Toy car|199|0.3|0.2|plastic|sbox|2|
water_pistol|Vodní pistole|Water pistol|149|0.2|0.25|plastic|tool|2|
kite|Drak|Kite|249|0.3|0.55|cloth|blister|2|
puzzle|Puzzle|Jigsaw puzzle|299|0.8|0.35|organic|fbox|2|
blocks|Stavebnice|Building blocks|699|1.2|0.35|plastic|appl|2|`,
  tech: `
radio|Rádio|Radio|599|1.2|0.25|electronics|appl|1|r
torch|Svítilna|Torch|249|0.25|0.2|steel|tube|2|m
batteries|Baterie AA|AA batteries|99|0.1|0.15|electronics|blister|4|
phone_cable|Nabíjecí kabel|Phone charger cable|199|0.08|0.2|electronics|blister|2|
extension_cord|Prodlužovací kabel|Extension cord|299|0.8|0.2|electronics|box|2|
lantern|Lucerna|Lantern|449|0.8|0.25|electronics|appl|1|r
alarm_clock|Budík|Alarm clock|249|0.3|0.12|electronics|sbox|2|
wall_clock|Nástěnné hodiny|Wall clock|349|0.6|0.3|electronics|disc|2|
headphones|Sluchátka|Headphones|799|0.3|0.22|electronics|box|2|
usb_stick|USB flash disk|USB stick|249|0.03|0.15|electronics|blister|2|
power_bank|Powerbanka|Power bank|599|0.3|0.14|electronics|device|2|
smart_speaker|Chytrý reproduktor|Smart speaker|1290|0.8|0.15|electronics|appl|2|
portable_speaker|Přenosný reproduktor|Portable speaker|999|0.6|0.2|electronics|sbox|2|
game_controller|Herní ovladač|Game controller|1490|0.4|0.2|electronics|box|2|
router|Wi-Fi router|Wi-Fi router|1190|0.6|0.25|electronics|box|2|
led_strip|LED pásek|LED light strip|399|0.2|0.2|electronics|blister|2|
action_camera|Akční kamera|Action camera|4990|0.25|0.2|electronics|blister|1|r
calculator|Kalkulačka|Calculator|199|0.15|0.16|electronics|device|2|
phone|Mobilní telefon|Phone|5990|0.3|0.17|electronics|device|1|r
tablet|Tablet|Tablet|6990|0.8|0.27|electronics|flat|1|r
laptop|Notebook|Laptop|14990|2.2|0.4|electronics|fbox|1|r
smartwatch|Chytré hodinky|Smartwatch|3990|0.14|0.14|electronics|blister|1|r
monitor|Monitor|Computer monitor|3990|5.5|0.65|electronics|tvbox|1|r
television|Televize|Television|11990|15|0.94|electronics|tvbox|1|r
phone_case|Obal na telefon|Phone case|299|0.05|0.18|plastic|blister|2|
screen_protector|Ochranné sklo|Screen protector|249|0.03|0.17|plastic|blister|2|`,
  garden: `
watering_can|Konev|Watering can|199|1|0.45|plastic|can|2|
garden_gloves|Zahradní rukavice|Garden gloves|99|0.1|0.25|cloth|blister|2|
fertilizer|Hnojivo|Fertilizer|299|5|0.5|chemicals|bigsack|2|
shovel|Rýč|Shovel|449|1.8|1.1|steel|longtool|2|mt
rake|Hrábě|Rake|349|1.2|1.5|steel|longtool|2|mt
flower_pots|Květináče|Flower pots|99|0.5|0.2|plastic|pot|2|
seed_packets|Semínka|Seed packets|29|0.01|0.14|organic|blister|2|
bird_seed|Krmení pro ptáky|Bird seed|89|1|0.25|organic|sack|2|`,
  auto: `
car_battery|Autobaterie|Car battery|2490|14|0.3|chemicals|appl|1|
jump_cables|Startovací kabely|Jump cables|449|1.5|0.35|steel|bag|2|
car_wax|Autovosk|Car wax|249|0.3|0.1|chemicals|tin|2|
engine_oil|Motorový olej 4 l|Engine oil|899|3.6|0.3|chemicals|bigpet|2|
tyre_pump|Kompresor na pneumatiky|Car tyre pump|799|1|0.2|electronics|appl|2|
reflective_vest|Reflexní vesta|Reflective vest|49|0.15|0.3|cloth|flat|2|
warning_triangle|Výstražný trojúhelník|Warning triangle|199|0.8|0.45|plastic|flat|2|`,
  stationery: `
pens|Propisky|Pens|39|0.05|0.17|plastic|blister|2|
notebook|Sešit|Notebook|29|0.3|0.3|organic|flat|2|
scissors|Nůžky|Scissors|79|0.1|0.21|steel|blister|2|
stapler|Sešívačka|Stapler|149|0.25|0.15|steel|sbox|2|m
markers|Fixy|Markers|99|0.1|0.16|plastic|blister|2|
sticky_notes|Lepicí papírky|Sticky notes|39|0.1|0.08|organic|sbox|2|
envelopes|Obálky|Envelopes|35|0.2|0.23|organic|flat|2|`,
  textile: `
socks|Ponožky|Socks|99|0.1|0.25|cloth|blister|2|
gloves|Rukavice|Gloves|199|0.1|0.25|cloth|blister|2|
rain_jacket|Pláštěnka|Rain jacket|299|0.4|0.35|plastic|bag|2|
towels|Ručníky|Towels|249|0.6|0.3|cloth|sbox|2|
blanket|Deka|Blanket|399|1.5|0.45|cloth|bigsack|2|
woolly_hat|Čepice|Woolly hat|199|0.1|0.25|cloth|bag|2|`,
  pet: `
dog_food|Konzerva pro psy|Dog food tin|39|0.8|0.12|steel|can|2|
cat_litter|Stelivo pro kočky|Cat litter|249|10|0.5|organic|bigsack|2|
dog_leash|Vodítko|Dog leash|249|0.2|0.3|cloth|tool|2|
pet_bowl|Miska|Pet bowl|99|0.3|0.2|steel|tin|2|
rubber_ball|Gumový míček|Rubber ball|49|0.1|0.07|rubber|fruit|2|`,
  baby: `
nappies|Plenky|Nappies|349|1.5|0.4|plastic|appl|2|
baby_wipes|Dětské ubrousky|Baby wipes|49|0.3|0.2|cloth|tray|2|
baby_food|Přesnídávka ve skle|Baby food jar|29|0.25|0.08|glass|jar|2|fg
baby_bottle|Kojenecká láhev|Baby bottle|199|0.1|0.18|plastic|pet|2|
baby_powder|Dětský pudr|Baby powder|89|0.2|0.15|plastic|tube|2|`,
  seasonal: `
xmas_lights|Vánoční světýlka|Christmas lights|299|0.4|0.25|electronics|box|2|
baubles|Vánoční ozdoby|Christmas baubles|199|0.4|0.25|plastic|fbox|2|
easter_eggs|Čokoládová vajíčka|Chocolate Easter eggs|59|0.1|0.1|organic|fruit|2|f
pumpkin|Dýně|Pumpkin|99|4|0.3|organic|ball|2|f
wrapping_paper|Balicí papír|Wrapping paper|49|0.2|0.7|organic|stick|2|`,
  // made at the workbench (design 29). Never in a shop: generate.js leaves this section out. New sections go at the end,
  // because the item numbers follow the order here
  crafted: `
shiv|Nůž ze šrotu|Shiv|20|0.12|0.22|scrap|blade|1|mcn`,
};

export const MAX_CARRY_KG = 12;

function build() {
  const list = [], byId = {};
  for (const [section, text] of Object.entries(DATA)) {
    for (const line of text.split('\n')) {
      if (!line.trim()) continue;
      const p = line.split('|');
      if (p.length !== 10) throw new Error('items.js: bad line ' + line);
      const [id, cs, en, price, kg, len, material, shape, weight, flags] = p;
      if (byId[id]) throw new Error('items.js: duplicate id ' + id);
      if (!SHAPES[shape]) throw new Error('items.js: unknown shape ' + shape + ' for ' + id);
      const f = flags || '', mass = +kg;
      const it = {
        id, cs, en, section, price: +price, mass, len: +len, material, shape, weight: +weight,
        rare: f.includes('r'), twoHanded: f.includes('t'), cutting: f.includes('c'),
        breakable: f.includes('g'), grillOnly: f.includes('k'),
        category: f.includes('m') ? 'melee' : f.includes('x') ? 'heal' : f.includes('f') ? 'food' : 'misc',
        pickable: mass <= MAX_CARRY_KG, sellable: !f.includes('n'),
      };
      it.breakResult = it.breakable ? (shape === 'bottle' || shape === 'wine' ? 'broken_bottle' : 'shards') : null;
      it.durabilityMax = it.category === 'melee' ? (mass <= 0.5 ? 30 : mass <= 2 ? 60 : 90) : null;
      it.idx = list.length;
      list.push(it); byId[id] = it;
    }
  }
  return { list, byId };
}

const B = build();
export const ITEMS = B.list;      // index = item number used in network messages and slots
export const ITEM = B.byId;       // by id
export const itemsOf = section => ITEMS.filter(it => it.section === section);
