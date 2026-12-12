// Repairs speech-recognition spellings before parsing. Hindi recognizers write the same spoken word many ways
// (साढ़े / साड़े / साढ़ी / सारहे, बत्तीस / बतीस, तैंतालीस / तैतालीस) and sometimes glue words (हिपसाढ़े).
// Each token is folded to a phonetic skeleton and matched only against the tailoring lexicon, so ordinary
// conversation is left alone. Anything this layer changes still passes through the spoken check-back.
import { MULT, PREFIX, WEAK, WORDS } from './numbers.ts';
import { normalize, RANGES } from './parse.ts';
import { FIELDS, GARMENTS } from './vocab.ts';

const DEVANAGARI = /[ऀ-ॿ]/u;
const ASPIRATE: Record<string, string> = { ख:'क', घ:'ग', छ:'च', झ:'ज', ठ:'ट', ढ:'ड', थ:'त', ध:'द', फ:'प', भ:'ब' };
const VOWEL: Record<string, string> = { 'ी':'ि', 'ू':'ु', 'ै':'े', 'ौ':'ो', ई:'इ', ऊ:'उ', ऐ:'ए', औ:'ओ', आ:'ा' };
const MATRA = /[ािीुूृेैोौ]/u;

/** A spelling-insensitive key: vowel length, nasal marks, aspiration, doubled consonants and ड/र are folded. */
export function skeleton(word: string): string {
  let w = normalize(word).replace(/[ंँः़]/gu, '');
  // A final inherent “ह” is said like “ा”: तेरह ≈ तेरा, बारह ≈ बारा.
  w = w.replace(/([क-ह])ह$/u, (_, c) => c + 'ा');
  w = w.replace(/रह/gu, 'र');
  let out = '';
  for (const ch of w.replace(/्/gu, '')) {
    let c = ASPIRATE[ch] ?? VOWEL[ch] ?? ch;
    if (c === 'ड') c = 'र';
    if (c === out.at(-1) && !MATRA.test(c)) continue;
    out += c;
  }
  return out;
}

// Ordinary words whose skeleton equals a lexicon word: साथ (with) ≈ सात, तेरा (your) ≈ तेरह, नो (no) ≈ नौ.
const STOP = new Set(['साथ', 'बाजे', 'बाजा', 'बाजी', 'तेरा', 'तेरी', 'तेरे', 'नो', 'सारा', 'फोन', 'सब', 'दास', 'ताई', 'बार', 'आज',
  // Everyday words one letter away from a measurement name (found by sweeping 340 common words before a number):
  // in shop talk they are what was said, not a mishearing.
  'वाले', 'वाला', 'वाली', 'मेरा', 'मेरी', 'मेरे', 'शादी', 'काला', 'काले', 'काली', 'खुला', 'नीचे', 'नीचा', 'बाहर', 'बुरा', 'हफ्ता', 'हफ़्ता',
  'डोरी', 'सुनना', 'मोटी', 'मोटा', 'गोरी', 'बारे', 'खाली', 'थोड़ा', 'थोड़ी', 'पूरा', 'पूरी', 'सीधा', 'सीता', 'सोना', 'चांदी', 'कढ़ाई', 'गोटा',
  'मोती', 'गोली', 'गिला', 'गीला', 'कोला', 'बोला', 'चोला', 'झोला', 'ढोला', 'खोला', 'मोला', 'टोला', 'डोला', 'कोमल', 'कालू', 'बालू', 'भालू',
  'सीमा', 'घोड़ा', 'बेटी', 'बेटा', 'बेल्ट', 'गाड़ी', 'रंग', 'कमरे', 'कमरा', 'मम्मी', 'सब्जी']
  .map(w => normalize(w)));

