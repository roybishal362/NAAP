import { garmentPrices } from './itemPrices.ts';
import { materialAt } from './materialSpeech.ts';
import { needsOrderTotal, type Material } from './billing.ts';
import { spokenChoices, type Requirements } from './requirements.ts';
import { foldNumbers, joinPhone, type Tok } from './numbers.ts';
import {
  FIELDS, GARMENTS, WEEKDAYS, META, RELATIVE_DAYS, CONFIRM_WORDS, DENY_WORDS, FINISH_WORDS,
  REMOVE_WORDS, LOOKUP_WORDS, FILLERS, type FieldKey,
} from './vocab.ts';
import { getMyWords, myAlso, myWordsVersion } from './words.ts';

export type Measurements = Partial<Record<FieldKey, number>>;
export interface Item {
  quantity?: number;
  pieceMeasurements?: Record<number,Measurements>;
  clothPhotoId?: string;
  piecePhotos?: import('./piecePhotos.ts').PiecePhoto[];
  groupId?: string;
  sketch?: number[][][];
  price?: number; decisions?: import('./decisions.ts').GarmentDecision[]; referencePhotoId?: string; referenceDetail?: string; garment?: string; design?: string; catalogueTitle?: string; requirements?: Requirements; measurements: Measurements }
export type Intent = 'order' | 'confirm' | 'deny' | 'finish' | 'lookup' | 'remove' | 'empty';

export interface ParseResult {
  unitQuote?:{count:number;rate:number;total:number};
  workGroupId?:string;
  workPiece?:number;
  batchPlan?: import('./batchPlan.ts').BatchPlan;
  batchLang?: import('./format.ts').Lang;
  intent: Intent;
  name?: string;
  phone?: string;
  items: Item[];
  price?: number;
  itemPrices?: { garment: string; price: number }[];
  advance?: number;
  shipping?: number;
  materials?: Material[];
  delivery?: string; // ISO yyyy-mm-dd
  notes?: string;
  removals: FieldKey[];
  lookupName?: string;
  lastMeasurement?: FieldKey; // Last value assigned on the final garment in speech order.
  warnings: string[];
}

// Plausible ranges in inches. Outside the range we still keep the value but warn ("check").
export const RANGES: Record<FieldKey, [number, number]> = {
  chest: [16, 70], upper_chest: [16, 70], waist: [14, 70], hip: [16, 80], shoulder: [8, 26], length: [6, 72],
  sleeve_length: [2, 36], sleeve_round: [5, 26], armhole: [8, 32], neck_front: [1, 16], neck_back: [1, 16], neck: [8, 26],
  bottom: [4, 34], thigh: [10, 44], knee: [8, 32], calf: [6, 26], wrist: [4, 14], point: [4, 16], collar: [10, 24],
  stomach: [20, 70], back_width: [10, 24], cuff: [6, 14], inseam: [18, 40], rise: [7, 16], half_length: [4, 40], slit: [2, 30],
};

