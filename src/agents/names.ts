// Is the name the Customer agent gave really in the words heard? A model can "correct" a name into one never said,
// or read a pronoun as a name ("mera blouse" → Meera). A name is accepted only when its consonant skeleton matches
// words actually heard, and a pronoun-like word counts as a name only when an honorific follows it ("mera ji" = Meera).
import { toLatin } from '../lib/translit.ts';

const HONORIFICS = new Set(['ji', 'jee', 'जी', 'didi', 'दीदी', 'di', 'दी', 'bhabhi', 'भाभी', 'aunty', 'anty', 'aunti', 'आंटी',
  'madam', 'मैडम', 'bhaiya', 'भैया', 'sir', 'सर', 'ben', 'बेन', 'bai', 'बाई', 'saheb', 'साहब', 'mam', 'मैम']);
/** Words that are never a customer's name on their own. */
const PRONOUNS = new Set(['mera', 'meri', 'mere', 'unke', 'unki', 'unka', 'inke', 'inki', 'inka', 'iska', 'iski', 'iske', 'uska', 'uski', 'uske',
  'apna', 'apni', 'apne', 'aapka', 'aapki', 'aapke', 'hamara', 'hamari', 'tumhara', 'woh', 'wo', 'vo', 'yeh', 'ye', 'us', 'in', 'un',
  'customer', 'grahak', 'madam', 'didi', 'ji', 'bhaiya', 'aunty', 'koi', 'kisi', 'naya', 'nayi', 'purana', 'purani',
  'मेरा', 'मेरी', 'मेरे', 'उनके', 'उनकी', 'उनका', 'इनके', 'इनकी', 'इनका', 'इसका', 'इसकी', 'उसका', 'उसकी', 'अपना', 'अपनी', 'आपका', 'आपकी',
  'हमारा', 'वो', 'वह', 'ये', 'यह', 'ग्राहक', 'कस्टमर', 'कोई', 'किसी', 'नया', 'नई', 'पुराना', 'पुरानी']);

const words = (s: string) => s.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s]+/gu, ' ').split(/\s+/u).filter(Boolean);

/** Consonant skeleton: "Meera" = "mera" = "मीरा" = "mr"; "Pooja" = "Puja" = "pj". */
export function skeleton(s: string): string {
  return toLatin(s.normalize('NFC')).toLowerCase().replace(/[^a-z]/g, '')
    .replace(/chh|ch/g, 'c').replace(/sh/g, 's').replace(/ph/g, 'f').replace(/kh/g, 'k').replace(/gh/g, 'g')
    .replace(/th/g, 't').replace(/dh/g, 'd').replace(/bh/g, 'b').replace(/jh/g, 'j')
    .replace(/w/g, 'v').replace(/z/g, 'j').replace(/q/g, 'k').replace(/x/g, 'ks')
    .replace(/[aeiouyh]/g, '')
    .replace(/(.)\1+/g, '$1');
}

const isPronoun = (w: string) => PRONOUNS.has(w) || PRONOUNS.has(toLatin(w));

export interface Grounded { ok: boolean; heardAs?: string; why?: string }

/**
 * Checks a proposed customer name against the sentence. Accepts relation names too ("Guddi ki mummy": every
 * content word must be heard). Rejects pronouns unless an honorific follows them.
 */
export function groundName(name: string | null | undefined, heard: string): Grounded {
  const n = (name ?? '').trim();
  if (!n) return { ok: false, why: 'no name' };
  const tokens = words(heard);
  const nameWords = words(n).filter(w => !HONORIFICS.has(w));
  if (!nameWords.length) return { ok: false, why: 'only an honorific' };
  if (nameWords.every(isPronoun)) return { ok: false, why: 'pronoun' };
  // Each content word of the name must match 1–2 heard words by skeleton (relations: "ki/ke/ka" are skipped).
  let lastIndex = -1;
  const heardAs: string[] = [];
  for (const w of nameWords) {
    if (/^(ki|ke|ka|की|के|का)$/u.test(w)) continue;
    const sk = skeleton(w);
    if (!sk) continue;
    let found = -1, span = 1;
    for (let i = 0; i < tokens.length && found < 0; i++) for (const len of [1, 2]) {
      const piece = tokens.slice(i, i + len);
      if (piece.length === len && skeleton(piece.join('')) === sk) { found = i; span = len; break; }
    }
    if (found < 0) return { ok: false, why: `"${w}" not heard` };
    const piece = tokens.slice(found, found + span);
    // A pronoun-like word ("mera") is a name only when an honorific follows it ("mera ji").
    if (piece.length === 1 && isPronoun(piece[0]) && !HONORIFICS.has(tokens[found + 1] ?? '')) return { ok: false, why: `"${piece[0]}" is a pronoun here` };
    lastIndex = found; heardAs.push(piece.join(' '));
  }
  if (lastIndex < 0) return { ok: false, why: 'nothing to match' };
  return { ok: true, heardAs: heardAs.join(' ') };
}

/** "Meera ji" → "Meera"; the slip keeps the plain name and Naap adds "जी" when speaking. */
export const plainName = (name: string) => words(name).filter(w => !HONORIFICS.has(w))
  .map(w => /^[a-z]/.test(w) && !/^(ki|ke|ka)$/.test(w) ? w[0].toUpperCase() + w.slice(1) : w).join(' ');

/** A name must be written in Latin or Devanagari letters (a model sometimes answers "میرا" for "Meera ji"). */
export const readableName = (name: string) => !/[^\p{Script=Latin}\p{Script=Devanagari}\p{M}\s.'-]/u.test(name);

/**
 * Fallback when the agent's spelling cannot be checked: the one word said right before an honorific in the SENTENCE
 * itself (so it was heard by construction), preferring the one inside the agent's `heard` words. Only that word:
 * "aaj mera ji ka blouse" → "Mera", never "Aaj Mera". No honorific → no fallback ("mera blouse" has no name).
 */
export function fallbackName(agentHeard: string | null | undefined, sentence: string): { name: string; heardAs: string } | undefined {
  const t = words(sentence);
  const want = new Set(words(agentHeard ?? ''));
  let first: { name: string; heardAs: string } | undefined;
  for (let k = 1; k < t.length; k++) {
    const w = t[k - 1];
    if (!HONORIFICS.has(t[k]) || HONORIFICS.has(w) || /^(ki|ke|ka|की|के|का)$/u.test(w) || !/\p{L}/u.test(w)) continue;
    const hit = { name: plainName(w), heardAs: `${w} ${t[k]}` };
    if (want.has(w)) return hit;
    first ??= hit;
  }
  return first;
}