const numberWords = new Map<string, string>();   // skeleton → canonical word
const collide = new Set<string>();
for (const [word, value] of Object.entries(WORDS)) {
  if (!DEVANAGARI.test(word) || WEAK.has(word)) continue;
  const key = skeleton(word), prior = numberWords.get(key);
  if (prior !== undefined && WORDS[prior] !== value) collide.add(key);
  else numberWords.set(key, normalize(word));
}
for (const key of collide) numberWords.delete(key);

const prefixKey = (w: string) => skeleton(w).replace(/[ािुेो]$/u, '');
const prefixWords = new Map<string, string>([['साढे', 'साढे'], ['सवा', 'सवा'], ['पौने', 'पौने']].map(([w, c]) => [prefixKey(w), c]));

const exact = new Set<string>([...Object.keys(WORDS), ...Object.keys(PREFIX), ...Object.keys(MULT)].map(w => normalize(w)));
const fieldWords = new Map<string, string>();    // skeleton → canonical word (Devanagari words of field and garment names)
const wholeFieldWords: [string, string][] = [];  // single-word synonyms eligible for one-letter fuzzy match
for (const syn of [...FIELDS.flatMap(f => f.syn), ...GARMENTS.flatMap(g => g.syn)]) {
  const words = normalize(syn).split(' ');
  for (const w of words) {
    exact.add(w);
    if (!DEVANAGARI.test(w) || w.length < 2 || ['का', 'की', 'के'].includes(w)) continue;
    fieldWords.set(skeleton(w), w);
  }
  if (words.length === 1 && DEVANAGARI.test(words[0]) && skeleton(words[0]).length >= 4) wholeFieldWords.push([skeleton(words[0]), words[0]]);
}

function distance(a: string, b: string) {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]; row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const keep = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = keep;
    }
  }
  return row[b.length];
}

type Kind = 'number' | 'field' | 'prefix';
// व and ब are interchangeable for many speakers and recognizers (वेस्ट ≈ बेस्ट); they cost nothing in fuzzy matching.
const loose = (key: string) => key.replace(/व/gu, 'ब');
function resolve(token: string, fuzzy: boolean): { word: string; kind: Kind } | undefined {
  if (!DEVANAGARI.test(token) || STOP.has(token)) return;
  const key = skeleton(token);
  const n = numberWords.get(key); if (n) return { word: n, kind: 'number' };
  const f = fieldWords.get(key); if (f) return { word: f, kind: 'field' };
  const p = prefixWords.get(prefixKey(token)); if (p) return { word: p, kind: 'prefix' };
  if (!fuzzy || key.length < 4) return;
  // One-letter fuzzy match, only when exactly one measurement is closest.
  const scored = wholeFieldWords.map(([k, w]) => ({ w, d: distance(loose(k), loose(key)), field: fieldOf(w) })).filter(c => c.d <= 1);
  const best = Math.min(...scored.map(c => c.d));
  const top = new Set(scored.filter(c => c.d === best).map(c => c.field));
  if (top.size !== 1) return;
  return { word: scored.find(c => c.d === best)!.w, kind: 'field' };
}
const fieldOf = (w: string) => FIELDS.find(f => f.syn.some(s => normalize(s) === w))?.key ?? w;

// Every spelling of every measurement word (several spellings can share one skeleton).
const fieldKeyOf = new Map(FIELDS.flatMap(f => f.syn.flatMap(syn => normalize(syn).split(' ').filter(w => DEVANAGARI.test(w) && !['का', 'की', 'के', 'आगे', 'पीछे'].includes(w)).map(w => [w, f.key] as const))));
const fieldWordSet = new Set([...FIELDS.flatMap(f => f.syn), ...GARMENTS.flatMap(g => g.syn)].flatMap(syn => normalize(syn).split(' ')).filter(w => DEVANAGARI.test(w) && !['का', 'की', 'के'].includes(w)));
const isNumber = (t: string | undefined) => t !== undefined && (/^\d+(\.\d+)?$/.test(t) ? Number(t) < 100 : t in WORDS && !WEAK.has(t));

