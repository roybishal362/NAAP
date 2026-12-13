// The fast lane: a sentence that is ONLY measurements ("chhati 36, kamar 32, lambai saadhe chaudah") is read by the
// app's own measurement reader on the phone, with no round trip to the agents. It then goes through the same checker
// and call plan as an agent's answer, so Naap still leads (it asks the next thing) and replies in about 0.1 s instead
// of 2–3 s. Anything else in the sentence (a garment, a name, a price, "nahi", "badhao", small talk) → the agents.
import { foldNumbers } from '../lib/numbers.ts';
import { normalize, parse } from '../lib/parse.ts';
import { FIELDS, FILLERS } from '../lib/vocab.ts';
import type { AgentRun } from './types.ts';

const word = (s: string) => normalize(s).split(/\s+/u).filter(Boolean);
const OK = new Set<string>([
  ...FIELDS.flatMap(f => [f.en, f.hi, f.key, ...f.syn].flatMap(word)),
  ...FILLERS.flatMap(word),
  ...['inch', 'inches', 'इंच', 'ench', 'aur', 'और', 'and', 'phir', 'फिर', 'fir', 'next', 'ka', 'ki', 'ke', 'का', 'की', 'के'].flatMap(word),
]);
// Words that change meaning (a correction, a change BY an amount, a no): never on the fast lane.
const NOT_FAST = /\b(?:nahi|nahin|nai|galat|badha|badhao|ghata|ghatao|kam|zyada|jyada|chhota|chhoti|bada|badi|dheela|dheeli|tight|loose|kar|karo|hatao|wapas|pichla|pichhla|same)\b|(?<![\p{L}\p{M}])(?:नहीं|नही|गलत|ग़लत|बढ़ा\S*|बढा\S*|घटा\S*|कम|ज़्यादा|ज्यादा|छोटा|छोटी|बड़ा|बड़ी|ढीला|ढीली|टाइट|हटा\S*|वापस|पिछला|पिछली)(?![\p{L}\p{M}])/iu;

/** A local AgentRun for a measurements-only sentence, or undefined (then the agents read it). */
export function fastMeasures(text: string): AgentRun | undefined {
  if (!text || text.length > 160 || NOT_FAST.test(text)) return undefined;
  const toks = foldNumbers(normalize(text).replace(/[,.!?।|;:]/gu, ' ').split(/\s+/u).filter(Boolean));
  const numbers = toks.filter(t => t.n !== undefined && !t.weak);
  if (!numbers.length || toks.some(t => t.n === undefined && !OK.has(t.t))) return undefined;
  const r = parse(text);
  if (r.intent !== 'order' || r.items.length !== 1 || r.items[0].garment || r.removals.length || r.warnings.length) return undefined;
  if (r.name || r.phone || r.price !== undefined || r.advance !== undefined || r.delivery) return undefined;
  const entries = Object.entries(r.items[0].measurements);
  // every number said must have become a measurement (nothing left over, nothing guessed)
  if (!entries.length || entries.length !== numbers.length) return undefined;
  return {
    route: { small_talk: false, visit: 'unknown', garment: null, garments: [], control: 'none', answers_last_question: false,
      parts: [{ agent: 'measurement', text }] },
    out: { measurement: { repeat_last: false, items: entries.map(([field, value]) => ({ field, label: null, number_words: String(value), value: value as number, change: 'set' as const, garment: null })) } },
    trace: [{ agent: 'fast', ms: 0, text: 'phone reader' }],
  };
}

