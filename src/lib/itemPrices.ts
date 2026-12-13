import { GARMENTS } from './vocab.ts';
import { normalize, fold } from './parse.ts';
import { foldNumbers } from './numbers.ts';

let words: Map<string, string> | undefined;
const garmentWord = (w: string) => {
  if (!words) { words = new Map(); for (const g of GARMENTS) for (const s of [...g.syn, g.key, g.key + 's']) { const f = normalize(s).split(' ').map(fold); if (f.length === 1) words.set(f[0], g.key); } }
  return words.get(w);
};

/** "shirt 480, pant 380" / "shirt ka 480 aur pant ki silai 380" → [{shirt,480},{pant,380}].
 *  A price belongs to the garment said just before it (or just after it, "480 ka shirt"). Only stitching-sized numbers (50–200000). */
export function garmentPrices(text: string): { garment: string; price: number }[] {
  const toks = foldNumbers(normalize(text).split(' ').filter(Boolean).map(fold));
  const out: { garment: string; price: number }[] = [];
  let g: string | undefined; let since = 0;
  const money = (v?: number) => v !== undefined && v >= 50 && v <= 200000 && Number.isInteger(v);
  for (let i = 0; i < toks.length; i++) {
    const { t: word, n: val } = toks[i];
    const gk = garmentWord(word);
    if (gk) {
      // "480 ka shirt": a stitching-sized number right before "ka", not yet claimed
      const pv = toks[i - 2]?.n; const mw = toks[i - 1]?.t;
      if (g === undefined && money(pv) && ['ka', 'ki', 'का', 'की'].includes(mw) && !out.some(x => x.garment === gk)) { out.push({ garment: gk, price: pv! }); continue; }
      g = gk; since = i; continue;
    }
    if (g && money(val) && i - since <= 5) { if (!out.some(x => x.garment === g)) out.push({ garment: g, price: val! }); g = undefined; }
  }
  return out;
}

/** Puts heard per-garment prices on the slip's items; the order price becomes their sum. */
export function priceItems<D extends { items: { garment?: string; price?: number }[]; price?: number }>(d: D, heard: { garment: string; price: number }[]): D {
  const hit = heard.filter(h => d.items.some(x => x.garment === h.garment));
  if (!hit.length || d.items.length < 2 && hit.length < 2) return d;
  const items = d.items.map(x => { const h = hit.find(y => y.garment === x.garment); return h ? { ...x, price: h.price } : x; });
  const sum = items.reduce((a, x) => a + (x.price ?? 0), 0);
  return { ...d, items, price: sum };
}
