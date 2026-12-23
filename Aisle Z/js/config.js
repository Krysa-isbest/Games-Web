// Version and fixed numbers (design 2, 4, 16). DATA_VERSION changes when the item list or the generator changes,
// so a client with other data cannot join and build a different shop from the same seed.
import { ITEMS } from './data/items.js';
import { GEN_VERSION } from './gen/generate.js';
import { MODELS } from './data/models.js';
import { hash32 } from './core/rng.js';

export const VERSION = '0.14.0';
export const DATA_VERSION = GEN_VERSION + '-' + hash32(ITEMS.map(i => i.id + i.price + i.shape + i.len).join('|') + JSON.stringify(MODELS)).toString(36);

export const PLAYER = {
  radius: 0.35, height: 1.8, crouchHeight: 1.2, eye: 1.65, crouchEye: 1.1,
  walk: 2.5, sprint: 4.5, crouch: 1.2, sprintMaxKg: 10, jumpApex: 0.8, airControl: 0.3, step: 0.3,
  reach: 2.0,                       // interaction ray from the eye
};
export const CARRY = { hands: 2, packSlots: 8, maxKg: 12, upSlots: 2, upKg: 3, mostSlots: 12 };   // upSlots, upKg: what one backpack upgrade adds (27.8), each at most twice
export const RATES = { input: 30, snap: 15, fullState: 5, interpMs: 100, requestTimeout: 5000 };
export const LIMITS = { maxSpeed: 5.5, jump: 2.0, grabDist: 3.2, putDist: 2.6, giveDist: 3.0 };   // host checks (16.4), with tolerance
export const START_WALLET = 1500;
export const STORE = { cols: 8, rows: 3, places: 24 };       // the storage: two cabinets, three boards, four places on each (9.0)
export const SELL_RATE = 0.4;                                // buy-back at the till (10.2)
export const LEAVE = { min: 4, max: 8 };                     // seconds behind the black screen: at least, and at most for a slow computer (11)
export const RIP = { time: 1, speed: 6.5, extra: 3 };        // packaging: seconds to unpack, a hit this hard (m/s) tears it off, and the damage that adds (6.6)
export const CEILING = 3.4;
// every player's shirt and cap; the number in the player id picks it, so it is the same on every computer
export const SHIRTS = [0xffd21f, 0xd7262b, 0x2f7fc1, 0x2a8f4a];
export const slotOf = pid => (+String(pid).slice(1) || 0) % SHIRTS.length;