// ---- Short answers to the question Naap just asked ----
// "500 rupay" after "सिलाई कितनी?", "200 mila" after "एडवांस कितना?", "dukan se" after the cloth question, "haan" / "nahi"
// / "bas itna hi" to a yes/no question: Naap knows what it asked, so these are read on the phone (about 0.1 s) and go
// through the same checker and call plan. Anything extra in the sentence → the agents, exactly as before.
const clean = (t: string) => t.toLowerCase().replace(/[,.!?।|;:"'’]/gu, ' ').replace(/\s+/gu, ' ').trim();
const YES = /^(?:haan|haa|ha|han|haanji|haan ji|ji|ji haan|jee|theek hai|thik hai|sahi hai|yes|ok|okay|हाँ|हां|हा|जी|जी हाँ|हाँ जी|ठीक है|सही है)$/u;
const NO = /^(?:nahi|nahin|nai|na|no|नहीं|नही|ना)(?: ji| जी)?$/u;
const DONE = /^(?:bas|bas itna hi|bas itna|itna hi|bas yahi|ho gaya|that's all|that is all|nothing else|बस|बस इतना ही|बस इतना|इतना ही|हो गया)$/u;
const MONEY_OK = new Set(['rupay', 'rupaye', 'rupaye', 'rupees', 'rupee', 'rs', '₹', 'mila', 'mile', 'liya', 'diya', 'diye', 'de', 'hai', 'hain', 'ka', 'ki', 'ke', 'sirf', 'total', 'lagega', 'lagenge', 'lenge', 'lungi', 'lunga', 'abhi',
  'रुपये', 'रुपए', 'रुपया', 'मिला', 'मिले', 'लिया', 'दिया', 'दिए', 'है', 'हैं', 'का', 'की', 'के', 'सिर्फ', 'अभी', 'लगेगा', 'लगेंगे', 'लेंगे']);
const CLOTH_OK = new Set(['kapda', 'kapra', 'dukan', 'dukaan', 'shop', 'se', 'ka', 'ki', 'ke', 'hai', 'wala', 'customer', 'grahak', 'apna', 'unka', 'khud', 'laayi', 'layi', 'from', 'the', 'her', 'own', 'cloth',
  'कपड़ा', 'कपडा', 'दुकान', 'से', 'का', 'की', 'है', 'वाला', 'ग्राहक', 'अपना', 'उनका', 'ख़ुद', 'खुद', 'लाई']);
const fastRun = (route: Partial<AgentRun['route']>, out: AgentRun['out']): AgentRun => ({
  route: { small_talk: false, visit: 'unknown', garment: null, garments: [], control: 'none', answers_last_question: true, parts: [], ...route },
  out, trace: [{ agent: 'fast', ms: 0, text: 'phone reader' }],
});

/** A local AgentRun for a short answer to Naap's last question, or undefined (then the agents read it). */
export function fastAnswer(text: string, asked?: string, pending?: string): AgentRun | undefined {
  const t = clean(text ?? '');
  if (!t || t.length > 40) return undefined;
  if (pending && pending !== 'more' && YES.test(t)) return fastRun({ control: 'yes' }, {});
  if (pending && NO.test(t)) return fastRun({ control: 'no' }, {});
  if (pending === 'more' && DONE.test(t)) return fastRun({ control: 'done' }, {});
  if (asked === 'price' || asked === 'advance') {
    const toks = foldNumbers(normalize(t).split(/\s+/u).filter(Boolean));
    const nums = toks.filter(x => x.n !== undefined && !x.weak);
    const extra = toks.filter(x => x.n === undefined && !MONEY_OK.has(x.t) && !(asked === 'advance' && (x.t === 'advance' || x.t === 'एडवांस')) && !(asked === 'price' && /^(?:silai|silaai|सिलाई)$/u.test(x.t)));
    if (nums.length !== 1 || extra.length || toks.some(x => x.weak)) return undefined;
    const v = nums[0].n!;
    if (!(v > 0 && v <= 200000)) return undefined;
    const billing = { price_words: null, price: null, advance_words: null, advance: null, method: null, lace_words: null, lace_amount: null, cups_from: null, rush: null, dates: [] };
    return fastRun({ parts: [{ agent: 'billing', text }] }, { billing: asked === 'price' ? { ...billing, price_words: text, price: v } : { ...billing, advance_words: text, advance: v } });
  }
  if (asked === 'cloth') {
    const words = t.split(' ');
    if (words.some(w => !CLOTH_OK.has(w))) return undefined;
    const shop = /dukan|dukaan|shop|दुकान/u.test(t), own = /customer|grahak|apna|unka|khud|laayi|layi|own|her|ग्राहक|अपना|उनका|खुद|ख़ुद|लाई/u.test(t);
    if (shop === own) return undefined;
    return fastRun({ parts: [{ agent: 'design', text }] }, { design: { choices: [], notes: [], latkan_count: null, cloth: { owner: shop ? 'shop' : 'customer', fabric: null, meters_words: null, color: null }, same_as_last: false } });
  }
  return undefined;
}
