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
