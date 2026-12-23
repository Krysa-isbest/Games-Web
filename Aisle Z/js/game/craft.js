// The backroom's numbers (design 9 and 29): materials, what the deconstructor gives for each item, the workbench's
// recipes and the personal backpack upgrades. Pure rules, no three.js: the host decides with them, the screens show them.
import { ITEMS } from '../data/items.js';
import { CORDLESS, bareOf } from '../data/models.js';
import { dimsOf } from '../data/shapes.js';
import { ruined } from './carry.js';

// material -> the colour of its bin
export const MATERIALS = { wood: '#c08a4a', steel: '#8fa3b5', scrap: '#a0653c', plastic: '#e2573f', rubber: '#5b5f66', glass: '#7fd0d8',
  cloth: '#c98bb0', electronics: '#2f9a55', organic: '#9ab83a', chemicals: '#c9b52c', nails: '#c9ced4', cardboard: '#b58e5a' };
export const MATS = Object.keys(MATERIALS);
export const BIN = 99;                                        // a bin holds this many
export const emptyBins = () => Object.fromEntries(MATS.map(m => [m, 0]));

// ---------- the deconstructor ----------
const KG = 0.4, MOST = 8;                                     // one unit of material per this many kg, and never more than this
const units = kg => Math.max(1, Math.min(MOST, Math.round(kg / KG + 1e-6)));
// what the general rules below would get wrong: two materials in one thing, packs of several, boxes of small things
const OWN = {
  baseball_bat: { wood: 2, rubber: 1 }, frying_pan: { steel: 3, plastic: 1 }, axe: { steel: 3, wood: 1 }, fire_axe: { steel: 5, wood: 2 },
  sledgehammer: { steel: 7, wood: 2 }, hammer: { steel: 1, wood: 1 }, shovel: { steel: 3, wood: 2 }, rake: { steel: 2, wood: 1 }, saw: { steel: 1, plastic: 1 },
  screwdriver: { scrap: 1, plastic: 1 }, shiv: { scrap: 1 }, nails_box: { nails: 20 }, screws: { scrap: 2 }, torch: { scrap: 1, electronics: 1 }, light_bulbs: { electronics: 1, glass: 1 },
  paint_can: { scrap: 1, chemicals: 3 }, dog_food: { scrap: 1, organic: 1 }, ice_bag: { plastic: 1 }, matches: { wood: 1 }, stapler: { scrap: 1, plastic: 1 },
  beer_crate: { wood: 3, glass: 6 }, water_pack: { plastic: 4 }, cola_pack: { plastic: 4 }, juice_pack: { organic: 4 }, glass_set: { glass: 4 },
  camping_stove: { steel: 2, scrap: 1 }, jump_cables: { scrap: 2, rubber: 1 }, car_wax: { chemicals: 1, scrap: 1 }, garden_hose: { rubber: 5 },
};
const LIQUID = new Set(['drinks', 'spirits']), BOTTLE = new Set(['pet', 'bigpet', 'spray', 'tube']);
function whole(it) {
  if (OWN[it.id]) return { ...OWN[it.id] };
  if (it.category === 'food') {                               // what is inside is worth nothing but a bit of organic matter
    if (it.material === 'organic') return { organic: it.shape === 'carton' ? 1 : Math.min(3, units(it.mass)) };
    const out = { [it.material === 'steel' ? 'scrap' : it.material]: 1 };
    if (!LIQUID.has(it.section)) out.organic = 1;
    return out;
  }
  if (it.material === 'electronics') {
    const out = { electronics: it.mass < 0.15 ? 1 : it.mass < 5 ? 2 : 3 }, shell = Math.min(MOST, Math.round(it.mass / 1.2));
    if (shell) out.plastic = shell;
    if (CORDLESS.includes(it.id)) out.steel = Math.round(it.mass / 0.8);
    else if (it.section === 'cooking') out.scrap = Math.max(1, Math.round(it.mass / 2));
    return out;
  }
  if (it.material === 'steel' && it.mass < 0.35) return { scrap: 1 };          // too small to be worth melting
  const out = { [it.material]: units(it.mass) };
  if (it.material === 'chemicals' && BOTTLE.has(it.shape)) out.plastic = 1;
  return out;
}
// what comes out of this thing {material: number}; broken things give half, rounded down. Empty = the machine refuses it
export function yieldOf(x) {
  const it = ITEMS[x.i];
  if (!it || !it.pickable) return {};
  const out = whole(it);
  if (ruined(x.i, x.st)) for (const m of Object.keys(out)) { out[m] = Math.floor(out[m] / 2); if (!out[m]) delete out[m]; }
  return out;
}
// what the packaging gives when you take a thing out of it (30.4): cardboard by the size of the box, a blister card some plastic too
export function packagingOf(it) {
  const b = bareOf(it);
  if (!b) return {};
  const [w, h, d] = dimsOf(it), litres = w * h * d * 1000, out = { cardboard: litres < 3 ? 1 : litres < 25 ? 2 : 3 };
  if (b.left.includes('blister')) out.plastic = 1;
  return out;
}
export const deconTime = kg => Math.max(3, Math.min(8, 3 + 0.5 * kg));
export const deconKind = kg => (kg <= 0.5 ? 'press' : kg <= 2 ? 'saw' : 'grind');

// ---------- the workbench ----------
// a recipe makes an item (into the storage), a material (into its bin) or an upgrade of the player who makes it
export const RECIPES = [
  { id: 'bandage', need: { cloth: 2 }, time: 3, item: 'bandage_roll' },
  { id: 'shiv', need: { scrap: 1, cloth: 1 }, time: 4, item: 'shiv' },
  { id: 'nails', need: { scrap: 1 }, time: 3, mat: 'nails', n: 10 },
  { id: 'slots', need: { cloth: 4, plastic: 2 }, time: 6, up: 'slots' },
  { id: 'kg', need: { steel: 2, cloth: 3 }, time: 6, up: 'kg' },
];
export const UP_MAX = 2;                                      // each upgrade so many times
export const hasAll = (bins, need) => Object.entries(need).every(([m, n]) => (bins[m] || 0) >= n);
