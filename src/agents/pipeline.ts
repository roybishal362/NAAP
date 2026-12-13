// The phone's side of the agent pipeline: sends ONE sentence (+ Naap's last question, the last few turns and garment
// keys; never the customer book) to /api/ai/agents, and gets proposals back. Any failure or a slow answer returns
// undefined and the screen falls back to the on-phone rules engine, so the call never stalls.
import type { Lang } from '../lib/format.ts';
import { femaleVoice } from '../lib/desk.ts';
import type { AgentRun, TraceStep } from './types.ts';
import type { Facts } from './turn.ts';

export interface AgentContext {
  q: string;
  asked?: string | null;
  turns: { who: 'naap' | 'shop'; text: string }[];
  garment?: string | null;
  garments: string[];
  today: string;
  lang: Lang;
  stage?: string | null;
}

async function post<T>(body: object, ms: number, signal?: AbortSignal): Promise<T | undefined> {
  const s = AbortSignal.any([AbortSignal.timeout(ms), ...(signal ? [signal] : [])]);
  try {
    const r = await fetch('/api/ai/agents', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: s });
    if (!r.ok) return undefined;
    return await r.json() as T;
  } catch { return undefined; }
}

/** Orchestrator + specialists for one sentence (≈1–2.5 s). Undefined → use the rules engine. */
export async function askAgents(ctx: AgentContext, signal?: AbortSignal): Promise<AgentRun | undefined> {
  const r = await post<AgentRun>({ task: 'run', ...ctx }, 5500, signal);
  return r?.route && r.out && Array.isArray(r.trace) ? r : undefined;
}

/** Naap's next line in her own words (an acknowledgement + the plan's question, re-worded), or undefined. */
export interface AgentReply { ack: string; question: string; trace?: TraceStep }
export async function askReply(facts: Facts, lang: Lang, lastSaid: string, ms = 2600, signal?: AbortSignal): Promise<AgentReply | undefined> {
  const r = await post<{ ack?: string; question?: string; trace?: TraceStep }>({ task: 'reply', facts, lang, lastSaid }, ms, signal);
  if (!r || typeof r.ack !== 'string' || typeof r.question !== 'string') return undefined;
  return { ack: r.ack.trim(), question: r.question.trim(), trace: r.trace };
}

/** "Collar kya hota hai?": the cloud explains a tailoring word the phone's glossary doesn't have (text of the question only). */
export async function askExplain(q: string, lang: Lang): Promise<string | undefined> {
  const r = await post<{ answer?: string }>({ task: 'explain', q, lang }, 5000);
  const a = typeof r?.answer === 'string' ? r.answer.trim() : '';
  return a && a.length < 300 ? a : undefined;
}

/** The order's conversation record: its important points, written once at save. */
export async function askSummary(lines: { t: string; who: 'naap' | 'shop'; text: string }[], lang: Lang): Promise<string[] | undefined> {
  const r = await post<{ points?: string[] }>({ task: 'summary', lines, lang }, 12000);
  return Array.isArray(r?.points) ? r.points.filter(p => typeof p === 'string' && p.trim()).slice(0, 8) : undefined;
}

const digits = (s: string) => (s.match(/[0-9०-९]+/gu) ?? []).map(d => d.replace(/[०-९]/gu, c => String(c.charCodeAt(0) - 0x966)));

const STOP = new Set(['का', 'की', 'के', 'है', 'हैं', 'या', 'और', 'जी', 'कितना', 'कितनी', 'कितने', 'क्या', 'कैसा', 'कैसी', 'कैसे', 'बता', 'बताइए', 'दीजिए',
  'दें', 'लिख', 'लिखूँ', 'दूँ', 'यही', 'तो', 'से', 'में', 'को', 'अब', 'भी', 'कर', 'हो', 'ये', 'वो', 'आप', 'ना', 'चाहिए', 'है?', 'लगाना', 'the', 'a', 'an', 'is', 'or',
  'and', 'what', 'how', 'shall', 'i', 'it', 'to', 'of', 'do', 'you', 'that', 'write', 'with', 'for', 'her', 'she', 'any', 'be']);
