// Music from audio/music (listed in audio/list.json). Slots: menu, sail, battle, boss.
// The right slot plays by itself: battle when an enemy ship is near or a nuke is coming. No files = silence.
import { G, S } from './state.js';

// Every song on its way out is kept in `fading` until it's silent and paused. (There used to be one "old" song:
// menu → sail → battle within a few seconds, which is what loading into a match next to an enemy does, lost the
// menu song while it still played, so it went on until it ended.)
let list = null, slot = '', cur = null, curSlot = '', fade = 0;
const fading = [];                  // { a, sl, k (volume share left), rate }
const OUT = { menu: 1 };            // seconds to fade a slot out: the menu song goes in 1 s when a match starts; others 2.5 s
const volOf = sl => (sl === 'menu' ? S.menuVol ?? 0.6 : S.musicVol ?? 0.5) * S.vol;
export async function initMusic() {
  if (list) return;
  try { list = await (await fetch('audio/list.json', { cache: 'no-store' })).json(); } catch { list = {}; }
}
function pickSlot() {
  if (!G.running) return 'menu';
  if (G.game?.node?.type === 'boss' && G.game.phase === 'sail') return 'boss';
  if (G.nuke) return 'battle';
  const me = G.me;
  if (me) {
    const p = me.worldPos();
    for (const s of G.ships) {
      if (s.sunk || s === me.frame) continue;
      const hostile = s.team === 'enemy' || (s.team !== 'neutral' && s.team !== me.team && G.mode === 'ffa');
      if (hostile && Math.hypot(s.x - p.x, s.z - p.z) < 220) return 'battle';
    }
  }
  return 'sail';
}
function start(sl) {
  const files = list?.music?.[sl] || [];
  if (cur) fading.push({ a: cur, sl: curSlot, k: fade, rate: 1 / (OUT[curSlot] || 2.5) });
  cur = null; curSlot = sl; fade = 0;
  if (!files.length) return;
  const a = new Audio('audio/music/' + encodeURIComponent(files[Math.random() * files.length | 0]));
  a.volume = 0;
  a.onended = () => { if (cur === a) start(sl); };       // next song in the same slot (not for one that's fading out)
  a.onerror = () => console.warn('Music file could not load:', a.src);
  a.play().catch(() => {});
  cur = a;
}
export function musicTick(dt) {
  if (!list) return;
  const want = pickSlot();
  // battle music lingers a bit so it doesn't flicker on and off
  if (want !== slot) {
    if (want === 'battle' || (slot === 'battle' ? (G.musicCalm = (G.musicCalm || 0) + dt) > 6 : true)) { slot = want; G.musicCalm = 0; start(slot); }
  } else G.musicCalm = 0;
  fade = Math.min(1, fade + dt / 2.5);
  if (cur) cur.volume = Math.min(1, volOf(curSlot) * fade);
  for (let i = fading.length - 1; i >= 0; i--) {
    const f = fading[i];
    f.k -= dt * f.rate;
    if (f.k <= 0) { f.a.pause(); fading.splice(i, 1); }
    else f.a.volume = Math.min(1, volOf(f.sl) * f.k);
  }
}
