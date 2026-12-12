import { fittingNote, reviewableClause } from './fittingNotes.ts';
import { checkedReading } from './fittingVerification.ts';
import { needsOrderTotal } from './billing.ts';
import { foldNumbers } from './numbers.ts';
import { standaloneNumber } from './dictation.ts';
import { normalize, type ParseResult } from './parse.ts';
import { FIELDS, META } from './vocab.ts';

type Row = { role?: unknown; quote?: unknown; field?: unknown; valueWords?: unknown; fieldWords?: unknown };
const tentative = /[?？]|(?:^|[\s,])(?:should|could|would|maybe|either|if|what if|instead of|or|क्या|अगर|या|शायद|kya|agar|shayad|ya)(?:[\s,.?!]|$)/iu;

/** Suggestions always go through spoken or on-screen review. Only quoted words can supply a number or design instruction. */
export function validatedReview(text:string, rows:unknown): ParseResult | undefined {
  if (!Array.isArray(rows) || tentative.test(text)) return;
  const result:ParseResult = {intent:'order', items:[{measurements:{}}], removals:[], warnings:[]};
  const clauses = text.split(/(?<!\d)[.!;?।\n]+|[.!;?।\n]+(?!\d)/u).map(s=>s.trim().replace(/[,\s]+$/u,'')).filter(Boolean);
  const notes = new Set<string>();
  const numeric = new Map<string,Set<number>>();
  for (const entry of rows) {
    if (!entry || typeof entry !== 'object') continue;
    const row = entry as Row;
    if (typeof row.quote !== 'string' || !row.quote.trim() || !text.includes(row.quote) || tentative.test(row.quote)) continue;
    const quote = row.quote.trim().replace(/[.!?।;,]+$/u,'').trim();
    const clause = clauses.find(s=>s===quote);
    if (!clause) continue;
    if (row.role === 'design' && !/[₹\d०-९০-৯]/u.test(quote)) { const note=fittingNote(quote); if (note) notes.add(note); }
    if (row.role === 'measurements') {
      if (/\b(?:cm|centimet(?:er|re)s?|mm|meters?)\b|सेंटीमीटर|सेमी/iu.test(text)) continue;
      const reading = checkedReading(row.quote,row);
      if (reading) {
        const values = numeric.get(reading.key) ?? new Set<number>();
        numeric.set(reading.key,values.add(reading.value));
      }
    }
    if (row.role === 'billing' && (row.field === 'price' || row.field === 'advance' || row.field === 'shipping') &&
        typeof row.valueWords === 'string' && row.quote.includes(row.valueWords) && !/(?:^|\s)(?:negative|minus|less|refund|reduced by|घटा|घटाकर)(?:\s|$)|[-−]\s*\d/iu.test(clause)) {
      const value = standaloneNumber(normalize(row.valueWords));
      const label = ' '+normalize(clause)+' ';
      const mentions=(aliases:string[])=>aliases.some(a=>label.includes(' '+normalize(a)+' '));
      const shipping=mentions(META.shipping), advance=mentions(META.advance);
      if (shipping && advance) continue;
      const field=shipping?'shipping':advance?'advance':mentions(META.price)?'price':undefined;
      if (field!==row.field) continue;
      const numbers = foldNumbers(normalize(clause).split(' ')).filter(t=>t.n !== undefined && !t.weak);
      if (numbers.length!==1 || numbers[0].n!==value) continue;
      if (value === undefined || value < 0 || value >= 10000000 || needsOrderTotal(row.quote) || /\b(per|every)\b|प्रति/iu.test(row.quote)) continue;
      const values = numeric.get(row.field) ?? new Set<number>();
      numeric.set(row.field,values.add(value));
    }
  }
  for (const [key,values] of numeric) {
    if (values.size !== 1) continue;
    const [v] = values;
    if (key === 'price' || key === 'advance' || key === 'shipping') result[key] = v;
    else {
      const f = FIELDS.find(f => f.key === key);
      if (f) result.items[0].measurements[f.key] = v;
    }
  }
  if (notes.size) result.items[0].design = [...notes].sort((a,b)=>text.indexOf(a)-text.indexOf(b)).join('\n');
  if (Object.keys(result.items[0].measurements).length || result.items[0].design || result.price !== undefined || result.advance !== undefined || result.shipping !== undefined) return result;
}

export async function requestWorkReview(text:string, signal:AbortSignal, role?:import('./fittingRouter.ts').Specialist) {
  if (!reviewableClause(text) || text.length > 300 || text.trim().length < 5 || tentative.test(text) || /(?:\d[ -]?){10}|@/u.test(text)) return;
  try {
    const response = await fetch('/api/ai/chat', {method:'POST', signal, headers:{'Content-Type':'application/json'},
      body:JSON.stringify({task:'review-work', q:text, roles: role ? [role] : undefined, fields:FIELDS.map(f=>f.key)})});
    if (response.ok) return validatedReview(text,(await response.json()).rows);
  } catch { /* Synchronous fitting and the transcript stay available. */ }
}