/** Words any acknowledgement may use; every other word must come from the facts. */
const GENERIC = new Set(['जी', 'ठीक', 'है', 'हैं', 'हो', 'गया', 'गई', 'गए', 'लिख', 'लिया', 'ली', 'लीं', 'लिए', 'दिया', 'दी', 'दिए', 'नोट', 'कर', 'किया', 'की', 'बढ़िया',
  'अच्छा', 'ओके', 'हाँ', 'नाम', 'सब', 'चीज़ें', 'आख़िरी', 'आखिरी', 'अब', 'भी', 'और', 'का', 'के', 'को', 'में', 'से', 'पर', 'ने', 'मैंने', 'धन्यवाद', 'फिर', 'ज़रूर',
  'आइएगा', 'आपका', 'दिन', 'शुभ', 'शुक्रिया', 'आपको', 'बहुत', 'स्वागत', 'हुआ', 'बाकी', 'डाल', 'जोड़', 'हटा', 'okay', 'ok', 'noted', 'done', 'got', 'it', 'wrote', 'written',
  'have', 'i', 've', 'the', 'and', 'a', 'is', 'as', 'name', 'saved', 'added', 'thank', 'thanks', 'you', 'come', 'again', 'day', 'lovely', 'great', 'nice', 'do', 'have',
  'all', 'set', 'now', 'last', 'one', 'things', 'items', 'too', 'also', 'so', 'fine', 'sure', 'very', 'much', 'are', 'of', 'for', 'her', 'she', 'its', 'down', 'put', 'with', 'in', 'on', 'to', 'that', 'this', 'been', 'has', 'both',
  'दो', 'तीन', 'चार', 'पाँच', 'पांच', 'छह', 'चीज़', 'two', 'three', 'four', 'five', 'six']);
const words_ = (s: string) => s.toLowerCase().normalize('NFC').replace(/\u093C/gu, '').replace(/\{name\}/gu, ' ').replace(/[^\p{L}\p{M}\p{N}₹\s]+/gu, ' ').split(/\s+/u).filter(w => w.length > 1);
/** Every word is generic or in the facts (or the same word with a different last letter, for words of 4+ letters). */
function onlyFacts(text: string, facts: Facts) {
  // Only what was DONE (and the warning/steer) may be acknowledged: the question's words are not facts (a model once
  // acknowledged "फ़ोन नंबर लिख लिया" because the next question asked for the phone number).
  const known = new Set(words_(JSON.stringify({ done: facts.done, warn: facts.warn, steer: facts.steer })));
  const stems = new Set([...known].filter(w => [...w].length >= 4).map(w => [...w].slice(0, -1).join('')));
  return words_(text).every(w => GENERIC.has(w) || known.has(w) || /^\d+$/u.test(w) || [...w].length >= 4 && stems.has([...w].slice(0, -1).join('')));
}
const keyWords = (s: string) => s.toLowerCase().replace(/\{name\}/gu, ' ').replace(/[^\p{L}\p{M}\p{N}₹\s]+/gu, ' ').split(/\s+/u).filter(w => w.length > 1 && !STOP.has(w));

/**
 * Naap's line from the reply agent's two parts, each kept only if it is safe; the plan's own wording replaces any
 * part that is not: the acknowledgement may not ask anything or say a number that is not in the facts; the question
 * must keep every amount/date number of the plan's question and at least half of its key words (same question,
 * same options). Returns the line to speak, never undefined.
 */
