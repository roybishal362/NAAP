// The question agent, app side. When the tailor says something vague during a fitting ("neeche se thoda sa kam kar do",
// "fitting thodi tight hai"), Naap's rules cannot write it down exactly. Before, such a sentence was dropped or got a
// fixed question. Now the question agent (api/ai/_question.js) writes ONE short question that gets the missing piece,
// this file checks it, and Naap asks it when she pauses. If the model is down, a fixed question is the fallback.
import { normalize, type Measurements } from './parse.ts';
import { safeLine } from './desk.ts';
import { fieldLabel, fmtNum, garmentFields, type Lang } from './format.ts';
import { foldNumbers } from './numbers.ts';
import type { FieldKey } from './vocab.ts';

// Words of a change without its amount (text is normalized: lower case, no nukta, so थोड़ा → थोडा, बढ़ा → बढा).
const VAGUE = /(?:^| )(?:थोडा|थोडी|थोडे|thoda|thodi|thode|कम|ज्यादा|zyada|jyada|kam|छोटा|छोटी|छोटे|chhota|chhoti|chota|choti|बडा|बडी|bada|badi|लंबा|लंबी|lamba|lambi|ढीला|ढीली|dheela|dheeli|dhila|dhili|loose|tight|टाइट|लूज|चौडा|चौडी|chauda|chaudi|पतला|पतली|patla|patli|गहरा|गहरी|gehra|gehri|बढा|बढाओ|बढा दो|badha|badhao|घटा|घटाओ|ghata|ghatao|short|shorter|longer|wider|narrower|deeper|less|more|bigger|smaller)(?: |$)/u;
// Where on the garment (or that it is about the fit at all).
const PART = /(?:^| )(?:नीचे|ऊपर|आगे|पीछे|neeche|niche|upar|aage|peeche|piche|बाजू|baju|bazu|गला|गले|gala|gale|कमर|kamar|कंधा|कंधे|kandha|kandhe|लंबाई|lambai|मोहरी|mohri|sleeve|sleeves|neck|waist|shoulder|length|fitting|फिटिंग|hip|हिप|seat|सीट|chest|छाती|चेस्ट|गोलाई|golai|gher|घेरा)(?: |$)/u;

/** Tailoring talk with a change but no exact value. Only these sentences reach the question agent. */
export function vagueFitting(text: string): boolean {
  const t = normalize(text);
  if (!VAGUE.test(t)) return false;
  return PART.test(t) || t.split(' ').length <= 4;
}

/** True when the sentence names a part of the garment: worth a fixed question even with the model unavailable. */
export const namesPart = (text: string) => PART.test(normalize(text));

export const FALLBACK_QUESTION: Record<Lang, string> = {
  hi: 'कौन सा नाप बदलना है, और कितना रखना है? नाप का नाम और आखिरी संख्या बोलें।',
  en: 'Which measurement should change, and to what? Say its name and the final value.',
};

// Which way (the same words the rules read as a change in dictation.ts; "ऊँचा गला" is neither: higher = shallower).
const DOWN = /(?:^| )(?:कम|छोटा|छोटी|छोटे|घटा|घटाओ|घटाना|टाइट|पतला|पतली|kam|chhota|chhoti|chhote|chota|choti|ghata|ghatao|tight|patla|patli|short|shorter|reduce|decrease|less|smaller|narrower)(?= |$)/gu;
const UP = /(?:^| )(?:ज्यादा|बडा|बडी|लंबा|लंबी|ढीला|ढीली|लूज|बढा|बढाओ|बढाना|गहरा|गहरी|चौडा|चौडी|zyada|jyada|bada|badi|lamba|lambi|dheela|dheeli|dhila|dhili|loose|badha|badhao|gehra|gehri|chauda|chaudi|longer|wider|deeper|bigger|more|increase)(?= |$)/gu;
export type Way = 'down' | 'up';
/** "नीचे से थोड़ा कम" → down. Both or neither → undefined. */
export function direction(text: string): Way | undefined {
  const t = normalize(text);
  const down = new RegExp(DOWN.source, 'u').test(t), up = new RegExp(UP.source, 'u').test(t);
  return down === up ? undefined : down ? 'down' : 'up';
}

