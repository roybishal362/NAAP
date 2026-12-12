// The shop's rate card and daily capacity. Naap quotes from it when the tailor has not said a price, and checks a
// delivery date against how many orders are already due that day.
// Blouse prices, latkan and cups are the real prices of the tailor Naap is built with (13 Dec 2026). Every other
// garment price is an EXAMPLE to be edited by each shop. All numbers are plain data, so a Settings screen can edit them.
import type { Item } from '../lib/parse.ts';
import type { Lang } from '../lib/format.ts';

export interface RateCard {
  /** Stitching price per garment (one piece). */
  garments: Record<string, number>;
  /** Blouse: princess cut or any designed front neck, versus a plain pattern. */
  blouseDesigned: number;
  blousePlain: number;
  latkanEach: number;
  /** Cups from the shop's stock; free when the customer brings her own. */
  cupsFromShop: number;
  /** Orders she can finish in a day: normal days, festival/wedding season, and the most she will ever take. */
  capacity: { normal: number; season: number; max: number };
  /** Season windows as MM-DD ranges (Durga Puja + Diwali; wedding season). Approximate defaults: edit per year. */
  seasons: { from: string; to: string; label: string }[];
  /** True for the example prices nobody has confirmed yet (shown as "example" on screen). */
  examples: string[];
}

export const DEFAULT_RATES: RateCard = {
  garments: {
    blouse: 350, kurti: 450, kurta: 500, salwar: 300, churidar: 300, palazzo: 300, pant: 600, shirt: 450, lehenga: 1500,
    petticoat: 150, frock: 400, gown: 1200, suit: 750, pyjama: 250, coat: 2500, waistcoat: 900, safari: 1800, bandhgala: 3000, sherwani: 3500,
  },
  blouseDesigned: 400,
  blousePlain: 350,
  latkanEach: 15,
  cupsFromShop: 80,
  capacity: { normal: 2, season: 3, max: 4 },
  seasons: [{ from: '09-20', to: '11-10', label: 'Durga Puja · Diwali' }, { from: '11-15', to: '02-28', label: 'Wedding season' }],
  examples: ['kurti', 'kurta', 'salwar', 'churidar', 'palazzo', 'pant', 'shirt', 'lehenga', 'petticoat', 'frock', 'gown', 'suit', 'pyjama', 'coat', 'waistcoat', 'safari', 'bandhgala', 'sherwani'],
};

const KEY = 'naap.rateCard';
/** The shop's card: saved edits over the defaults. */
export function readRates(store: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): RateCard {
  try {
    const saved = store?.getItem(KEY);
    if (!saved) return DEFAULT_RATES;
    const v = JSON.parse(saved) as Partial<RateCard>;
    return { ...DEFAULT_RATES, ...v, garments: { ...DEFAULT_RATES.garments, ...v.garments }, capacity: { ...DEFAULT_RATES.capacity, ...v.capacity } };
  } catch { return DEFAULT_RATES; }
}
export function saveRates(card: RateCard, store: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage) { store?.setItem(KEY, JSON.stringify(card)); }

export interface Extras { laceAmount?: number; latkanCount?: number; cupsFrom?: 'customer' | 'shop' }
export interface Quote { total: number; lines: { label: string; amount: number }[]; example: boolean }

const L = (lang: Lang, hi: string, en: string) => lang === 'hi' ? hi : en;

/** Price of one garment line from the card. Undefined when the garment is unknown (Naap then asks the price). */
export function quote(item: Pick<Item, 'garment' | 'requirements' | 'quantity'>, extras: Extras, lang: Lang, card: RateCard = DEFAULT_RATES): Quote | undefined {
  const g = item.garment;
  if (!g) return undefined;
  const r = item.requirements ?? {};
  const qty = Math.max(1, item.quantity ?? 1);
  const lines: Quote['lines'] = [];
  if (g === 'blouse') {
    const designed = r.bodiceCut === 'princess' || (r.neckShape !== undefined && r.neckShape !== 'round');
    lines.push({ label: designed ? L(lang, 'डिज़ाइन वाला ब्लाउज़', 'Designed blouse') : L(lang, 'सादा ब्लाउज़', 'Plain blouse'), amount: designed ? card.blouseDesigned : card.blousePlain });
    if (r.lace === 'yes' && extras.laceAmount) lines.push({ label: L(lang, 'लेस', 'Lace'), amount: extras.laceAmount });
    if (r.latkan === 'yes' && extras.latkanCount) lines.push({ label: L(lang, `लटकन × ${extras.latkanCount}`, `Latkan × ${extras.latkanCount}`), amount: extras.latkanCount * card.latkanEach });
    if (r.cups === 'yes' && extras.cupsFrom === 'shop') lines.push({ label: L(lang, 'कप (दुकान से)', 'Cups (from the shop)'), amount: card.cupsFromShop });
  } else {
    const base = card.garments[g];
    if (base === undefined) return undefined;
    lines.push({ label: L(lang, 'सिलाई', 'Stitching'), amount: base });
  }
  const each = lines.reduce((s, l) => s + l.amount, 0);
  if (qty > 1) lines.push({ label: L(lang, `× ${qty} पीस`, `× ${qty} pieces`), amount: each * (qty - 1) });
  return { total: each * qty, lines, example: card.examples.includes(g) };
}

/** Is this date in a busy season (festivals, weddings)? */
export function inSeason(iso: string, card: RateCard = DEFAULT_RATES) {
  const md = iso.slice(5);
  return card.seasons.some(s => s.from <= s.to ? md >= s.from && md <= s.to : md >= s.from || md <= s.to);
}
/** How many orders she can finish that day (normal or season). */
export const capacityOn = (iso: string, card: RateCard = DEFAULT_RATES) => inSeason(iso, card) ? card.capacity.season : card.capacity.normal;

/**
 * The first day from `iso` on that still has room (at most 30 days ahead). `due(day)` = orders already due that day.
 */
export function nextFreeDay(iso: string, due: (day: string) => number, card: RateCard = DEFAULT_RATES): string | undefined {
  let d = new Date(iso + 'T12:00:00Z');
  for (let i = 0; i < 30; i++) {
    const day = d.toISOString().slice(0, 10);
    if (due(day) < capacityOn(day, card)) return day;
    d = new Date(d.getTime() + 86400000);
  }
  return undefined;
}
