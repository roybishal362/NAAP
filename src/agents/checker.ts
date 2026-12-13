// The checker (level 4): turns the agents' PROPOSALS into what may be written on the slip. Code, not a model, decides:
// - a number is written only if that number was actually spoken in the sentence (re-read with the app's own number
//   reader, so "saadhe pandrah" = 15.5 and a number the model invented is dropped);
// - a measurement must be a known field and inside the plausible range (else Naap asks before writing);
// - a design choice must be an option that exists for that garment (else it becomes a note, never a guess);
// - a name must be heard (consonant skeleton) and never a pronoun; a phone must be 10 digits that were spoken;
// - a date is computed here from what was said ("Friday", "15 tarikh"), never by the model.
import type { Draft } from '../lib/draft.ts';
import type { Item, ParseResult } from '../lib/parse.ts';
import { RANGES, normalize, parse } from '../lib/parse.ts';
import { foldNumbers } from '../lib/numbers.ts';
import { FIELDS, type FieldKey } from '../lib/vocab.ts';
import { choices, type Feature, type Requirements } from '../lib/requirements.ts';
import { fieldLabel, spokenGarment, spokenNum, type Lang } from '../lib/format.ts';
import { money } from '../lib/billing.ts';
import { designFor, garmentHeard, garmentKey, GARMENT_WORDS } from './spec.js';
import { resolveWhen } from './when.js';
import { fallbackName, groundName, plainName, readableName } from './names.ts';
import type { AgentRun, BookOut, Control, DateOut, Visit } from './types.ts';

const FIELD_KEYS = new Set<string>(FIELDS.map(f => f.key));
const HALF = /\b(?:aadha|adha|aadhe|adhe|half)\b|आधा|आधे/iu;
/** "baju teen chauthai" is a ¾ SLEEVE STYLE; the number reader would make it "3". Never a measurement. */
const QUARTER = /chauthai|chothai|चौथाई|quarter/iu;
// "baju gola gyarah" is the sleeve's round measurement, not a round neck ("gola" is also "round"): seen in a test call,
// where it overwrote "paan". A round neck needs the neck said ("gala gol"), or it is not taken from such a sentence.
const ROUND_MEASURE = /\b(?:baju|bajoo|bazu|baah|bah|bahon|sleeve|arm|kalai|mohri|seat|chhati|kamar|pet|jangh|ghutna)\s+(?:ki\s+|ka\s+)?(?:gola|golai|gol|gulai|round)\b|(?:बाजू|बाँह|बांह|कलाई|मोहरी|सीट|छाती|कमर|पेट|जांघ|घुटना)\s+(?:की\s+|का\s+)?(?:गोला|गोलाई|गोल|गुलाई)/iu;
const NECK_WORD = /\b(?:gala|gale|galaa|neck)\b|गला|गले/iu;
// A number said right before "meter" is cloth bought, never a body measurement in inches (seen when a busy minute sent
// "kapda dukan se, navy blue wool, teen meter" to the measurement agent and "teen meter" became a length of 3).
const METER = /((?:[^\s,।]+\s+){0,2}[^\s,।]+)\s*(?:met(?:er|re)s?|mtr|मीटर)(?![\p{L}])/giu;
// Whose cloth, from the words when they are clear (120b once read "kapda unka apna hai" as the shop's): only "dukan" =
// the shop's; only "apna / unka / khud / laayi / ghar se" = the customer's; both or neither → the agent's reading.
const SHOP_CLOTH = /\b(?:dukan|dukaan|shop)\b|दुकान/iu;
const OWN_CLOTH = /\b(?:apna|apne|apni|unka|unke|unki|khud|laayi|layi|laaye|laye|ghar)\b|अपना|अपने|अपनी|उनका|उनके|उनकी|ख़?ुद|लाई|लाए|घर/iu;
export const clothOwner = (t: string) => SHOP_CLOTH.test(t) === OWN_CLOTH.test(t) ? undefined : SHOP_CLOTH.test(t) ? 'shop' : 'customer';
export const clothQty = (text: string) => [...text.matchAll(METER)].flatMap(m => numbersIn(m[1]).slice(-1));
const near = (a: number, b: number) => Math.abs(a - b) < 0.01;