// The only words a reply to "how much?" may hold: an amount, inches, a direction and small talk.
const REPLY_WORDS = new Set(['इंच', 'इंचेस', 'inch', 'inches', 'हां', 'हा', 'जी', 'बस', 'और', 'थोडा', 'थोडी', 'सा', 'सी', 'कर', 'करो', 'करना', 'करें', 'कीजिए', 'कीजिये', 'दो', 'दीजिए', 'दीजिये', 'रखो', 'रखना', 'रखिए', 'रखिये', 'रखें', 'है', 'हैं', 'तक', 'से', 'लगभग', 'करीब', 'ठीक',
  'haan', 'han', 'ha', 'ji', 'bas', 'aur', 'thoda', 'thodi', 'sa', 'kar', 'karo', 'karna', 'do', 'rakho', 'rakhna', 'hai', 'se', 'tak', 'make', 'it', 'by', 'about', 'around', 'just', 'okay', 'ok', 'yes', 'the', 'an', 'a']);
const HALF = /(?:^| )(?:आधा|आधी|आधे|aadha|adha|half)(?: |$)/u;

/** The amount in a short reply: "एक इंच" 1, "डेढ़" 1.5, "आधा इंच" 0.5, "दो इंच" 2 ("दो" alone could be "give"). */
function replyAmount(tokens: { t: string; n?: number; weak?: boolean }[], text: string) {
  const strong = tokens.filter(x => x.n !== undefined && !x.weak);
  if (strong.length) return new Set(strong.map(x => x.n)).size === 1 ? strong[0].n : undefined;
  const inch = tokens.findIndex((x, k) => x.n !== undefined && /^(?:इंच|इंचेस|inch|inches)$/u.test(tokens[k + 1]?.t ?? ''));
  if (inch >= 0) return tokens[inch].n;
  return HALF.test(text) ? 0.5 : undefined;
}

/** What Naap asked about one measurement, and what the tailor's first sentence said about which way. */
export interface OpenQuestion { field: FieldKey; way?: Way; amount?: number }
export type Reading = { phrase: string } | { ask: string; keep: OpenQuestion } | undefined;

/** The tailor's reply to Naap's question about one measurement, turned into words the rules already handle.
 *  A small amount on a value already on the slip is a change BY it ("लंबाई 1 इंच कम" → proposed 40 → 39, never written
 *  as 1); a bigger number is the final value. Undefined: the reply is not about the amount (normal handling goes on). */
export function readReply(reply: string, open: OpenQuestion, current: number | undefined, lang: Lang): Reading {
  const text = normalize(reply);
  const words = text.split(' ').filter(Boolean);
  if (!words.length || words.length > 8) return;
  const tokens = foldNumbers(words);
  const strip = (w: string) => !new RegExp(DOWN.source, 'u').test(w) && !new RegExp(UP.source, 'u').test(w);
  if (tokens.some(x => x.n === undefined && strip(x.t) && !REPLY_WORDS.has(x.t) && !HALF.test(x.t))) return;
  const own = direction(text);
  const n = replyAmount(tokens, text) ?? (own ? open.amount : undefined);
  const hi = lang === 'hi';
  const label = fieldLabel(open.field, lang);
  if (n === undefined || n <= 0) {
    if (!own) return;
    return { ask: hi ? `${label}: कितने इंच ${own === 'down' ? 'कम' : 'ज़्यादा'}?` : `How much ${own === 'down' ? 'less' : 'more'} for the ${label.toLowerCase()}? Say the inches.`, keep: { ...open, way: own } };
  }
  const way = own ?? open.way;
  const change = current !== undefined && n < 6 && (own !== undefined || n < current / 2);
  if (change) {
    if (!way) return { ask: hi ? `${label}: ${fmtNum(n)} इंच कम, या ज़्यादा?` : `${fmtNum(n)} inch less or more for the ${label.toLowerCase()}?`, keep: { ...open, amount: n } };
    return { phrase: hi ? `${label} ${n} इंच ${way === 'down' ? 'कम' : 'ज़्यादा'}` : `${label} ${n} inch ${way === 'down' ? 'less' : 'more'}` };
  }
  if (current === undefined && n < 6) return { ask: hi ? `${label} का पूरा नाप बोलिए।` : `Say the full ${label.toLowerCase()} measurement.`, keep: open };
  return { phrase: `${label} ${n}` };
}

