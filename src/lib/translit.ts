// Rough Devanagari → Latin so "प्रिया" (said in Hindi mode) finds the customer saved as "Priya", and vice versa.

export const VOWELS: Record<string, string> = { 'अ': 'a', 'आ': 'a', 'इ': 'i', 'ई': 'i', 'उ': 'u', 'ऊ': 'u', 'ऋ': 'ri', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au' };
export const MATRAS: Record<string, string> = { 'ा': 'a', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'u', 'ृ': 'ri', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ं': 'n', 'ः': 'h', 'ँ': 'n' };
export const CONS: Record<string, string> = {
  'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'n', 'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'n',
  'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n', 'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n',
  'प': 'p', 'फ': 'f', 'ब': 'b', 'भ': 'bh', 'म': 'm', 'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v', 'श': 'sh',
  'ष': 'sh', 'स': 's', 'ह': 'h', 'ळ': 'l',
};
export const VIRAMA = '्';

export function toLatin(s: string): string {
  let out = '';
  const chars = [...s.normalize('NFC').replace(/़/g, '')];
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    if (c in CONS) {
      out += CONS[c];
      const nx = chars[i + 1];
      // inherent "a" unless followed by a matra, virama, or end of word
      if (nx && !(nx in MATRAS) && nx !== VIRAMA && /[ऀ-ॿ]/.test(nx)) out += 'a';
    } else if (c in VOWELS) out += VOWELS[c];
    else if (c in MATRAS) out += MATRAS[c];
    else if (c === VIRAMA) continue;
    else out += c;
  }
  return out.toLowerCase();
}

/** Roman-script reading for an English screen. The original transcript stays available verbatim. */
export function screenSpeech(text:string,lang:'en'|'hi') {
  return lang==='hi' ? text : text.replace(/[\u0900-\u097f]+/gu,word=>
    toLatin(word.replace(/[०-९]/gu,d=>String(d.charCodeAt(0)-0x966)))).replace(/।/gu,'.');
}
export function screenName(name:string,lang:'en'|'hi') {
  if (lang==='hi' || !/\p{Script=Devanagari}/u.test(name)) return name;
  return screenSpeech(name,lang).replace(/(?:^| )\p{L}/gu,ch=>ch.toUpperCase());
}
export function replyLanguage(text:string,last:'hi'|'en') {
  if (/\p{Script=Devanagari}/u.test(text) || /\b(?:ji|ka|ki|maap|naap|kamar|chhati|nahi|haan|lete|rahe|hai|hain)\b/iu.test(text)) return 'hi';
  if (/\b(?:chest|waist|shoulder|length|inches|shipping|stitching|yes|no|save|done|measurements|group|piece)\b/iu.test(text)) return 'en';
  return last;
}

/** A spelling-tolerant key: Latin, lowercase, collapse doubled letters and vowel variants. */
export function nameKey(s: string): string {
  return toLatin(s)
    .replace(/[^a-z ]/g, '')
    .replace(/ee/g, 'i').replace(/oo/g, 'u').replace(/aa/g, 'a')
    .replace(/w/g, 'v').replace(/z/g, 'j').replace(/ph/g, 'f')
    .replace(/(.)\1+/g, '$1')
    .replace(/a\b/g, '') // "priya" ≈ "priy", "sunita" ≈ "sunit"
    .trim();
}

function lev(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[a.length][b.length];
}

/** Returns candidates sorted best-first with a score 0..1. */
/** Two whole names within a slip of each other ("गुड्डी की मम्मी" ≈ "guddi ki mummy"). Whole names only, never a first word. */
export function closeNames(a: string, b: string): boolean {
  const x = nameKey(a), y = nameKey(b);
  if (!x || !y) return false;
  if (1 - lev(x, y) / Math.max(x.length, y.length) >= 0.85) return true;
  // Hindi vowels have no one spelling (मम्मी → "mami", typed "mummy"), and a mother is माँ, मम्मी, maa or mummy:
  // multi-word names also match on their consonants once the relation word is read as one word.
  const skeleton = (k: string) => k.split(' ').map(w => RELATION[w] ?? w[0] + w.slice(1).replace(/[aeiouy]/g, '')).join(' ');
  return x.includes(' ') && skeleton(x) === skeleton(y);
}
const RELATION: Record<string, string> = Object.fromEntries([
  ...['m', 'man', 'mami', 'mumy', 'mumi', 'mam', 'mom', 'mother', 'mat', 'amm', 'am'].map(w => [w, 'MOTHER']),
  ...['pap', 'papa', 'pitaji', 'pitaj', 'father', 'dad', 'bap', 'babuji', 'babuj'].map(w => [w, 'FATHER']),
]);

export function matchNames<T extends { name: string }>(query: string, list: T[]): { item: T; score: number }[] {
  const q = nameKey(query);
  if (!q) return [];
  return list
    .map((item) => {
      const k = nameKey(item.name);
      const first = k.split(' ')[0];
      const d = Math.min(lev(q, k), lev(q, first));
      const score = 1 - d / Math.max(q.length, first.length, 1);
      return { item, score: k.startsWith(q) || first === q ? Math.max(score, 0.95) : score };
    })
    .filter((x) => x.score >= 0.6)
    .sort((a, b) => b.score - a.score);
}