export function normalize(text: string): string {
  return text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[०-९]/g, digit => String(digit.charCodeAt(0) - 0x0966))
    .replace(/[০-৯]/g, digit => String(digit.charCodeAt(0) - 0x09E6))   // Bengali digits ৩৪ → 34
    .replace(/(\d+)\s*([¼½¾])/gu, (_, n, f) => String(Number(n)+({'¼':.25,'½':.5,'¾':.75} as Record<string,number>)[f]))
    .replace(/(\d+)\s+(1\/2|1\/4|3\/4)(?![/\d])/g, (_, n, f) => String(Number(n)+({'1/2':.5,'1/4':.25,'3/4':.75} as Record<string,number>)[f]))
    .replace(/़/g, '')          // nukta
    .replace(/ँ/g, 'ं')    // chandrabindu → anusvara
    .replace(/(\d)(?=cm\b|mm\b|inches\b|inch\b|सेमी|इंच)/giu, '$1 ')
    .replace(/₹\s*/g, ' ')
    .replace(/(\d),(\d{3})/g, '$1$2') // 1,200 → 1200
    .replace(/(\d)\.(\d)/g, '$1§$2')  // protect decimals
    .replace(/[,.!?;:।|"“”'‘’()\-–—/]+/g, ' ')
    .replace(/§/g, '.')
    .replace(/(\d)([a-zऀ-ॿ])/g, '$1 $2') // "34inch" → "34 inch"
    .replace(/([a-zऀ-ॿ])(\d)/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim();
}

// “15 दिसंबर को डिलीवरी”: a day with a month name.
const MONTHS: string[][] = [
  ['january', 'jan', 'जनवरी'], ['february', 'feb', 'फरवरी', 'फ़रवरी'], ['march', 'मार्च'], ['april', 'अप्रैल', 'अप्रेल'],
  ['may', 'मई'], ['june', 'जून'], ['july', 'जुलाई'], ['august', 'aug', 'अगस्त'], ['september', 'sept', 'सितंबर', 'सितम्बर'],
  ['october', 'oct', 'अक्टूबर', 'अक्तूबर'], ['november', 'nov', 'नवंबर', 'नवम्बर'], ['december', 'dec', 'दिसंबर', 'दिसम्बर', 'disambar'],
];

type SpanKind = 'material' | 'quantity' | 'shipping' | 'noAdvance' | 'requestNote' | 'requirement' | 'field' | 'garment' | 'price' | 'advance' | 'delivery' | 'phonekw' | 'namekw' | 'note' | 'rupee'
  | 'weekday' | 'relday' | 'nextweek' | 'tareekh' | 'month' | 'confirm' | 'deny' | 'finish' | 'remove' | 'lookup' | 'correction' | 'filler';
interface Phrase { words: string[]; kind: SpanKind; value: string }

/**
 * Latin spellings vary from tailor to tailor and from recognizer to recognizer: chhati / chati / chaati, baju / bazu / baaju,
 * theek / thik, poori / puri. Words are compared after folding the usual variants together, on both sides, so one
 * entry in the list covers all its spellings.
 */
const foldCache = new Map<string, string>();
export function fold(t: string): string {
  if (!/^[a-z]+$/.test(t)) return t;
  let r = foldCache.get(t);
  if (r === undefined) {
    r = t.replace(/chh/g, 'ch').replace(/ph/g, 'f').replace(/z/g, 'j').replace(/w/g, 'v')
      .replace(/ee|ii/g, 'i').replace(/oo|uu/g, 'u').replace(/(.)\1+/g, '$1').replace(/([kgjtdbp])h/g, '$1');
    foldCache.set(t, r);
  }
  return r;
}
const foldWords = (s: string) => normalize(s).split(' ').map(fold);

function buildPhrases(): Phrase[] {
  const p: Phrase[] = [];
  const push = (list: string[], kind: SpanKind, value = '') => list.forEach((s) => p.push({ words: foldWords(s), kind, value: value || s }));
  FIELDS.forEach((f) => push(f.syn, 'field', f.key));
  // This shop's own words win over the general list when both claim a word.
  for (const [key, words] of myAlso()) push(words, 'field', key);
  GARMENTS.forEach((g) => {
    push(g.syn, 'garment', g.key);
    push([g.key === 'sherwani' ? 'sherwanis' : g.key + 's'], 'garment', g.key);
  });
  push(['no advance','without advance','advance nahi','advance nahin','advance nahi liya','no deposit','zero advance','कोई एडवांस नहीं','एडवांस नहीं','बिना एडवांस','अग्रिम नहीं','অগ্রিম নেই'], 'noAdvance');
  push(META.shipping, 'shipping');
  push(['quantity','piece count','pieces','piece','pcs','पीस','नग','मात्रा','সংখ্যা'], 'quantity');
  push(META.price, 'price'); push(META.advance, 'advance'); push(META.delivery, 'delivery');
  push(META.phone, 'phonekw'); push(META.name, 'namekw'); push(META.note, 'note'); push(META.rupee, 'rupee');
  Object.entries(WEEKDAYS).forEach(([w, d]) => push([w], 'weekday', String(d)));
  Object.entries(RELATIVE_DAYS).forEach(([w, d]) => push([w], 'relday', String(d)));
  push(['agle hafte', 'next week', 'agla hafta', 'अगले हफ्ते', 'अगले हफ़्ते', 'अगले सप्ताह'], 'nextweek');
  push(['tareekh', 'tarikh', 'taareekh', 'date', 'तारीख', 'तारीख़', 'डेट'], 'tareekh');
  MONTHS.forEach((names, m) => push(names, 'month', String(m)));
  push(CONFIRM_WORDS, 'confirm'); push(DENY_WORDS, 'deny'); push(FINISH_WORDS, 'finish');
  push(['actually','sorry','i mean','nope','nhi','सॉरी'], 'correction');
  push(REMOVE_WORDS, 'remove'); push(LOOKUP_WORDS, 'lookup'); push(FILLERS, 'filler');
  // Longest first so multi-word phrases win; on a tie this shop's words come first (stable sort keeps push order for the same length,
  // so custom words are listed before the garment/meta lists but after the built-in fields; make them win explicitly).
  const mine = new Set(Object.keys(getMyWords()));
  return p.sort((a, b) => b.words.length - a.words.length || Number(mine.has(b.value) && b.kind === 'field') - Number(mine.has(a.value) && a.kind === 'field'));
}
let phraseCache: Phrase[] | undefined; let phraseVersion = -1;
const phrases = () => { if (!phraseCache || phraseVersion !== myWordsVersion()) { phraseCache = buildPhrases(); phraseVersion = myWordsVersion(); } return phraseCache; };

interface Span { material?: Material; kind: SpanKind | 'number' | 'phone' | 'word'; value: string; n?: number; weak?: boolean; requestKey?: keyof Requirements; i: number; /** the words as spoken */ raw?: string }

function spanify(toks: Tok[]): Span[] {
  const spans: Span[] = [];
  let i = 0;
  while (i < toks.length) {
    const material = materialAt(toks,i);
    if (material) {
      spans.push({kind:'material',value:'',i,material:material.line});
      i = material.end; continue;
    }
    const tk = toks[i];
    if (tk.n !== undefined) { spans.push({ kind: 'number', value: tk.t, n: tk.n, weak: tk.weak, i }); i++; continue; }
    if (tk.t.startsWith('ph:')) { spans.push({ kind: 'phone', value: tk.t.slice(3), i }); i++; continue; }
    let matched: Phrase | undefined;
    for (const ph of phrases()) {
      if (ph.words.every((w, k) => toks[i + k] && toks[i + k].n === undefined && fold(toks[i + k].t) === w)) { matched = ph; break; }
    }
    if (matched) {
      // “कमर का नाप” introduces a value. “प्रिया का नाप” asks for a customer.
      const describesField = matched.kind === 'lookup' && spans.at(-1)?.kind === 'field'
        && ['naap','नाप','measurement'].map(fold).includes(matched.words.at(-1)!);
      spans.push({kind:describesField ? 'filler' : matched.kind, value:matched.value, i, raw:toks.slice(i, i + matched.words.length).map(t => t.t).join(' ')});
      i += matched.words.length;
      continue;
    }
    spans.push({ kind: 'word', value: tk.t, i }); i++;
  }
  return spans;
}

const STOP_KINDS = new Set(['material','quantity','noAdvance','shipping','requestNote', 'requirement', 'field', 'garment', 'price', 'advance', 'delivery', 'phonekw', 'namekw', 'note', 'weekday', 'relday', 'nextweek', 'month', 'confirm', 'deny', 'finish', 'remove', 'lookup', 'correction']);
const countedUnit=/^(?:बजे|baje|नंबर|number|no|दिन|din|तारीख|तारीख़|tarikh|साल|saal|मिनट|minute|minutes|घंटे|घंटा|ghante|डिग्री|degree|लोग|log|हजार|हज़ार|hazar|बार|किलो|kilo|रुपये|रुपए|rupaye|rupees|साड़ियां|पीस|piece|जनवरी|फरवरी|मार्च|अप्रैल|मई|जून|जुलाई|अगस्त|सितंबर|सितम्बर|अक्टूबर|नवंबर|नवम्बर|दिसंबर|दिसम्बर|january|february|march|april|june|july|august|september|october|november|december)$/u;
const centimetres=/^(?:cm|centimet(?:er|re)s?|सेंटीमीटर|सेंटी|सेमी)$/iu;
const correctionFillers = new Set(['it','s','its','is','make','that','now','ab','thi','tha','थी','था','अब','यह','ये','तो','रखो','करो']);

// Match style phrases before folding numbers: “three-quarter sleeves” describes a cut.
const requests = spokenChoices.flatMap(([key,choice,phrases]) => phrases.map((phrase) => ({
  words:normalize(phrase).split(' '), key, choice,
}))).sort((a,b) => b.words.length - a.words.length);
const negatives = new Set(['no','not','nahi','nahin','nhi','नहीं','नही']);

function orderSpans(words: string[]) {
  const spans: Span[] = [];
  let start = 0;
  const flush = (end: number) => spans.push(...spanify(foldNumbers(joinPhone(words.slice(start,end)))));
  for (let i = 0; i < words.length; i++) {
    const negated = negatives.has(words[i]);
    const findAt = (at: number) => requests.find((r) => r.words.every((w,j) => words[at+j] === w));
    const direct = findAt(i);
    const phrase = direct ?? (negated ? findAt(i+1) : undefined);
    const ambiguous = !direct && words[i] === 'breast' && /^cuffs?$/.test(words[i+1] ?? '');
    if (!phrase && !ambiguous) continue;
    flush(i);
    let end = ambiguous ? i+2 : i+phrase!.words.length+(direct ? 0 : 1);
    const modifiers = ['hona','honi','chahiye','chaiye','होना','होनी','चाहिए','है'];
    while (modifiers.includes(words[end])) end++;
    const either = ['ki','ya','or','कि','या'].includes(words[end]) && negatives.has(words[end+1]);
    const rejected = negatives.has(words[end]) && !findAt(end) && !findAt(end+1);
    if (either) end += 2;
    else if (rejected) end++;
    if (ambiguous || !direct || either || rejected) {
      spans.push({kind:'requestNote', value:words.slice(i,end).join(' '), i, requestKey:phrase?.key});
    } else {
      spans.push({kind:'requirement',value:direct.key + ':' + direct.choice,i,raw:words.slice(i,end).join(' ')});
    }
    start = end;
    i = end-1;
  }
  flush(words.length);
  return spans;
}

function isoDate(d: Date) {
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function titleCase(s: string) {
  return s.split(' ').map((w) => (/^[a-z]/.test(w) ? w[0].toUpperCase() + w.slice(1) : w)).join(' ');
}

/** "half length" would be read as the number ½; "sleeve 22 round 9" names the sleeve's round. Both are tailor talk for a field. */
function tailorPhrases(norm: string) {
  return norm
    .replace(/(?:^|\s)(?:half|haf|hf)\s+(?:length|lambai|lamba)(?=\s|$)/g, ' adhi lambai')
    .replace(/(^|\s)(sleeves?|baju|bazu|bahu|baaju)\s+(\d+(?:\.\d+)?)\s+(round|ghera|golai|gol)(?=\s|$)/g, '$1$2 $3 sleeve round')
    .trim();
}

export function parse(text: string, today: Date = new Date()): ParseResult {
  const res: ParseResult = { intent: 'order', items: [], removals: [], warnings: [] };
  const norm = normalize(text);
  if (!norm) { res.intent = 'empty'; return res; }
  const instruction = text.trim().match(/^(?:instructions?|निर्देश)\s*[:：]?\s+(.+)$/iu);
  if (instruction) {
    res.items.push({ measurements: {}, requirements: { instructions: instruction[1].trim() } });
    return res;
  }
  const spans = orderSpans(tailorPhrases(norm).split(' '));
  const meaningful = spans.filter((s) => s.kind !== 'filler');

  const hasRequest = meaningful.some((s) => s.kind === 'requirement' || s.kind === 'requestNote');
  // ---- short intents ----
  if (!hasRequest && meaningful.length <= 3 && meaningful.some((s) => s.kind === 'confirm') && !meaningful.some((s) => s.kind === 'field' || s.kind === 'number' || s.kind === 'deny')) { res.intent = 'confirm'; return res; }
  if (!hasRequest && meaningful.length <= 3 && meaningful.some((s) => s.kind === 'finish') && !meaningful.some((s) => s.kind === 'field' || s.kind === 'number')) { res.intent = 'finish'; return res; }
  if (!hasRequest && meaningful.length > 0 && meaningful.length <= 3 && meaningful.some((s) => s.kind === 'deny') && !meaningful.some((s) => s.kind === 'field' || s.kind === 'number')) { res.intent = 'deny'; return res; }

  // ---- lookup: "Priya ka naap" / "naap dikhao Priya" ----
  const lk = spans.findIndex((s) => s.kind === 'lookup');
  if (lk >= 0 && !(meaningful.some(s => s.kind === 'field') && meaningful.some(s => s.kind === 'number'))) {
    const before = spans.slice(0, lk).filter((s) => s.kind === 'word').map((s) => s.value);
    const after = spans.slice(lk + 1).filter((s) => s.kind === 'word').map((s) => s.value);
    const nm = (before.length ? before.slice(-2) : after.slice(0, 2)).join(' ');
    if (nm) { res.intent = 'lookup'; res.lookupName = titleCase(nm); return res; }
  }

  const used = new Set<number>(); // indices into spans consumed as values
  // Prefer a strong number before the next keyword; fall back to a weak one ("do", "saath") only if none.
  const nextNumber = (from: number, allowWeak = true): number => {
    let weakIdx = -1;
    for (let k = from + 1; k < spans.length; k++) {
      const s = spans[k];
      if (STOP_KINDS.has(s.kind)) break;
      if (s.kind === 'number' && !used.has(k)) {
        if (!s.weak) return k;
        if (weakIdx < 0) weakIdx = k;
      }
    }
    return allowWeak ? weakIdx : -1;
  };
  const prevNumber = (from: number): number => {
    for (let k = from - 1; k >= 0; k--) {
      const s = spans[k];
      if (s.kind === 'number' && !used.has(k) && !s.weak) return k;
      if (s.kind === 'filler' || s.kind === 'rupee' || s.kind === 'word' && k === from - 1) continue;
      return -1;
    }
    return -1;
  };

  // Some tailors say the number first: "34 chhati, 28 kamar, 15 kandha". When the phrase opens with a number and ends on a
  // keyword, every number belongs to the keyword AFTER it. Field-first speech ("chhati 34 kamar 28") is read as before.
  const lineup = spans.filter((s) => (s.kind === 'number' && !s.weak) || s.kind === 'field' || s.kind === 'price' || s.kind === 'advance' || s.kind === 'month' || s.kind === 'tareekh');
  const valueFirst = lineup.length >= 2 && lineup[0].kind === 'number' && lineup.at(-1)!.kind !== 'number' && lineup.some((s) => s.kind === 'field');
  const numberFor = (k: number, allowWeak = true) => {
    let v = valueFirst ? prevNumber(k) : nextNumber(k, allowWeak);
    if (v < 0) v = valueFirst ? nextNumber(k, allowWeak) : prevNumber(k);
    return v;
  };

  // ---- remove: "chest hatao" ----
  if (spans.some((s) => s.kind === 'remove')) {
    spans.filter((s) => s.kind === 'field').forEach((s) => res.removals.push(s.value as FieldKey));
    if (res.removals.length) { res.intent = 'remove'; return res; }
  }

  let current: Item = { measurements: {} };
  res.items.push(current);
  let sawField = false;

  for (let k = 0; k < spans.length; k++) {
    const s = spans[k];
    switch (s.kind) {
      case 'material':
        if (s.material) (res.materials ??= []).push(s.material);
        else res.warnings.push('incomplete-material');
        break;
      case 'noAdvance': res.advance = 0; break;
      case 'quantity': {
        // “3 pieces” belongs to the current garment; “quantity 3” is the other common order.
        const prev = spans[k-1];
        const v = prev?.kind === 'number' && !used.has(k-1) ? k-1 : nextNumber(k);
        const count = v >= 0 ? spans[v].n : undefined;
        if (count !== undefined && Number.isInteger(count) && count > 0 && count <= 999) {
          used.add(v); current.quantity = count;
        }
        break;
      }
      case 'requestNote': {
        const instructions = [current.requirements?.instructions, s.value].filter(Boolean).join(', ');
        current.requirements = { ...current.requirements, instructions };
        if (s.requestKey) current.requirements[s.requestKey] = undefined;
        break;
      }
      case 'requirement': {
        const [key, choice] = s.value.split(':');
        current.requirements = { ...current.requirements, [key]: choice };
        break;
      }
      case 'garment': {
        if (current.garment && current.garment !== s.value) {
          current = {garment:s.value, measurements:{}};
          res.items.push(current);
          delete res.lastMeasurement;
        }
        else current.garment = s.value;
        const count = spans[k-1];
        if (count?.kind === 'number' && !used.has(k-1) && (k === 1 || ['word','filler','garment'].includes(spans[k-2].kind)) &&
          Number.isInteger(count.n) && count.n! > 0 && count.n! <= 999) {
          current.quantity = count.n; used.add(k-1);
        }
        break;
      }
      case 'field': {
        sawField = true;
        const key = s.value as FieldKey;
        let v = numberFor(k);
        if (v >= 0) {
          // A speaker can revise one number and continue with the next field in the same breath.
          let cursor = Math.max(k,v) + 1;
          const skipFillers = () => {
            while (cursor < spans.length && (spans[cursor].kind === 'filler' || correctionFillers.has(spans[cursor].value) || centimetres.test(spans[cursor].value))) cursor++;
          };
          skipFillers();
          while (spans[cursor]?.kind === 'deny' || spans[cursor]?.kind === 'correction') {
            cursor++;
            skipFillers();
            if (spans[cursor]?.kind !== 'number' || spans[cursor].weak) break;
            used.add(v);
            v = cursor++;
            skipFillers();
          }
          const alternative = spans[cursor];
          if (alternative && ['or','या','ya'].includes(alternative.value) && spans[cursor + 1]?.kind === 'number') {
            res.warnings.push('unassigned-number');
            break;
          }
          used.add(v);
          const unit=spans[v+1]?.raw ?? spans[v+1]?.value ?? '';
          if (countedUnit.test(unit)) break;
          const before=spans[v-1]?.raw ?? spans[v-1]?.value ?? '';
          const metric=centimetres.test(unit) || v>k+1 && centimetres.test(before);
          const val=metric ? Math.round(spans[v].n! / 2.54 * 4) / 4 : spans[v].n!;
          if (metric) res.warnings.push('converted-cm');
          current.measurements[key] = val;
          res.lastMeasurement = key;
          const [lo, hi] = RANGES[key];
          if (val < lo || val > hi) res.warnings.push(`check:${key}`);
        }
        break;
      }
      case 'shipping': case 'price': case 'advance': {
        const v = numberFor(k, false);
        if (v >= 0) { used.add(v); res[s.kind] = spans[v].n!; }
        break;
      }
      case 'rupee': {
        const v = prevNumber(k);
        if (v >= 0 && res.price === undefined) {
          // "200 rupaye advance" is handled by the advance keyword; only take it as price if no advance word follows.
          const nxt = spans[k + 1];
          if (!nxt || !['advance','shipping'].includes(nxt.kind)) { used.add(v); res.price = spans[v].n!; }
        }
        break;
      }
      case 'phone': res.phone = s.value; break;
      case 'weekday': {
        const target = Number(s.value);
        const d = new Date(today); const diff = ((target - d.getDay()) + 7) % 7 || 7;
        d.setDate(d.getDate() + diff); res.delivery = isoDate(d);
        break;
      }
      case 'relday': {
        if (s.value !== '0' || spans.some((x) => x.kind === 'delivery')) {
          const d = new Date(today); d.setDate(d.getDate() + Number(s.value)); res.delivery = isoDate(d);
        }
        break;
      }
      case 'nextweek': { const d = new Date(today); d.setDate(d.getDate() + 7); res.delivery = isoDate(d); break; }
      case 'tareekh': {
        const v = prevNumber(k) >= 0 ? prevNumber(k) : nextNumber(k);
        if (v >= 0) {
          const day = spans[v].n!;
          if (day >= 1 && day <= 31 && Number.isInteger(day)) {
            used.add(v);
            const d = new Date(today.getFullYear(), today.getMonth(), day);
            if (d < new Date(today.getFullYear(), today.getMonth(), today.getDate())) d.setMonth(d.getMonth() + 1);
            res.delivery = isoDate(d);
          }
        }
        break;
      }
      case 'month': {
        const v = prevNumber(k) >= 0 ? prevNumber(k) : nextNumber(k);
        if (v < 0) break;
        const day = spans[v].n!, month = Number(s.value);
        if (!Number.isInteger(day) || day < 1 || day > 31) break;
        used.add(v);
        const d = new Date(today.getFullYear(), month, day);
        if (d.getMonth() !== month) break;   // “31 फरवरी”
        if (d < new Date(today.getFullYear(), today.getMonth(), today.getDate())) d.setFullYear(d.getFullYear() + 1);
        res.delivery = isoDate(d);
        break;
      }
      case 'namekw': {
        const words: string[] = [];
        for (let m = k + 1; m < spans.length && words.length < 2 && spans[m].kind === 'word'; m++) words.push(spans[m].value);
        if (words.length) res.name = titleCase(words.join(' '));
        break;
      }
      case 'note': {
        // “डिज़ाइन बोट नेक, पीछे डोरी, बिना बाजू”: a design note runs on through style words like नेक / बाजू.
        // It ends at a measurement with its value (“कमर 30”), a new garment, money, a date, or another command.
        const words: string[] = [];
        for (let m = k + 1; m < spans.length; m++) {
          const sp = spans[m];
          if (sp.kind === 'field' && spans[m + 1]?.kind === 'number') break;
          if (sp.kind !== 'field' && sp.kind !== 'requirement' && sp.kind !== 'requestNote' && sp.kind !== 'filler' && STOP_KINDS.has(sp.kind)) break;
          words.push(sp.raw ?? sp.value);
        }
        if (words.length) res.notes = words.join(' ');
        break;
      }
    }
  }

  // Name = leading unknown words before anything recognised (max 2), if not given with "naam".
  const conversationalRequest = hasRequest && (
    ['requirement','requestNote'].includes(spans.find((s) => !['word','filler','deny'].includes(s.kind))?.kind ?? '') ||
    /^(?:i want|i need|please|mujhe|mujhko|मुझे|मुझको)(?:\s|$)/u.test(norm)
  );
  if (!res.name && !conversationalRequest) {
    const lead: string[] = [];
    for (const s of spans) {
      if (s.kind === 'word') { lead.push(s.value); if (lead.length === 2) break; continue; }
      if (s.kind === 'filler') continue;
      break;
    }
    if (lead.length) res.name = titleCase(lead.join(' '));
  }

  // Drop empty trailing items; merge a garment-less first item into the next one.
  res.items = res.items.filter((it, idx) => it.garment || it.quantity || it.requirements || Object.keys(it.measurements).length || idx === 0);
  if (!res.items[0].garment && !res.items[0].requirements && !Object.keys(res.items[0].measurements).length && res.items.length > 1) res.items.shift();

  if ((res.price!==undefined || res.advance!==undefined || res.shipping!==undefined) && needsOrderTotal(text)) {
    delete res.price; delete res.advance; delete res.shipping;
    res.warnings.push('order-total-needed');
  }

  { const ip = garmentPrices(text); if (ip.length) res.itemPrices = ip; }
  const hasData = res.items.some((it) => it.garment || it.quantity || it.requirements || Object.keys(it.measurements).length) || res.materials?.length || res.shipping !== undefined || res.name || res.phone || res.price !== undefined || res.advance !== undefined || res.delivery || res.notes;
  if (spans.some((s, i) => s.kind === 'number' && !s.weak && !used.has(i))) res.warnings.push('unassigned-number');
  if (!hasData && !sawField) res.intent = meaningful.some((s) => s.kind === 'deny') ? 'deny' : 'empty';
  return res;
}
