// The question agent, app side. When the tailor says something vague during a fitting ("neeche se thoda sa kam kar do",
// "fitting thodi tight hai"), Naap's rules cannot write it down exactly. Before, such a sentence was dropped or got a
// fixed question. Now the question agent (api/ai/_question.js) writes ONE short question that gets the missing piece,
// this file checks it, and Naap asks it when she pauses. If the model is down, a fixed question is the fallback.
import { normalize, type Measurements } from './parse.ts';
import { safeLine } from './desk.ts';
import { fieldLabel, garmentFields, type Lang } from './format.ts';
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