/** Every number spoken in the text, read by the app's own number reader. */
export function numbersIn(text: string): number[] {
  const toks = foldNumbers(normalize(text ?? '').split(' ').filter(Boolean));
  return toks.filter(t => t.n !== undefined).map(t => t.n!);
}
/** The single number in a short phrase ("saadhe pandrah" → 15.5), else undefined. */
export function oneNumber(text: string | null | undefined): number | undefined {
  const ns = numbersIn(text ?? '');
  return ns.length === 1 ? ns[0] : undefined;
}
/** A 10-digit Indian mobile number spoken as digits or number words, else undefined. */
export function phoneFrom(words: string | null | undefined): string | undefined {
  if (!words) return undefined;
  const toks = foldNumbers(normalize(words).split(' ').filter(Boolean));
  const digits = toks.map(t => t.n !== undefined && Number.isInteger(t.n) ? String(t.n) : /^\d+$/.test(t.t) ? t.t : '').join('').replace(/^(?:91|0)(?=[6-9]\d{9}$)/, '');
  return /^[6-9]\d{9}$/.test(digits) ? digits : undefined;
}

export interface Write { garment?: string; result: ParseResult }
export interface DateHeard { iso: string; words: string; by: string; status: 'asked' | 'offered' | 'declined' | 'accepted'; kind: 'delivery' | 'trial' }
export interface Checked {
  ignored: boolean;
  control: Control;
  visit: Visit;
  answersLast: boolean;
  /** The first garment named in this sentence (heard, not echoed). */
  garment?: string;
  /** Every garment named and heard, in the order said ("blazer aur pant" → coat, pant). */
  garments: string[];
  /** Garments the tailor took off the slip ("blouse nahi", "blouse hata do", "remove the shirt"). */
  dropGarments: string[];
  /** Garments refused that were not on the slip ("blouse nahi banana" before any garment): acknowledged, nothing written. */
  declined: string[];
  /** Measurements, design and notes to write, grouped by garment (undefined = the active garment). */
  writes: Write[];
  price?: number; advance?: number; method?: string; laceAmount?: number; cupsFrom?: 'customer' | 'shop'; rush?: boolean; latkanCount?: number;
  /** Spoken labels of what will be written ("मुड्ढा 16", "पान गला"); the customer's name only as {name}. */
  done: string[];
  customer?: { name?: string; heardAs?: string; status?: string; area?: string; unclear?: boolean; rejected?: string };
  phone?: string; phoneUnclear?: boolean;
  dates: DateHeard[];
  dateUnclear?: string;
  /** "1 inch badhao" with no value on the slip yet: Naap asks the value. */
  relativeMissing: FieldKey[];
  /** Out of the plausible range, or a big jump from the value already written: never written without a yes. */
  outOfRange: { field: FieldKey; value: number; garment?: string; was?: number }[];
  /** The sentence as heard (for the yes/no reading of a reply to Naap's question). */
  heard: string;
  repeatLast: boolean; sameDesign: boolean;
  book?: BookOut;
  /** Why proposals were dropped (shown in the agent trace). */
  rejected: string[];
}

function itemFor(d: Draft, garment: string | undefined): Item | undefined {
  if (!garment) return d.items[d.active];
  return d.items[d.active]?.garment === garment ? d.items[d.active] : d.items.find(i => i.garment === garment) ?? (d.items[d.active] && !d.items[d.active].garment ? d.items[d.active] : undefined);
}
function heardGarment(g: string, heard: string) {
  const h = ' ' + normalize(heard) + ' ';
  return (GARMENT_WORDS[g] ?? [g]).some(w => h.includes(' ' + normalize(w) + ' ') || h.includes(' ' + normalize(w) + 's '));
}

const WEEK = /\b(?:hafte|hafta|hafton|week|weeks)\b|हफ़्त|हफ्त/iu, MONTH = /\b(?:mahine|mahina|month|months)\b|महीन/iu;
/**
 * The day count / day of month is read from the spoken words, not trusted from the model: on the same sentence
 * ("20 tarikh tak chahiye") a model once gave n = 20 and once n = null. A day must be a number that was said.
 * "in_days" scales by the unit said ("do hafte" = 14); a "date" with no month is a day of this month.
 */
