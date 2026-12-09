// "Naap Check": speak up before the scissors cut.
// Flags a just-spoken measurement when it jumps from the customer's last visit, is outside normal sizes,
// or breaks body proportion. Asks once; a "haan" accepts it.
import { RANGES, type Measurements } from './parse.ts';
import type { FieldKey } from './vocab.ts';
import type { Draft } from './draft.ts';
import { fieldLabel, spokenNum, type Lang } from './format.ts';

export interface CheckIssue {
  item: number;
  key: FieldKey;
  value: number;
  prev?: number;
  kind: 'delta' | 'range' | 'proportion' | 'heard';
}

export const DELTA_LIMIT = 1.5; // inches

// Hindi grammatical gender of each measurement word, so Naap says "छाती 34 थी" but "कंधा 14 था".
const FEMININE = new Set<FieldKey>(['chest', 'upper_chest', 'waist', 'length', 'bottom', 'thigh', 'wrist', 'calf', 'sleeve_round', 'back_width', 'inseam']);
export const wasHi = (k: FieldKey) => (FEMININE.has(k) ? 'थी' : 'था');

/** prev: the customer's latest measurements per garment (from past orders). */
export function findIssue(d: Draft, changed: string[], prev: Record<string, Measurements>, accepted: Set<string>, spokenTogether = changed): CheckIssue | undefined {
  for (const c of changed) {
    const [idxS, key] = c.split('.');
    const idx = Number(idxS);
    if (!Number.isFinite(idx) || !key || key === 'garment') continue;
    const item = d.items[idx];
    const v = item?.measurements[key as FieldKey];
    if (v === undefined) continue;
    const tag = `${item.garment ?? '-'}.${key}.${v}`;
    if (accepted.has(tag)) continue;
    const k = key as FieldKey;
    const [lo, hi] = RANGES[k];
    if (v < lo || v > hi) return { item: idx, key: k, value: v, kind: 'range' };
    const p = prev[item.garment ?? '-']?.[k];
    if (p !== undefined && Math.abs(v - p) >= DELTA_LIMIT) return { item: idx, key: k, value: v, prev: p, kind: 'delta' };
    const m = item.measurements;
    if (k === 'waist' && m.chest !== undefined && v > m.chest + 6) return { item: idx, key: k, value: v, kind: 'proportion' };
    // Said together (“छाती 34 कमर 82”), the odd one is the waist: question that one, not the chest.
    if (k === 'chest' && m.waist !== undefined && m.waist > v + 6 && !spokenTogether.includes(`${idx}.waist`)) return { item: idx, key: k, value: v, kind: 'proportion' };
  }
  return undefined;
}

export const issueTag = (d: Draft, i: CheckIssue) => `${d.items[i.item]?.garment ?? '-'}.${i.key}.${i.value}`;

/** What Naap says. Short, the way a careful shop assistant would ask. */
export function issuePrompt(i: CheckIssue, lang: Lang, name?: string): string {
  const label = fieldLabel(i.key, lang);
  if (i.kind === 'heard') return lang === 'hi' ? `${label} ${spokenNum(i.value,'hi')} इंच सुना। यही लिखूँ?` : `I heard ${label.toLowerCase()}, ${spokenNum(i.value,'en')} inches. Keep that?`;
  if (lang === 'hi') {
    if (i.kind === 'delta') return `${name ? name + ' जी ' + (FEMININE.has(i.key) ? 'की ' : 'का ') : ''}${label} पिछली बार ${spokenNum(i.prev!, 'hi')} ${wasHi(i.key)}, अब ${spokenNum(i.value, 'hi')}। सही है?`;
    if (i.kind === 'range') return `${label} ${spokenNum(i.value, 'hi')}? ये थोड़ा अलग लग रहा है। सही है?`;
    return `${label} ${spokenNum(i.value, 'hi')}, ${i.key === 'chest' ? 'कमर' : 'छाती'} से काफ़ी अलग है। सही है?`;
  }
  if (i.kind === 'delta') return `${label} was ${spokenNum(i.prev!, 'en')} last time, now ${spokenNum(i.value, 'en')}. Is that right?`;
  if (i.kind === 'range') return `${label} ${spokenNum(i.value, 'en')}? That looks unusual. Is it right?`;
  return `${label} ${spokenNum(i.value, 'en')} is far from the ${i.key === 'chest' ? 'waist' : 'chest'}. Is it right?`;
}
