// The shop's rate card and daily capacity. Naap quotes from it when the tailor has not said a price, and checks a
// delivery date against how many orders are already due that day.
// Blouse prices, latkan and cups are the real prices of the tailor Naap is built with (13 Dec 2026). Every other
// garment price is an EXAMPLE to be edited by each shop. All numbers are plain data, so a Settings screen can edit them.
import type { Item } from '../lib/parse.ts';
import type { Lang } from '../lib/format.ts';
import { storageKey } from '../lib/workspace.ts';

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
  /** Every price the shop changed, newest last (kept to the last 60). Orders already booked keep the price they were
   *  booked at; only new quotes use the new card. */
  changes?: RateChange[];
}
export interface RateChange { at: number; key: string; from: number; to: number }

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

// The sample shop keeps its own card, so trying prices there never changes the real shop's.
const KEY = storageKey('naap.rateCard', 'rateCard');
/** The shop's card: saved edits over the defaults. */
export function readRates(store: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): RateCard {
  try {
    const saved = store?.getItem(KEY);
    if (!saved) return DEFAULT_RATES;
    const v = JSON.parse(saved) as Partial<RateCard>;
    return cleanCard(v);
  } catch { return DEFAULT_RATES; }
}
export function saveRates(card: RateCard, store: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage) { store?.setItem(KEY, JSON.stringify(card)); }
export function resetRates(store: Pick<Storage, 'removeItem'> | undefined = globalThis.localStorage) { store?.removeItem(KEY); }

const price = (n: unknown, fallback: number) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n < 1e6 ? Math.round(n) : fallback;
/** A saved or restored card, with every number checked: a broken value falls back to the default. */
export function cleanCard(v: Partial<RateCard> | undefined): RateCard {
  if (!v || typeof v !== 'object') return DEFAULT_RATES;
  const garments: Record<string, number> = { ...DEFAULT_RATES.garments };
  for (const [k, n] of Object.entries(v.garments ?? {})) if (/^[a-z_]{2,24}$/.test(k)) garments[k] = price(n, garments[k] ?? 0);
  const cap = { ...DEFAULT_RATES.capacity, ...v.capacity };
  const capacity = { normal: Math.max(1, price(cap.normal, 2)), season: Math.max(1, price(cap.season, 3)), max: Math.max(1, price(cap.max, 4)) };
  capacity.max = Math.max(capacity.max, capacity.normal, capacity.season);
  const day = /^\d\d-\d\d$/;
  const seasons = Array.isArray(v.seasons) ? v.seasons.filter(x => x && day.test(x.from) && day.test(x.to)).map(x => ({ from: x.from, to: x.to, label: String(x.label ?? '').slice(0, 40) })) : DEFAULT_RATES.seasons;
  return {
    garments, capacity, seasons,
    blouseDesigned: price(v.blouseDesigned, DEFAULT_RATES.blouseDesigned), blousePlain: price(v.blousePlain, DEFAULT_RATES.blousePlain),
    latkanEach: price(v.latkanEach, DEFAULT_RATES.latkanEach), cupsFromShop: price(v.cupsFromShop, DEFAULT_RATES.cupsFromShop),
    examples: Array.isArray(v.examples) ? v.examples.filter(k => typeof k === 'string') : DEFAULT_RATES.examples,
    ...(Array.isArray(v.changes) && { changes: v.changes.filter(c => c && typeof c.at === 'number' && typeof c.key === 'string').slice(-60) }),
  };
}

/** A price key on the card: a garment name, or one of the blouse/latkan/cups/capacity numbers. */
export type RateKey = string;
export function rateOf(card: RateCard, key: RateKey): number | undefined {
  if (key in card.garments) return card.garments[key];
  if (key === 'blouseDesigned' || key === 'blousePlain' || key === 'latkanEach' || key === 'cupsFromShop') return card[key];
  if (key.startsWith('capacity.')) return card.capacity[key.slice(9) as keyof RateCard['capacity']];
  return undefined;
}
/** The card with one number changed: the change is logged with its time, and the price stops being an "example". */
export function setRate(card: RateCard, key: RateKey, to: number, at = Date.now()): RateCard {
  const from = rateOf(card, key);
  const n = Math.round(to);
  if (!Number.isFinite(n) || n < 0 || n >= 1e6 || from === n) return card;
  const next: RateCard = { ...card, garments: { ...card.garments }, capacity: { ...card.capacity } };
  if (key.startsWith('capacity.')) {
    const k = key.slice(9) as keyof RateCard['capacity'];
    next.capacity[k] = Math.max(1, Math.min(n, 30));
    next.capacity.max = Math.max(next.capacity.max, next.capacity.normal, next.capacity.season);
  } else if (key === 'blouseDesigned' || key === 'blousePlain' || key === 'latkanEach' || key === 'cupsFromShop') next[key] = n;
  else next.garments[key] = n;
  next.examples = card.examples.filter(k => k !== key && !(key.startsWith('blouse') && k === 'blouse'));
  next.changes = [...(card.changes ?? []), { at, key, from: from ?? 0, to: rateOf(next, key) ?? n }].slice(-60);
  return next;
}
/** A garment the shop makes that is not on the card yet. */
export function addGarment(card: RateCard, key: string, amount: number, at = Date.now()): RateCard {
  if (!/^[a-z_]{2,24}$/.test(key) || key in card.garments) return card;
  return setRate({ ...card, garments: { ...card.garments, [key]: 0 } }, key, amount, at);
}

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