const WEEKDAY_WORDS: [string, RegExp][] = [
  ['monday', /\b(?:monday|som[vw]a+r)\b|सोमवार/iu],
  ['tuesday', /\b(?:tuesday|mangal[vw]a+r)\b|मंगलवार/iu],
  ['wednesday', /\b(?:wednesday|budh[vw]a+r)\b|बुधवार/iu],
  ['thursday', /\b(?:thursday|guru[vw]a+r|brihaspati[vw]a+r|veer[vw]a+r)\b|गुरुवार|बृहस्पतिवार/iu],
  ['friday', /\b(?:friday|shukra[vw]a+r)\b|शुक्रवार/iu],
  ['saturday', /\b(?:saturday|shani[vw]a+r)\b|शनिवार/iu],
  ['sunday', /\b(?:sunday|ravi[vw]a+r|it[vw]a+r)\b|रविवार|इतवार/iu],
];
export function dayFromWords(dt: DateOut, spoken: number[]): DateOut {
  // A weekday NAME in the words decides the day (seen in eval: "budhvar" labelled Thursday by a model).
  const named = WEEKDAY_WORDS.filter(([, re]) => re.test(dt.words ?? '')).map(([d]) => d);
  if (named.length === 1 && (dt.when === 'weekday' || dt.when === 'unclear')) return { ...dt, when: 'weekday', weekday: named[0] };
  const w = oneNumber(dt.words);
  if (dt.when === 'day_of_month' || dt.when === 'date') {
    const n = w ?? (typeof dt.n === 'number' ? dt.n : undefined);
    const ok = n !== undefined && Number.isInteger(n) && spoken.some(x => near(x, n));
    return { ...dt, when: dt.when === 'date' && typeof dt.month !== 'number' ? 'day_of_month' : dt.when, n: ok ? n : null };
  }
  if (dt.when === 'in_days') {
    const unit = WEEK.test(dt.words) ? 7 : MONTH.test(dt.words) ? 30 : 1;
    const count = w ?? (unit > 1 ? 1 : undefined); // "hafte bhar mein" = one week
    return { ...dt, n: count !== undefined ? count * unit : typeof dt.n === 'number' ? dt.n : null };
  }
  return dt;
}