/** Without the model: which measurement a vague sentence is about, from its own words ("नीचे से" = the hem = length).
 *  Only a field this garment has; undefined when the words do not say. */
export function guessField(text: string, garment: string | undefined): FieldKey | undefined {
  const t = ' ' + normalize(text) + ' ';
  const has = (re: RegExp) => re.test(t);
  const keys = garmentFields(garment);
  const sleeve = has(/ (?:बाजू|बांह|baju|bazu|banh|sleeve|sleeves) /u);
  const order: [FieldKey, boolean][] = [
    ['sleeve_round', sleeve && has(/ (?:गोलाई|मोटाई|golai|motai|round|loose|tight|ढीली|ढीला|टाइट|dheeli|dhili|dheela) /u)],
    ['sleeve_length', sleeve],
    ['neck_back', has(/ (?:गला|गले|gala|gale|neck) /u) && has(/ (?:पीछे|peeche|piche|back) /u)],
    ['neck_front', has(/ (?:गला|गले|gala|gale|neck) /u)],
    ['waist', has(/ (?:कमर|kamar|waist) /u)],
    ['shoulder', has(/ (?:कंधा|कंधे|kandha|kandhe|shoulder|shoulders) /u)],
    ['chest', has(/ (?:छाती|सीना|chhati|chati|seena|chest) /u)],
    ['hip', has(/ (?:हिप|सीट|hip|seat) /u)],
    ['bottom', has(/ (?:मोहरी|mohri|bottom) /u)],
    ['length', has(/ (?:नीचे|लंबाई|लंबा|लंबी|neeche|niche|lambai|lamba|lambi|length|long|short|shorter|longer) /u)],
  ];
  return order.find(([key, said]) => said && keys.includes(key))?.[0];
}

/** The question Naap asks without the model when she can tell the measurement: one field, which way, how much. */
export function fieldQuestion(field: FieldKey, way: Way | undefined, lang: Lang): string {
  const label = fieldLabel(field, lang);
  if (lang === 'hi') return way ? `${label}: कितने इंच ${way === 'down' ? 'कम' : 'ज़्यादा'}? या पूरा नाप बोलिए।` : `${label}: नया नाप बोलिए।`;
  return way ? `${label}: how many inches ${way === 'down' ? 'less' : 'more'}? Or say the full measurement.` : `${label}: say the new measurement.`;
}

export type Asked = { text: string; field?: FieldKey } | 'silent' | undefined;

/** Check the model's question: female voice, short, and no number that was neither said nor already on the slip. */
export function checkQuestion(raw: unknown, heard: string, current: Measurements, keys: FieldKey[]): Asked {
  if (!raw || typeof raw !== 'object') return;
  const r = raw as { question?: unknown; field?: unknown };
  if (r.question === null) return 'silent';            // people talking to each other: Naap stays quiet
  if (typeof r.question !== 'string') return;
  const text = safeLine(r.question, heard + ' ' + Object.values(current).join(' '));
  if (text.length < 6) return;
  const field = keys.includes(r.field as FieldKey) ? r.field as FieldKey : undefined;
  return { text, field };
}

/** Ask the question agent. 'silent' = it judged the sentence not to be an instruction; undefined = unavailable. */
export async function askQuestion(heard: string, garment: string | undefined, current: Measurements, lang: Lang, signal: AbortSignal): Promise<Asked> {
  const keys = garmentFields(garment);
  if (!garment || !keys.length) return;
  const fields = Object.fromEntries(keys.map(k => [k, fieldLabel(k, lang)]));
  const slip = Object.fromEntries(keys.filter(k => current[k] !== undefined).map(k => [k, current[k]]));
  try {
    const res = await fetch('/api/ai/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, signal,
      body: JSON.stringify({ task: 'question', q: heard.slice(0, 300), lang, garment, fields, current: slip }) });
    if (!res.ok) return;
    const data = await res.json() as { question?: unknown };
    return checkQuestion(data.question, heard, slip, keys);
  } catch { return; }
}
