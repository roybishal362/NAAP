import { reviewableClause } from './fittingNotes.ts';
import { fittingPhrase, namedField, standaloneNumber } from './dictation.ts';
import { foldNumbers } from './numbers.ts';
import { normalize } from './parse.ts';
import { FIELDS, type FieldKey } from './vocab.ts';

const keys = FIELDS.map(f => f.key);
type Reading = { field?: unknown; fieldWords?: unknown; valueWords?: unknown };

/** A suggestion can only quote speech that actually arrived. The model never supplies the numeric value. */
export function checkedReading(words: string, reading?: Reading | null) {
  if (!reading || !keys.includes(reading.field as FieldKey)) return;
  if (typeof reading.fieldWords !== 'string' || typeof reading.valueWords !== 'string') return;
  const fieldWords = normalize(reading.fieldWords), valueWords = normalize(reading.valueWords);
  const transcript = ' '+normalize(words)+' ';
  if (!fieldWords || !valueWords || !transcript.includes(' '+fieldWords+' ') || !transcript.includes(' '+valueWords+' ')) return;
  const exact = namedField(fieldWords);
  if (exact && exact !== reading.field) return;
  const value = standaloneNumber(valueWords);
  if (value === undefined || value <= 0 || value >= 100 || fieldWords === valueWords) return;
  // A model can quote half a fraction or attach a price to a body part. Use the complete spoken number.
  if (/₹|(?:^|\s)(?:rs|rupees?|रुपये|रुपए|price|cost|दाम|कीमत|or|या)(?:\s|$)/iu.test(words)) return;
  const wholeNumbers = foldNumbers(normalize(words).split(' ')).filter(t => t.n !== undefined && !t.weak);
  if (!wholeNumbers.length || wholeNumbers.some(t => t.n !== value)) return;
  if (fieldWords.split(' ').some(word => valueWords.split(' ').includes(word))) return;
  return { key: reading.field as FieldKey, value };
}

export function readingFromAudio(words: string, expected?: number) {
  const {result,proposal,relative} = fittingPhrase(words,{item:0},true);
  if (proposal || relative || result.intent !== 'order' || result.warnings.length || result.price !== undefined || result.advance !== undefined || result.delivery || result.phone || result.notes || result.name || result.removals.length || result.items.length !== 1) return;
  const [item] = result.items;
  if (item.garment || item.requirements) return;
  const entries = Object.entries(item.measurements);
  if (entries.length !== 1) return;
  const [key,value] = entries[0];
  if (value === undefined || value <= 0 || value >= 100 || expected !== undefined && expected !== value) return;
  return {key:key as FieldKey,value};
}

export async function verifyFitting(words: string, signal: AbortSignal) {
  if (!reviewableClause(words)) return;
  try {
    const response = await fetch('/api/ai/chat', { method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({task:'verify-fitting', q:words, fields:keys}), signal });
    if (response.ok) return checkedReading(words,(await response.json()).candidate);
  } catch { /* A spoken clarification is already available locally. */ }
}