/** Recognizers sometimes break one number into two words (“ग्या रहा” for ग्यारह). Join them back, but only right
 * after a measurement word or a fraction, and only when the joined word is a number and the pieces are not. */
function mergeSplitNumbers(words: string[]) {
  const out: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const a = words[i], b = words[i + 1], prev = out.at(-1) ?? '';
    const afterValueWord = fieldWordSet.has(prev) || prev in PREFIX || resolve(prev, true)?.kind === 'field' || resolve(prev, false)?.kind === 'prefix';
    if (b && afterValueWord && DEVANAGARI.test(a + b) && !isNumber(a) && !isNumber(b)) {
      const joined = numberWords.get(skeleton(a + b));
      if (joined) { out.push(joined); i++; continue; }
    }
    out.push(a);
  }
  return out;
}

// A Latin-script recognizer can insert an aspiration into an otherwise clear number ("kamar ikhtis").
// Fold only after an explicit measurement and only when every dictionary spelling agrees on the value.
const latinNumberKey=(w:string)=>w.replace(/([kgtjdpb])h/gu,'$1').replace(/ee|ii/gu,'i').replace(/oo|uu/gu,'u').replace(/(.)\1+/gu,'$1');
const latinValues=new Map<string,number|null>();
for (const [word,n] of Object.entries(WORDS)) {
  if (!/^[a-z]+$/u.test(word)) continue;
  const key=latinNumberKey(word);
  latinValues.set(key,latinValues.has(key) && latinValues.get(key)!==n ? null : n);
}
const measureTokens=new Set(FIELDS.flatMap(f=>[f.en,f.hi,...f.syn].map(normalize)));