/** Check one turn's proposals against the sentence and the slip. Pure: no screen, no network. */
export function check(run: AgentRun, heard: string, d: Draft, today: string, lang: Lang): Checked {
  const { route, out } = run;
  const rejected: string[] = [];
  const done: string[] = [];
  const partsText = route.parts.map(p => p.text).join(' ');
  // Numbers may come from the sentence or the orchestrator's stand-alone rewrite of a bare answer ("solah" → "mudda solah").
  const spoken = numbersIn(heard + ' ' + partsText);
  const clothMeters = clothQty(heard + ' ' + partsText);
  const grounded = (v: number | undefined | null, words?: string | null) => {
    const w = oneNumber(words);
    const value = w ?? (typeof v === 'number' ? v : undefined);
    return value !== undefined && spoken.some(n => near(n, value)) ? value : undefined;
  };
  const c: Checked = {
    ignored: false, control: route.control ?? 'none', visit: route.visit ?? 'unknown', answersLast: !!route.answers_last_question,
    writes: [], done, dates: [], relativeMissing: [], outOfRange: [], repeatLast: false, sameDesign: false, rejected, garments: [], dropGarments: [], declined: [], heard,
  };

  // Garments: each must be a known key and named in the words (a model may echo the slip's garment back).
  const said = [...new Set([...(route.garments ?? []), route.garment].map(x => garmentKey(x ?? undefined)).filter((x): x is string => !!x))];
  // A garment said with "nahi / mat / hatao / hata do" is taken OFF the slip, never put on it (seen live: "blouse nahi
  // banana, ye hatao" wrote a blouse and undid two measurements).
  const dropped = droppedGarments(heard);
  c.dropGarments = dropped.filter(g => d.items.some(x => x.garment === g));
  c.declined = dropped.filter(g => !c.dropGarments.includes(g));
  for (const g of said) {
    if (dropped.includes(g)) continue;
    if (heardGarment(g, heard) || heardGarment(g, partsText)) c.garments.push(g);
    else if (g !== d.items[d.active]?.garment) rejected.push(`garment "${g}" not heard`);
  }
  for (const g of dropped) if (!said.includes(g) && !c.dropGarments.includes(g)) rejected.push(`garment "${g}": said with no / remove`);
  if (dropped.length && c.control === 'undo') c.control = 'none';   // "blouse hatao" removes the blouse, not the last values
  c.garment = c.garments[0];
  const activeGarment = c.garment ?? d.items[d.active]?.garment;
  // A specialist's per-value garment counts only when that garment was said; otherwise the value goes where the
  // tailor is working (seen live: values tagged "shirt" for "aage gala saat" opened a shirt nobody ordered).
  const saidGarment = (g: string | null | undefined) => {
    const k = garmentKey(g ?? undefined);
    if (k && dropped.includes(k)) return undefined;
    if (k && k !== activeGarment && !(garmentHeard(k, heard) || garmentHeard(k, partsText))) { rejected.push(`garment "${k}" for a value: not heard`); return undefined; }
    return k;
  };

  const groups = new Map<string, Write>();
  const order = (g: string | undefined) => { const i = g ? c.garments.indexOf(g) : -1; return i < 0 ? -1 : i; };
  const group = (garment: string | undefined) => {
    const k = garment ?? '';
    let w = groups.get(k);
    if (!w) { w = { garment, result: { intent: 'order', items: [{ ...(garment ? { garment } : {}), measurements: {} }], removals: [], warnings: [] } }; groups.set(k, w); }
    return w.result.items[0];
  };
  const note = (garment: string | undefined, text: string) => {
    const it = group(garment);
    it.requirements = { ...it.requirements, instructions: it.requirements?.instructions ? it.requirements.instructions + '; ' + text : text };
  };

  // ---- measurements ----
  const measure = (field: FieldKey, value: number, change: 'set' | 'add' | 'subtract', target: string | undefined) => {
    let v = value;
    const was = itemFor(d, target)?.measurements[field];
    if (change !== 'set') {
      if (was === undefined) { c.relativeMissing.push(field); return; }
      v = Math.round((was + (change === 'add' ? value : -value)) * 100) / 100;
    }
    const [min, max] = RANGES[field];
    if (v < min || v > max) { c.outOfRange.push({ field, value: v, garment: target }); return; }
    // A big jump from a value already written (seen live: sleeve 18 → 3 from "baju teen chauthai") asks first.
    if (change === 'set' && was !== undefined && Math.abs(v - was) > Math.max(3, was * 0.3)) { c.outOfRange.push({ field, value: v, garment: target, was }); return; }
    group(target).measurements[field] = v;
    done.push(`${fieldLabel(field, lang)} ${spokenNum(v, lang)}`);
  };
  const m = out.measurement;
  if (m) {
    c.repeatLast = !!m.repeat_last;
    for (const x of m.items ?? []) {
      const target = saidGarment(x.garment) ?? activeGarment;
      if (QUARTER.test(x.number_words ?? '')) { rejected.push(`${x.field} "${x.number_words}": a ¾ style, not a length`); continue; }
      // "aadha inch badhao": a bare half is not a number to the app's reader (it would turn "aadhi baju" into one), so
      // ½ is accepted here only as a change, and only when a half-word was said.
      const half = x.change !== 'set' && near(x.value, 0.5) && HALF.test(heard + ' ' + partsText) ? 0.5 : undefined;
      const value = grounded(x.value, x.number_words) ?? half;
      if (value === undefined) { rejected.push(`${x.field} ${x.value}: number not heard`); continue; }
      if (clothMeters.some(n => near(n, value))) { rejected.push(`${x.field} ${value}: said as meters of cloth, not a measurement`); continue; }
      if (!FIELD_KEYS.has(x.field)) {
        const label = (x.label ?? x.field).trim();
        if (label && x.change === 'set') { note(target, `${label} ${spokenNum(value, lang)}`); done.push(`${label} ${spokenNum(value, lang)}`); }
        else rejected.push(`${x.field}: unknown field`);
        continue;
      }
      measure(x.field as FieldKey, value, x.change, target);
    }
  }

  // ---- design & cloth ----
  const ds = out.design;
  if (ds) {
    c.sameDesign = !!ds.same_as_last;
    for (const ch of ds.choices ?? []) {
      const target = saidGarment(ch.garment) ?? activeGarment;
      const key = ch.key as Feature;
      const options = (choices as Record<string, Record<string, readonly [string, string]>>)[key];
      if (!options || !options[ch.value]) { rejected.push(`design ${ch.key}=${ch.value}: not an option`); continue; }
      if (key === 'neckShape' && ch.value === 'round' && ROUND_MEASURE.test(heard + ' ' + partsText) && !NECK_WORD.test(heard + ' ' + partsText)) { rejected.push('neckShape round: "gola" here is a round measurement'); continue; }
      const label = options[ch.value][lang === 'hi' ? 1 : 0];
      if (target && !designFor(target).includes(key)) { note(target, label); done.push(label); continue; }
      const it = group(target);
      it.requirements = { ...it.requirements, [key]: ch.value } as Requirements;
      done.push(label);
    }
    for (const n of ds.notes ?? []) {
      const text = n?.trim();
      if (!text) continue;
      // A "note" that is really a measurement ("chhati adtees" routed to design) is re-read by the app's own parser and
      // written as that measurement (its numbers come from the heard words), never as junk text on the slip.
      const asMeasure = QUARTER.test(text) ? [] : parse(text).items.flatMap(i => Object.entries(i.measurements)) as [FieldKey, number][];
      const heardOnes = asMeasure.filter(([, v]) => spoken.some(x => near(x, v)));
      if (heardOnes.length) { for (const [f, v] of heardOnes) measure(f, v, 'set', activeGarment); rejected.push(`note "${text.slice(0, 40)}": read as a measurement`); continue; }
      // A yes/no choice written as a note ("lining yes", "astar lagana hai") becomes that choice; otherwise the slip
      // shows English text and the call plan asks the same question again (seen in the blazer call, 13 Dec).
      const yn = yesNoNote(text);
      if (yn && (!activeGarment || designFor(activeGarment).includes(yn.key))) {
        const it = group(activeGarment);
        it.requirements = { ...it.requirements, [yn.key]: yn.value } as Requirements;
        done.push(choices[yn.key][yn.value][lang === 'hi' ? 1 : 0]);
        continue;
      }
      note(activeGarment, text.slice(0, 120)); done.push(text.slice(0, 40));
    }
    const latkan = ds.latkan_count !== null && ds.latkan_count !== undefined ? grounded(ds.latkan_count, String(ds.latkan_count)) : undefined;
    if (latkan !== undefined && Number.isInteger(latkan) && latkan > 0 && latkan <= 50) {
      c.latkanCount = latkan;
      const it = group(activeGarment);
      it.requirements = { ...it.requirements, latkan: 'yes' } as Requirements;
      note(activeGarment, lang === 'hi' ? `लटकन ${latkan}` : `${latkan} latkan`);
    }
    const cloth = ds.cloth;
    if (cloth) {
      const parts: string[] = [];
      const said = clothOwner(route.parts.filter(p => p.agent === 'design').map(p => p.text).join(' ') || heard);
      if (said && cloth.owner !== 'unknown' && said !== cloth.owner) rejected.push(`cloth owner ${cloth.owner}: the words say ${said}`);
      const owner = said ?? cloth.owner;
      if (owner === 'customer') parts.push(lang === 'hi' ? 'कपड़ा ग्राहक का' : "customer's cloth");
      if (owner === 'shop') parts.push(lang === 'hi' ? 'कपड़ा दुकान से' : 'cloth from the shop');
      const fabric = cloth.fabric?.toLowerCase().trim();
      const fabricOptions = choices.fabric as Record<string, readonly [string, string]>;
      if (fabric && fabricOptions[fabric]) { const it = group(activeGarment); it.requirements = { ...it.requirements, fabric } as Requirements; parts.push(fabricOptions[fabric][lang === 'hi' ? 1 : 0]); }
      else if (fabric) parts.push(cloth.fabric!.trim());
      if (cloth.color?.trim()) parts.push(cloth.color.trim());
      const meters = oneNumber(cloth.meters_words);
      if (meters !== undefined && spoken.some(n => near(n, meters))) parts.push(lang === 'hi' ? `${spokenNum(meters, lang)} मीटर` : `${spokenNum(meters, lang)} m`);
      if (parts.length) { note(activeGarment, parts.join(', ')); done.push(parts.join(', ')); }
    }
  }

  // ---- billing & dates ----
  const b = out.billing;
  if (b) {
    const price = b.price !== null || b.price_words ? grounded(b.price, b.price_words) : undefined;
    if (price !== undefined && price > 0 && price <= 200000) { c.price = price; done.push((lang === 'hi' ? 'सिलाई ' : 'stitching ') + money(price)); }
    else if (b.price !== null && b.price !== d.price) rejected.push(`price ${b.price}: not heard`); // the slip's own value echoed back is not news
    const advance = b.advance !== null || b.advance_words ? grounded(b.advance, b.advance_words) : undefined;
    if (advance !== undefined && advance >= 0 && advance <= 200000) { c.advance = advance; c.method = b.method ?? undefined; done.push((lang === 'hi' ? 'एडवांस ' : 'advance ') + money(advance)); }
    else if (b.advance !== null && b.advance !== d.advance) rejected.push(`advance ${b.advance}: not heard`);
    const lace = b.lace_amount !== null || b.lace_words ? grounded(b.lace_amount, b.lace_words) : undefined;
    if (lace !== undefined && lace > 0) {
      c.laceAmount = lace;
      const it = group(activeGarment); it.requirements = { ...it.requirements, lace: 'yes' } as Requirements;
      done.push((lang === 'hi' ? 'लेस ' : 'lace ') + money(lace));
    }
    if (b.cups_from === 'customer' || b.cups_from === 'shop') c.cupsFrom = b.cups_from;
    if (b.rush) c.rush = true;
    for (const dt of b.dates ?? []) {
      const iso = resolveWhen(today, dayFromWords(dt, spoken));
      if (!iso || iso < today) { c.dateUnclear = dt.words; continue; }
      c.dates.push({ iso, words: dt.words, by: dt.by, status: dt.status, kind: dt.kind });
    }
  }

  // Who gives the cups (₹80 from the shop's stock, free when she brings her own): either agent may have heard it.
  const cupsFrom = c.cupsFrom ?? (ds?.cups_from === 'customer' || ds?.cups_from === 'shop' ? ds.cups_from : undefined);
  if (cupsFrom) {
    c.cupsFrom = cupsFrom;
    const it = group(activeGarment); it.requirements = { ...it.requirements, cups: 'yes' } as Requirements;
    done.push(cupsFrom === 'shop' ? (lang === 'hi' ? 'कप दुकान से' : 'cups from the shop') : (lang === 'hi' ? 'कप ग्राहक के' : "customer's own cups"));
  }

  // ---- customer ----
  const cu = out.customer;
  if (cu) {
    if (cu.name) {
      const said = heard + ' ' + partsText;
      let name = cu.name;
      let gr = readableName(name) ? groundName(name, said) : { ok: false, why: 'not in Latin or Devanagari letters' };
      if (!gr.ok) {
        // The agent's spelling failed the check: fall back to the word said right before "ji / didi / aunty".
        const fb = fallbackName(cu.heard, said);
        if (fb) { rejected.push(`name "${cu.name}": ${gr.why}; used "${fb.name}" as heard`); name = fb.name; gr = { ok: true, heardAs: fb.heardAs }; }
      }
      if (gr.ok) { c.customer = { name: plainName(name), heardAs: gr.heardAs, status: cu.status, area: cu.area ?? undefined }; done.push('{name}'); }
      else { c.customer = { unclear: true, rejected: gr.why }; rejected.push(`name "${cu.name}": ${gr.why}`); }
    } else if (cu.unclear) c.customer = { unclear: true };
    if (cu.phone_words) {
      const phone = phoneFrom(cu.phone_words);
      const heardDigits = normalize(heard).replace(/\D/g, '') + numbersIn(heard).filter(Number.isInteger).join('');
      if (phone && (heardDigits.includes(phone) || phoneFrom(heard) === phone)) { c.phone = phone; done.push(lang === 'hi' ? 'फ़ोन नंबर' : 'phone number'); }
      else c.phoneUnclear = true;
    }
    if (cu.area && !c.customer?.unclear) c.customer = { ...c.customer, area: cu.area };
  }

  // ---- book ----
  if (out.book && out.book.action !== 'unknown') {
    const amount = out.book.amount !== null || out.book.amount_words ? grounded(out.book.amount, out.book.amount_words) : undefined;
    c.book = { ...out.book, amount: amount ?? null };
  }

  // ---- the app's own reader as the silent fallback ----
  // A specialist that failed (every model busy or down), or a sentence the orchestrator gave to no agent although it is
  // neither small talk nor a yes/no: the rules engine Naap ran on before the agents reads those words, so a date or a
  // measurement said in a busy minute is not lost (seen in a test call: the billing agent failed on "20 tarikh tak
  // chahiye" and the order closed without a delivery date). Only what that reader is sure of, through the same checks.
  const failed = new Set(run.trace.filter(x => x.failed && x.agent !== 'orchestrator').map(x => x.agent));
  const unrouted = !route.parts.length && !route.small_talk && (route.control ?? 'none') === 'none';
  const rulesText = unrouted ? heard : route.parts.filter(p => failed.has(p.agent)).map(p => p.text).join(' , ');
  if (rulesText.trim()) {
    const want = (agent: string) => unrouted || failed.has(agent);
    const p = parse(rulesText, new Date(today + 'T10:00:00'));
    const read: string[] = [];
    if (want('measurement') && !QUARTER.test(rulesText)) for (const it of p.items) for (const [f, v] of Object.entries(it.measurements) as [FieldKey, number][]) {
      if (!spoken.some(x => near(x, v)) || clothMeters.some(x => near(x, v))) continue;
      const g = it.garment && heardGarment(it.garment, heard) ? it.garment : activeGarment;
      measure(f, v, 'set', g); read.push(`${f} ${v}`);
    }
    if (want('billing')) {
      if (p.delivery && p.delivery >= today && !c.dates.length) { c.dates.push({ iso: p.delivery, words: rulesText, by: 'unknown', status: 'asked', kind: 'delivery' }); read.push(`delivery ${p.delivery}`); }
      if (p.price !== undefined && c.price === undefined && p.price > 0 && p.price <= 200000 && spoken.some(x => near(x, p.price!))) { c.price = p.price; done.push((lang === 'hi' ? 'सिलाई ' : 'stitching ') + money(p.price)); read.push(`price ${p.price}`); }
      if (p.advance !== undefined && c.advance === undefined && p.advance >= 0 && p.advance <= 200000 && spoken.some(x => near(x, p.advance!))) { c.advance = p.advance; done.push((lang === 'hi' ? 'एडवांस ' : 'advance ') + money(p.advance)); read.push(`advance ${p.advance}`); }
    }
    if (want('customer') && p.phone && !c.phone && /^\d{10}$/.test(p.phone)) { c.phone = p.phone; done.push(lang === 'hi' ? 'फ़ोन नंबर' : 'phone number'); read.push('phone'); }
    if (read.length) rejected.push(`${unrouted ? 'no agent was given this sentence' : [...failed].join(', ') + ' failed'}: the app's own reader took ${read.join(', ')}`);
  }

  // Every garment named is opened on the slip, in the order said ("blazer aur pant": both, the blazer first).
  for (const g of c.garments) if (!groups.has(g)) group(g);
  c.writes = [...groups.values()].filter(w => {
    const it = w.result.items[0];
    return Object.keys(it.measurements).length || it.requirements || w.garment;
  }).sort((a, b) => order(a.garment) - order(b.garment));
  const fresh = c.garments.filter(g => g !== d.items[d.active]?.garment && !done.includes(spokenGarment(g, lang)));
  done.unshift(...fresh.map(g => spokenGarment(g, lang)));
  const anything = c.writes.length || c.price !== undefined || c.advance !== undefined || c.dates.length || c.customer || c.phone || c.book
    || c.relativeMissing.length || c.outOfRange.length || c.repeatLast || c.sameDesign || c.dateUnclear;
  c.ignored = !anything && !dropped.length && c.control === 'none' && (route.small_talk || !route.parts.length);
  return c;
}

