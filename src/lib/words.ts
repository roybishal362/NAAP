// "My words": every tailor has their own names for the measurements. Chest may be "chhati", "ghera" or "bust"; length may be
// "puri lambai". Naap keeps its own big list (vocab.ts) and learns the shop's: extra words it should understand, and the
// word it should SHOW for a measurement (on screen and on the slip), so nobody has to change how they speak or write.
import { FIELDS, type FieldKey } from './vocab.ts';
import { storageKey } from './workspace.ts';

export interface MyWord { /** other words this shop says for the measurement (understood when spoken or typed) */ also: string[]; /** the word this shop wants to SEE, per language */ show?: { hi?: string; en?: string } }
export type MyWords = Partial<Record<FieldKey, MyWord>>;

const KEY = storageKey('naap.words.v1', 'words');
let current: MyWords = {};
let version = 0;
const listeners = new Set<() => void>();

const clean = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, 40);

const KNOWN = new Set<string>(FIELDS.map((f) => f.key));

/** Rebuilds a words list from anything (this phone's storage or a backup file): known measurements only, short plain text. */
export function cleanWords(raw: unknown): MyWords {
  const out: MyWords = {};
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (!KNOWN.has(k) || typeof v !== 'object' || v === null) continue;
    const w = v as Partial<MyWord>;
    const also = Array.isArray(w.also) ? [...new Set(w.also.map((x) => clean(String(x))).filter(Boolean))].slice(0, 20) : [];
    const show = typeof w.show === 'object' && w.show !== null
      ? { hi: clean(String(w.show.hi ?? '')) || undefined, en: clean(String(w.show.en ?? '')) || undefined } : undefined;
    if (also.length || show?.hi || show?.en) out[k as FieldKey] = { also, show };
  }
  return out;
}

export function loadMyWords(): MyWords {
  try { return cleanWords(JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { return {}; }
}

export function setMyWords(next: MyWords, persist = true) {
  current = next; version++;
  if (persist) { try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage full or blocked: the words still work this session */ } }
  listeners.forEach((l) => l());
}
export const getMyWords = () => current;
export const myWordsVersion = () => version;
export const onMyWords = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
if (typeof localStorage !== 'undefined') { current = loadMyWords(); }

/** The label this shop wants for a measurement, if it set one. */
export const myLabel = (k: FieldKey, lang: 'hi' | 'en') => current[k]?.show?.[lang];
/** Extra spoken words for a measurement. */
export const myAlso = (): [FieldKey, string[]][] => Object.entries(current).map(([k, v]) => [k as FieldKey, v?.also ?? []] as [FieldKey, string[]]).filter(([, a]) => a.length);