/** Rewrites a normalized transcript so the tailoring parser sees canonical words. */
export function repairTranscript(text: string): string {
  const input = mergeSplitNumbers(normalize(text).split(' ').filter(Boolean));
  const tokens: string[] = [];
  const prefixes = new Map<number, string>();   // fuzzy fraction prefixes, applied only before a number
  input.forEach((raw, i) => {
    const token = raw.replace(/ः$/u, raw === 'छः' ? 'ः' : '');
    if (exact.has(token) || STOP.has(token)) { tokens.push(token); return; }
    if (i>0 && /^[a-z]{4,}$/u.test(token) && measureTokens.has(input[i-1])) {
      const n=latinValues.get(latinNumberKey(token));
      if (typeof n==='number' && n>=10 && n<100) {tokens.push(String(n));return;}
    }
    // Fuzzy field matches need a value close behind, so “कमरा” (room) in chatter stays a room.
    // The value must belong to this word: “डोरी कमर 30” has a value ahead, but it is कमर's, so डोरी stays डोरी.
    let valueAhead = false;
    for (const t of input.slice(i + 1, i + 3)) {
      const kind = resolve(t, false)?.kind;
      if (kind === 'field') break;
      if (isNumber(t) || t in PREFIX || kind !== undefined) { valueAhead = true; break; }
    }
    const hit = resolve(token, valueAhead || input.length <= 2 && i === input.length - 1);
    if (hit?.kind === 'prefix') { prefixes.set(tokens.length, hit.word); tokens.push(token); return; }
    if (hit) { tokens.push(hit.word); return; }
    // Glued words: हिपसाढ़े → हिप साढ़े, बैकनेक → बैक नेक.
    const chars = Array.from(token);
    let split: string[] | undefined;
    for (let k = 2; k <= chars.length - 2 && !split; k++) {
      const left = chars.slice(0, k).join(''), right = chars.slice(k).join('');
      const l = exact.has(left) ? { word: left, kind: 'field' as Kind } : resolve(left, false);
      const r = exact.has(right) ? { word: right, kind: 'field' as Kind } : resolve(right, false);
      if (l && r && !(l.kind === 'prefix' && r.kind === 'prefix')) split = [l.word, r.word];
    }
    if (split) tokens.push(...split); else tokens.push(token);
  });
  // Right after साढ़े/सवा/पौने a number must follow, so a one-letter slip (ग्आरह) can be read as the nearest number.
  for (let i = 0; i + 1 < tokens.length; i++) {
    const isPrefix = tokens[i] in PREFIX || prefixes.has(i) || fieldWordSet.has(tokens[i]) && i + 2 >= tokens.length;
    if (!isPrefix || isNumber(tokens[i + 1]) || !DEVANAGARI.test(tokens[i + 1])) continue;
    const key = skeleton(tokens[i + 1]);
    if (key.length < 3) continue;
    let near = [...numberWords].filter(([k]) => distance(k, key) <= 1);
    // Recognizers rarely get the first sound wrong: prefer candidates that keep it (ग्आरह → ग्यारह, not बारह).
    if (new Set(near.map(([, w]) => WORDS[w])).size > 1) near = near.filter(([k]) => k[0] === key[0]);
    // Still two readings (सतरय: सत्रह or सत्तर)? Keep the one inside the measurement's normal range.
    const field = tokens.slice(0, i + 1).reverse().map(t => fieldKeyOf.get(t)).find(Boolean);
    if (field && new Set(near.map(([, w]) => WORDS[w])).size > 1) near = near.filter(([, w]) => WORDS[w] >= RANGES[field][0] && WORDS[w] <= RANGES[field][1]);
    if (near.length && new Set(near.map(([, w]) => WORDS[w])).size === 1) tokens[i + 1] = near[0][1];
  }
  for (const [i, word] of prefixes) if (isNumber(tokens[i + 1])) tokens[i] = word;
  const out: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i], next = tokens[i + 1];
    // Common mishearings, accepted only directly before a measurement value.
    if ((t === 'आज' || t === 'आस') && next === 'तीन' && (isNumber(tokens[i + 2]) || tokens[i + 2] in PREFIX)) { out.push('आस्तीन'); i++; continue; }
    if (t === 'आर' && next === 'महोल' && (tokens[i+2] === 'का' || isNumber(tokens[i+2]))) { out.push('आर्महोल'); i++; continue; }
    // पाँच is often heard as पानी / पांस, but only a measurement name directly before makes that reading safe.
    const afterField = fieldWordSet.has(out.at(-1) ?? '') || out.at(-1) === 'नाप';
    if ((t === 'पानी' || t === 'पांस') && afterField) { out.push('पांच'); continue; }
    // “बटम अठारह सौ”: a body measurement is never hundreds; the recognizer padded the number.
    if (t in MULT && isNumber(out.at(-1)) && fieldWordSet.has(out.at(-2) ?? '')) continue;
    if (t === 'साथ' && afterField) { out.push('सात'); continue; }
    // “दो सौ” heard as “दोस और” next to a money word: the स is what is left of सौ.
    if (t.endsWith('स') && next === 'और' && /(?:^| )(?:एडवांस|रुपये|रुपए|सिलाई|दाम|advance|rupaye)(?: |$)/u.test(tokens.slice(i + 2, i + 4).join(' ') + ' ' + out.slice(-2).join(' '))) {
      const base = t.slice(0, -1);
      if (base in WORDS) { out.push(base, 'सौ'); i++; continue; }   // even “दो”, which is weak alone, is a number before सौ
    }
    if (t === 'मुड' && ['हां', 'हा', 'हाँ'].includes(next ?? '') && (isNumber(tokens[i + 2]) || tokens[i + 2] in PREFIX)) { out.push('मुड्ढा'); i++; continue; }
    if (t === 'ज्येष्ठ' && isNumber(next)) { out.push('चेस्ट'); continue; }
    if ((t === 'ढाई' || t === 'ताई') && isNumber(next) && !(next in MULT)) { out.push('थाई'); continue; }
    if (t === 'नाम' && (isNumber(next) || next in PREFIX)) { out.push('नाप'); continue; }
    out.push(t);
  }
  return out.join(' ');
}