const YES_NO: [Extract<Feature, 'lining' | 'cups' | 'lace' | 'cuffs'>, RegExp][] = [
  ['lining', /\b(?:lining|astar|aster)\b|अस्तर/iu],
  ['cups', /\bcups?\b|(?<![\p{L}\p{M}])कप(?![\p{L}\p{M}])/iu],
  ['lace', /\blace\b|(?<![\p{L}\p{M}])लेस(?![\p{L}\p{M}])/iu],
  ['cuffs', /\bcuffs?\b|कफ़|(?<![\p{L}\p{M}])कफ(?![\p{L}\p{M}])/iu],
];
const NO_WORD = /\b(?:no|not|without|nahi|nahin|nai|mat|bina)\b|नहीं|मत|बिना/iu;
/** "lining yes" / "astar nahi" / "बिना कप" as a design note → the matching yes/no choice (one feature only). */
export function yesNoNote(text: string): { key: 'lining' | 'cups' | 'lace' | 'cuffs'; value: 'yes' | 'no' } | undefined {
  const hits = YES_NO.filter(([, re]) => re.test(text));
  if (hits.length !== 1) return undefined;
  return { key: hits[0][0], value: NO_WORD.test(text) ? 'no' : 'yes' };
}

const DROP_AFTER = ['nahi', 'nahin', 'nai', 'mat', 'hatao', 'hata', 'hataiye', 'hatana', 'hatado', 'remove', 'cancel', 'delete', 'nahi chahiye',
  'हटाओ', 'हटा', 'हटाइए', 'हटाना', 'नहीं', 'मत', 'कैंसल', 'रद्द'];
