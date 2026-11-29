import { repairTranscript } from './asrFix.ts';
import { foldNumbers } from './numbers.ts';
import { normalize, parse } from './parse.ts';
import { FIELDS, META, type FieldKey } from './vocab.ts';

export interface FittingContext { field?: FieldKey; awaiting?: boolean; item: number }
const fieldWords = FIELDS.flatMap(f => f.syn.map(s => ({key:f.key, text:normalize(s)})))
  .sort((a,b) => b.text.length - a.text.length);
const correction = /^(?:no|nope|sorry|actually|i mean|nahi|nahin|nhi|नहीं|नही|सॉरी|नै)\s+/u;
const smallWords = new Set(['it','is','s','its','make','that','inches','inch','please','actually','now','ab','अब','रखो','रखना','यह','ये','वो','तो','इंचे','इंचेस','है','हैं','इंच','होगा','करो','कर','दो','hai','inch','karo']);
function standaloneNumber(text: string) {
  const tokens = foldNumbers(text.split(' '));
  const nums = tokens.filter(t => t.n !== undefined && !t.weak);
  // “45 45”: a tailor often repeats the value while reading the tape.
  if (!nums.length || nums.some(t => t.n !== nums[0].n) || tokens.some(t => !nums.includes(t) && !smallWords.has(t.t))) return;
  return nums[0].n;
}

/** Context belongs to one garment. Unlabelled numbers need either a pending field or an explicit correction. */
export function fittingPhrase(raw: string, context: FittingContext, hasName: boolean) {
  let text = repairTranscript(raw);
  // In a measurement phrase, English recognizers commonly spell “waist” as “waste”.
  if (text.startsWith('waste ') && standaloneNumber(text.slice(6)) !== undefined) text = 'waist '+text.slice(6);
  if (context.field && (context.awaiting || correction.test(text))) {
    const n = standaloneNumber(text.replace(correction,''));
    if (n !== undefined) text = fieldWords.find(f => f.key === context.field)!.text + ' ' + n;
  }
  const repeatLast = /^(?:what did you hear|repeat (?:that|last measurement|the last measurement)|kitna likha|naap dohrao|कितना लिखा|कितना लिखा है|नाप दोहराओ|नाप दोहराना|फिर से बताओ)$/u.test(text);
  // ASR can end a phrase midway through “the chest is …” or “कमर का नाप है …”.
  const fieldEnding = text.replace(/(?:\s+(?:is|measures|measurement|size|ki|ka|ke|hai|naap|का|की|के|नाप|है|हैं|साइज|माप))+$/u,'');
  const ending = fieldWords.find(f => fieldEnding === f.text || fieldEnding.endsWith(' '+f.text));
  const result = parse(text);
  const words = text.split(' ');
  const hasNumber = foldNumbers(words).some(t=>t.n !== undefined && !t.weak);
  const hasField = fieldWords.some(f=>(' '+text+' ').includes(' '+f.text+' '));
  const hasCorrection = correction.test(text);
  // An isolated weekday in background conversation is insufficient to schedule a delivery.
  if (result.delivery && !result.items.some(i=>i.garment) && !META.delivery.some(term=>(' '+text+' ').includes(' '+normalize(term)+' ')) && words.length>2)
    delete result.delivery;
  // Recognizers write “होगया” as one word and tailors add “है / जी”; all of them end the fitting.
  if (/^(?:(?:बस|चलो|ठीक है|अच्छा|ok|okay|bas)\s+)?(?:done|all done|ho gaya|hogaya|हो ?गया|हो ?गई|हो ?गयी|हो ?गए|हो ?गये)(?:\s+(?:है|हैं|जी|hai|ji))?$/u.test(text)) result.intent = 'finish';
  // Recognition often includes surrounding conversation. Only a standalone reply can approve a slip.
  const approvalOnly = /^(?:(?:yes|yeah|yep|okay|ok|correct|save|it|please|kar|karo|do|haan|han|ha|theek|thik|hai|sahi|हां|हाँ|हांजी|हाँजी|जी|जी हां|ठीक|है|सही|ओके|बिल्कुल|कर|करो|दो|सेव|likh|likho|lo|write|लिख|लिखो|लो|दीजिए|दीजिये|लीजिए|रख)(?:\s+|$))+$/u.test(text);
  if (result.intent === 'confirm' && !approvalOnly) result.intent = 'empty';
  // “लिख दो” / “हाँ लिख दो”: the दो here means “do it”, not the number two.
  else if (approvalOnly && result.intent !== 'confirm' && /(?:^|\s)(?:yes|yeah|ok|okay|haan|han|theek|thik|sahi|likh|likho|write|save|हां|हाँ|जी|ठीक|सही|ओके|बिल्कुल|लिख|लिखो|सेव)(?:\s|$)/u.test(text)) {
    result.intent = 'confirm'; result.items = []; result.warnings = []; delete result.lastMeasurement;
  }
  const explicit = META.name.some(s => (' '+text+' ').includes(' '+normalize(s)+' '));
  if (result.name && !explicit && (hasName || !result.items.some(i => i.garment))) delete result.name;
  const field = result.lastMeasurement;
  const tail = ending && result.items.at(-1)?.measurements[ending.key] === undefined ? ending : undefined;
  let next = tail ? {field:tail.key,awaiting:true} : field ? {field,awaiting:false} : undefined;
  if (result.warnings.includes('unassigned-number') && !tail) next = undefined;
  const unassignedValue = !next && result.warnings.includes('unassigned-number') ? standaloneNumber(text.replace(correction,'')) : undefined;
  return {result,next,repeatLast,unassignedValue,measurementMentioned:hasNumber || hasField || hasCorrection};
}