export function safeReply(r: { ack: string; question: string } | undefined, facts: Facts, lang: Lang): string {
  const allowed = new Set(digits(JSON.stringify(facts)));
  const fix = (t: string) => (lang === 'hi' ? femaleVoice(t) : t).replace(/\s+/gu, ' ').trim();
  const local = localAck(facts, lang);
  let ack = r ? fix(r.ack) : '';
  const ackDigits = new Set(digits(JSON.stringify({ done: facts.done, warn: facts.warn, steer: facts.steer })));
  const said = facts.done.filter(x => x !== '{name}');
  if (!ack || /[?？]/u.test(ack) || ack.length > 160 || digits(ack).some(d => !ackDigits.has(d)) || !(facts.done.length || facts.warn || facts.steer || facts.goodbye)
    || !facts.goodbye && !onlyFacts(ack, facts)
    // the right language (a model wrote Hindi on an English turn, copying the prompt's examples)
    || (lang === 'hi' ? !/\p{Script=Devanagari}/u.test(ack) : /\p{Script=Devanagari}/u.test(ack))
    // something was written: the line says so ("डिलीवरी शुक्रवार, 18 दिसंबर।" alone left the tailor unsure)
    || said.length > 0 && !(lang === 'hi' ? /लिख|नोट|जोड़|दर्ज|कर लिया|कर दिया|रख लिया|सेव/u : /\b(?:wrote|written|noted|added|saved|got|put down|have)\b/iu).test(ack)
    // every number written is read back (the tailor hears 14, 36, 32 and can stop a wrong one)
    || said.length <= 4 && !digits(said.join(' ')).every(d => digits(ack).includes(d))) ack = local;
  let question = '';
  if (facts.ask) {
    question = r ? fix(r.question) : '';
    const need = digits(facts.ask), have = digits(question);
    const keys = keyWords(facts.ask), hit = keys.filter(k => keyWords(question).includes(k)).length;
    const marks = (t: string) => t.match(/[?？]/gu)?.length ?? 0;
    // One question only: a model once turned "कोट / ब्लेज़र: छाती कितना?" into two questions, one of them made up.
    const ok = question && marks(question) >= 1 && marks(question) <= Math.max(1, marks(facts.ask)) && question.length <= 200 && need.every(d => have.includes(d)) && have.every(d => need.includes(d) || allowed.has(d))
      && (!keys.length || hit / keys.length >= 0.5) && (!facts.ask.includes('{name}') || question.includes('{name}') || !/\p{Lu}/u.test(question));
    if (!ok) question = facts.ask;
  }
  const end = (t: string) => t && !/[।.!?？]$/u.test(t) ? t + (lang === 'hi' ? '।' : '.') : t;
  return [end(ack), question].filter(Boolean).join(' ').replace(/([।.!?])\s*[।.]/gu, '$1');
}

/** The acknowledgement built from the facts alone. */
export function localAck(f: Facts, lang: Lang): string {
  const hi = lang === 'hi';
  if (f.goodbye) return hi ? 'धन्यवाद! फिर ज़रूर आइएगा, आपका दिन शुभ हो।' : 'Thank you! Do come again, have a lovely day.';
  const status = f.done.find(x => /^(पहला ऑर्डर|पुराना खाता|new customer|returning customer)$/u.test(x));
  const done = f.done.filter(x => x !== '{name}' && x !== status);
  const named = f.done.includes('{name}');
  const parts: string[] = [];
  const list = (xs: string[]) => xs.length > 1 ? xs.slice(0, -1).join(', ') + (hi ? ' और ' : ' and ') + xs.at(-1) : xs[0] ?? '';
  const what = done.length > 4 ? (hi ? `${list(done.slice(-3))} समेत ${done.length} चीज़ें लिख लीं` : `wrote ${done.length} things, including ${list(done.slice(-3))}`)
    : done.length ? (hi ? `${list(done)} लिख लिया` : `wrote ${list(done)}`) : '';
  if (named) {
    // Hindi status words are gender-neutral: "नई ग्राहक" was said to men too ("Arjun जी, नई ग्राहक").
    const who = status ? (hi ? (status === 'पहला ऑर्डर' ? '{name} का पहला ऑर्डर' : '{name} का पुराना खाता मिला') : `{name} is a ${status}`) : (hi ? '{name} का ऑर्डर' : "{name}'s order");
    parts.push(what ? `${who}, ${what}` : who);
  } else if (what) parts.push(what);
  if (f.warn) parts.push(f.warn);
  if (f.steer) parts.push(f.steer);
  const joined = parts.filter(Boolean).join(hi ? '। ' : '. ');
  const line = hi ? joined : joined.charAt(0).toUpperCase() + joined.slice(1);
  return line ? line + (/[।.!?]$/u.test(line) ? '' : hi ? '।' : '.') : '';
}

/** Naap's line built from the facts alone (used when the reply agent is slow or unsafe). */
export function localLine(f: Facts, lang: Lang): string {
  return [localAck(f, lang), f.ask].filter(Boolean).join(' ');
}