const DROP_BEFORE = ['remove', 'delete', 'cancel', 'hatao', 'हटाओ', 'bina', 'बिना', 'no'];
const GARMENT_FILLER = ['ka', 'ki', 'ke', 'ko', 'wala', 'wali', 'wale', 'bhi', 'to', 'abhi', 'the', 'a', 'this', 'that', 'yeh', 'ye', 'vo', 'woh',
  'का', 'की', 'के', 'को', 'वाला', 'वाली', 'वाले', 'भी', 'तो', 'अभी', 'ये', 'यह', 'वो'];
const nset = (xs: string[]) => new Set(xs.map(x => normalize(x)));
const DROP_A = nset(DROP_AFTER), DROP_B = nset(DROP_BEFORE), FILL = nset(GARMENT_FILLER);
/** Garments named with a no / remove word right next to them: "blouse nahi", "blouse hata do", "remove the shirt". */
export function droppedGarments(heard: string): string[] {
  const toks = normalize(heard).replace(/[,.!?।|;:]/gu, ' , ').split(/\s+/u).filter(Boolean);
  const keyOf = (t: string) => Object.keys(GARMENT_WORDS).find(k => GARMENT_WORDS[k].some(w => { const n = normalize(w); return t === n || t === n + 's'; }));
  const out: string[] = [];
  toks.forEach((t, i) => {
    const g = keyOf(t);
    if (!g) return;
    let j = i + 1; while (j < toks.length && FILL.has(toks[j])) j++;
    let k = i - 1; while (k >= 0 && FILL.has(toks[k])) k--;
    if ((j < toks.length && DROP_A.has(toks[j])) || (k >= 0 && DROP_B.has(toks[k]))) { if (!out.includes(g)) out.push(g); }
  });
  return out;
}
