import { fittingNote, pocketNote } from './fittingNotes.ts';
import { repairTranscript } from './asrFix.ts';
import { needsOrderTotal } from './billing.ts';
import { foldNumbers } from './numbers.ts';
import { normalize, parse } from './parse.ts';
import { FIELDS, GARMENTS, META, type FieldKey } from './vocab.ts';
import { myAlso, myWordsVersion } from './words.ts';

/** `pair` = the next measurements shown on screen, in order. A run of bare numbers ("28 15") fills them in that order. */
export interface FittingContext { field?: FieldKey; awaiting?: boolean; item: number; pair?: FieldKey[] }
let fieldWordCache: { key: FieldKey; text: string }[] | undefined; let fieldWordVersion = -1;
/** Every spoken word for every measurement, this shop's own words included (longest first). */
function fieldWords() {
  if (!fieldWordCache || fieldWordVersion !== myWordsVersion()) {
    fieldWordCache = [...FIELDS.flatMap(f => f.syn.map(s => ({key:f.key, text:normalize(s)}))), ...myAlso().flatMap(([key, ws]) => ws.map(w => ({key, text:normalize(w)})))]
      .sort((a,b) => b.text.length - a.text.length);
    fieldWordVersion = myWordsVersion();
  }
  return fieldWordCache;
}
// “नहीं, तीस” · “नहीं नहीं, तीस” · “नहीं जी, तीस” · “गलत है, तीस” · “अरे नहीं, तीस”
const correction = /^(?:(?:अरे|ओह|are|arre|oh)\s+)?(?:(?:no|nope|sorry|actually|i mean|nahi|nahin|nhi|galat|wrong|नहीं|नही|सॉरी|नै|गलत|ग़लत)(?:\s+(?:है|हैं|जी|ji|hai|भाई|बहन))?\s+)+/u;
const smallWords = new Set(['it','is','s','its','make','that','inches','inch','please','actually','now','ab','अब','रखो','रखना','यह','ये','वो','तो','इंचे','इंचेस','है','हैं','इंच','होगा','करो','कर','दो','hai','inch','karo']);
export function standaloneNumber(text: string) {
  const tokens = foldNumbers(text.split(' '));
  const nums = tokens.filter(t => t.n !== undefined && !t.weak);
  // “45 45”: a tailor often repeats the value while reading the tape.
  if (!nums.length || nums.some(t => t.n !== nums[0].n) || tokens.some(t => !nums.includes(t) && !smallWords.has(t.t))) return;
  return nums[0].n;
}

/** Two or more different bare numbers ("28 15", "28 and 15"): the values for the fields Naap is asking for. */
export function standaloneRun(text: string) {
  const tokens = foldNumbers(text.split(' '));
  const nums = tokens.filter(t => t.n !== undefined && !t.weak);
  if (nums.length < 2 || new Set(nums.map(t => t.n)).size < 2) return;
  if (tokens.some(t => !nums.includes(t) && !smallWords.has(t.t) && !['aur','and','और','phir','फिर','then','or'].includes(t.t))) return;
  if (tokens.some(t => ['or'].includes(t.t))) return;
  return nums.map(t => t.n!);
}

const garmentNames = new Set(GARMENTS.flatMap(g => g.syn.map(normalize)));

/** A split field may be carried forward only when the whole introduction identifies that field. */
export function namedField(raw: string) {
  const field = normalize(raw).replace(/^(?:(?:the|now|next|ab|अब|अगला|पहले)\s+)+/u, '')
    .replace(/(?:\s+(?:is|measures|measurement|size|ki|ka|ke|hai|naap|का|की|के|नाप|है|हैं|साइज|माप))+$/u, '');
  return fieldWords().find(f => f.text === field)?.key;
}

/** Recognize an introduction separately so a name cannot consume the measurements in the same breath. */
export function fittingIntroduction(raw:string) {
  if (!/(?:maap|map|naap|nap|माप|नाप|fitting|फिटिंग|measurement)/iu.test(raw)) return;
  const line=normalize(raw);
  if (isQuestion(raw,line) || /(?:^| )(?:said|बोला|कहा)(?: |$)/u.test(line)) return;
  const start=line.replace(/^(?:(?:chalo|चलो|ab|अब|aaj|आज|hum|ham|हम) )+/u,'');
  if (/^(?:कल|kal|tomorrow|yesterday|वो|वह|they|उनका|उसका) /u.test(start)) return;
  let introGarment='';
  const fittingStart=start.replace(/ (ka|ki|ke|का|की|के) ([\p{L}\p{M}]+(?: [\p{L}\p{M}]+)?) (?=(?:maap|map|naap|nap|नाप|माप)(?: |$))/u,(whole,owner:string,phrase:string)=>{
    const garment=phrase.replace(/ (?:ka|ki|ke|का|की|के)$/u,'');
    if (!garmentNames.has(garment)) return whole;
    introGarment=garment;
    return ' '+owner+' ';
  });
  const hindi=fittingStart.match(/^([\p{L}\p{M}]+(?: [\p{L}\p{M}]+){0,2}?) (?:ji |जी )?(?:ka|ki|ke|का|की|के) (?:maap|map|naap|nap|नाप|माप|measurements?|मेजरमेंट|fitting|फिटिंग)(?: (?:le (?:rahe|rahi|raha|rhe|rhi) (?:hai|hain|hen|hu|hoon|h)|ले (?:रहे|रही|रहा) (?:हैं|है|हूं)|lete (?:hain|hai)|लेते (?:हैं|है)|lena hai|लेना है))?(?: (.+))?$/u);
  const english=start.match(/^(?:we are taking|we re taking|taking|let s take|i am taking|i m taking) ([\p{L}\p{M}]+(?: [\p{L}\p{M}]+){0,2}?) (?:s )?measurements?(?: (.+))?$/u);
  if (hindi && / (?:ka|ki|ke|का|की|के) (?:maap|map|naap|nap|नाप|माप)$/u.test(start) && !/(?: ji |जी )/u.test(start)) return;
  const match=hindi ?? english;
  if (!match) return;
  const tail=match[2]?.replace(/^(?:aur|और|and) /u,'') ?? '';
  // “Suraj ka maap kal lenge” is a future appointment. Only fitting data may follow the introduction.
  if (tail && !fieldWords().some(f=>(' '+tail+' ').includes(' '+f.text+' ')) && ![...garmentNames].some(g=>(' '+tail+' ').includes(' '+g+' '))) return;
  if (tail && /^(?:kal|कल|nahi|नहीं|baad|बाद|tomorrow|later|will) /u.test(tail)) return;
  const name=answerName(match[1].replace(/जी$/u,''));
  if (name) return {name,tail:[introGarment,tail].filter(Boolean).join(' ')};
}

/** Context belongs to one garment. Unlabelled numbers need either a pending field or an explicit correction. */
export function fittingPhrase(raw: string, context: FittingContext, hasName: boolean) {
  const intro=fittingIntroduction(raw);
  let text = repairTranscript(intro ? intro.tail : raw);
  // A split Hindi half-marker can otherwise silently turn a half inch into a whole inch.
  const unclearHalf = /(?:^|\s)सार है (?=\d|[ऀ-ॿ]+)/u.test(text) && fieldWords().some(f => text.startsWith(f.text+' सार है '));
  if (unclearHalf) text = text.replace(' सार है ', ' साढे ');
  const switchName = text.replace(/^(?:(?:ab|अब|now|next|switch to|back to|अब वापस)\s+)+/u, '').replace(/\s+(?:ka naap|ki naap|का नाप|की नाप|की फिटिंग|measurements?)$/u, '');
  if (garmentNames.has(switchName)) text = switchName;
  else if (switchName === 'blazor' && switchName !== text) text = 'blazer';
  text = text.replace(/^(ho gaya|हो गया|done|all done)\s+(?:suna do|सुना दो|सुनाओ|read (?:it )?back)$/u, '$1');
  // In a measurement phrase, English recognizers commonly spell “waist” as “waste”.
  const waist = text.replace(correction,'');
  if (waist.startsWith('waste ') && standaloneNumber(waist.slice(6)) !== undefined) text = text.replace(/\bwaste\b/u,'waist');
  if (context.field && (context.awaiting || correction.test(text))) {
    const n = standaloneNumber(text.replace(correction,''));
    if (n !== undefined) text = fieldWords().find(f => f.key === context.field)!.text + ' ' + n;
  }
  // Naap shows two measurements to take. "28 15" or "28 and 15" fills them in the order shown, so nobody has to repeat the names.
  // While Naap waits for one field, the pair shown starts with that field: a single number goes to it (above), a run fills the pair.
  if (context.pair && context.pair.length > 1 && (!(context.field && context.awaiting) || context.pair[0] === context.field)) {
    const run = standaloneRun(text.replace(correction,''));
    if (run && run.length <= context.pair.length) text = run.map((n, i) => fieldWords().find(f => f.key === context.pair![i])!.text + ' ' + n).join(' ');
  }
  const repeatLast = /^(?:what did you hear|repeat (?:that|last measurement|the last measurement)|kitna likha|naap dohrao|कितना लिखा|कितना लिखा है|नाप दोहराओ|नाप दोहराना|फिर से बताओ)$/u.test(text);
  // ASR can end a phrase midway through “the chest is …” or “कमर का नाप है …”.
  const fieldEnding = text.replace(/(?:\s+(?:is|measures|measurement|size|ki|ka|ke|hai|naap|का|की|के|नाप|है|हैं|साइज|माप))+$/u,'');
  // “बिना बाजू” (sleeveless) or a design note naming a part (“बोट नेक”) is not a measurement waiting for its value.
  const styleEnding = /(?:^|\s)(?:बिना|bina|no|without|बगैर|बगेर)\s+\S+$/u.test(fieldEnding)
    || META.note.some(term => (' '+text+' ').includes(' '+normalize(term)+' '));
  const ending = styleEnding ? undefined : fieldWords().find(f => fieldEnding === f.text || fieldEnding.endsWith(' '+f.text));
  const result = parse(text);
  if (result.notes) result.notes=fittingNote(result.notes);
  // An explicit spoken instruction can contain an aside. Keep only complete fitting clauses.
  if (/^(?:instructions?|निर्देश)(?:[\s:：]|$)/iu.test(raw.trim())) {
    const note=fittingNote(raw.trim().replace(/^(?:instructions?|निर्देश)[\s:：]+/iu,''));
    for (const item of result.items) item.requirements=note ? {instructions:note} : undefined;
  }
  // Normalization drops the minus sign, so check a signed amount against the original wording as well.
  if ((result.price!==undefined || result.advance!==undefined || result.shipping!==undefined) && needsOrderTotal(raw)) {
    delete result.price; delete result.advance; delete result.shipping;
    result.warnings.push('order-total-needed');
  }
  const words = text.split(' ');
  const hasNumber = foldNumbers(words).some(t=>t.n !== undefined && !t.weak);
  const hasField = fieldWords().some(f=>(' '+text+' ').includes(' '+f.text+' '));
  const hasCorrection = correction.test(text);
  // An isolated weekday in background conversation is insufficient to schedule a delivery.
  if (result.delivery && !result.items.some(i=>i.garment) && !META.delivery.some(term=>(' '+text+' ').includes(' '+normalize(term)+' ')) && words.length>2)
    delete result.delivery;
  // “आज किसकी डिलीवरी है” / “डिलीवरी कब है” asks about deliveries; a question never sets this order's date.
  if (result.delivery && /(?:^|\s)(?:किसकी|किसका|किसके|कौन|कौनसी|कौन सी|कब|क्या|kiski|kiska|kaun|kab|kya|whose|which|when|what)(?:\s|$)/iu.test(text)) delete result.delivery;
  // “कल तक बता दूंगी” (I'll tell you by tomorrow) promises a reply, not a delivery date.
  if (result.delivery && /(?:^|\s)(?:बता|बताऊंगी|बताऊंगा|बताएंगे|बताएंगी|बताती|बताता|फोन|फ़ोन|कॉल|आऊंगी|आऊंगा|आएंगी|आएंगे|आ जाऊंगी|आ जाएगी|आएगी|आएगा|सोच|सोचके|सोचकर|पूछ|पूछके|bata|bataungi|bataunga|batayenge|phone|call|aaungi|aaunga|aayegi|aayenge|soch|puch|poochh|tell|let you know)(?:\s|$)/u.test(text)
    && !/(?:^|\s)(?:डिलीवरी|डिलिवरी|डेलिवरी|delivery|deliver|चाहिए|chahiye|देना है|dena hai|तैयार|taiyar|ready)(?:\s|$)/u.test(text))
    delete result.delivery;
  // Recognizers write “होगया” as one word and tailors add “है / जी”; all of them end the fitting.
  // Only a phrase that is nothing but “done” ends it: “खाना हो गया”, “बस आ गई”, “हो गया क्या” are talk.
  const finishOnly = /^(?:(?:बस|चलो|ठीक है|अच्छा|ok|okay|bas|chalo)\s+)?(?:done|all done|finish|finished|ho gaya|hogaya|हो ?गया|हो ?गई|हो ?गयी|हो ?गए|हो ?गये|बस इतना|bas itna|खत्म|ख़त्म|khatam|बस|bas)(?:\s+(?:है|हैं|जी|hai|ji))?$/u.test(text);
  if (finishOnly) result.intent = 'finish';
  else if (result.intent === 'finish') result.intent = 'empty';
  // A “नहीं” inside a longer sentence (“नहीं नहीं, आज नहीं आ पाएगी”) is talk, not a reply to Naap.
  if (result.intent === 'deny' && text.split(' ').filter(w => !/^(?:नहीं|नही|nahi|nahin|nhi|no|nope|गलत|ग़लत|galat|wrong|जी|ji|है|hai|अरे|are|ये|यह|वो|सही|ठीक)$/u.test(w)).length > 1) result.intent = 'empty';
  // Recognition often includes surrounding conversation. Only a standalone reply can approve a slip.
  const approvalOnly = /^(?:(?:yes|yeah|yep|okay|ok|correct|right|that|thats|that's|is|go|ahead|save|it|please|kar|karo|do|haan|han|ha|theek|thik|hai|sahi|agla|अगला|आगे|हां|हाँ|हांजी|हाँजी|जी|जी हां|ठीक|है|सही|ओके|बिल्कुल|कर|करो|दो|सेव|likh|likho|lo|write|लिख|लिखो|लो|दीजिए|दीजिये|लीजिए|रख)(?:\s+|$))+$/u.test(text);
  if (result.intent === 'confirm' && !approvalOnly) result.intent = 'empty';
  // “लिख दो” / “हाँ लिख दो”: the दो here means “do it”, not the number two.
  else if (approvalOnly && result.intent !== 'confirm' && /(?:^|\s)(?:yes|yeah|ok|okay|correct|right|haan|han|theek|thik|sahi|likh|likho|write|save|हां|हाँ|जी|ठीक|सही|ओके|बिल्कुल|लिख|लिखो|सेव)(?:\s|$)/u.test(text)) {
    result.intent = 'confirm'; result.items = []; result.warnings = []; delete result.lastMeasurement;
  }
  const explicit = META.name.some(s => (' '+text+' ').includes(' '+normalize(s)+' '));
  if (result.name && !explicit && (hasName || !result.items.some(i => i.garment))) delete result.name;
  // “उसका नाम क्या है” asks a name, it does not give one; a long sentence about the customer does not rename her.
  if (result.name && (/(?:^|\s)(?:क्या|कौन|किसका|किसकी|kya|kaun|what|who|is|was)(?:\s|$)/iu.test(result.name) || hasName && words.length > 5)) delete result.name;
  if (intro && !hasName) {result.name=intro.name;result.intent='order';}
  if (/(?:^|\s)(?:suggested|recommended|said|बताया|सुझाया)(?:\s|$)/iu.test(text)) delete result.name;
  if (/^(?:please )?(?:save (?:the |this )?order|confirm order|(?:order|ऑर्डर|आर्डर) (?:save|सेव|सहेज)(?: (?:karo|kar do|करो|कर दो|दो))?)$/iu.test(text)) {
    result.intent='confirm'; result.items=[]; delete result.name;
  }
  // Money and dates need their own word in mid-fitting talk: “सब्जी वाले को बीस रुपये दो” is not the price.
  const said = (list: readonly string[]) => list.some(term => (' '+text+' ').includes(' '+normalize(term)+' '));
  if (result.price !== undefined && !said(META.price) && result.advance === undefined && !result.items.some(i => i.garment) && words.length > 3) delete result.price;
  // “पेट्रोल का रेट सौ रुपये हो गया”: the price of something else is not this order's price.
  if (result.price !== undefined && !result.items.some(i => i.garment) && (
    /(?:^|\s)(?:पेट्रोल|डीजल|डीज़ल|गैस|सिलेंडर|दूध|सब्जी|सब्ज़ी|किराया|किराए|भाड़ा|भाड़ा|बिजली|टिकट|ऑटो|रिक्शा|टैक्सी|सोना|सोने|चांदी|प्याज|टमाटर|आटा|चावल|दाल|तेल|फीस|किलो|petrol|diesel|gas|cylinder|milk|doodh|sabzi|sabji|rent|kiraya|bijli|electricity|ticket|auto|rickshaw|taxi|gold|sona|fees|kilo)(?:\s|$)/u.test(text)))
    delete result.price;
  // “पांच सौ का नोट है क्या” is a question, not a design note.
  if (result.notes && /(?:^|\s)(?:क्या|kya)$/u.test(text)) delete result.notes;
  // “डिज़ाइन वाली किताब दिखाओ” asks for the design book; “… दिखाओ / लाओ” is a request to someone, not a note for the slip.
  if (result.notes && (/^(?:वाली|वाला|वाले|की|का|के|wali|wala|wale|ki|ka|ke)(?:\s|$)/u.test(result.notes)
    || /(?:^|\s)(?:दिखाओ|दिखा दो|दिखाना|दिखाइए|दिखाइये|लाओ|ले आओ|लाना|लाइए|लेकर आओ|बुलाओ|ढूंढो|खोलो|dikhao|dikha do|lao|le aao|show|bring|open)(?:\s+(?:ना|जी|na|ji|please))?$/u.test(text)))
    delete result.notes;
  // “लंबाई एक इंच बढ़ा दो” is a change, not a size. Writing 1 would be wrong; ask for the full value instead.
  // A number that counts something else (“पांच बजे”, “बारह नंबर”, “दो दिन”, “बीस तारीख”) is not a measurement.
  // “कमर आधा इंच ढीली”: half an inch has no digit, so it is found here (one field named, a clear direction).
  const halfInch = /(?:^|\s)(?:आधा|आधी|aadha|adha|half|आधे)\s+(?:इंच|inch|inches)(?:\s|$)/u.test(text) && !result.items.some(i => Object.values(i.measurements).some(v => v !== undefined));
  const halfField = halfInch ? fieldWords().find(f => (' ' + text + ' ').includes(' ' + f.text + ' '))?.key : undefined;
  const relative = /(?:^|\s)(?:छोटी|छोटा|छोटे|बड़ी|बड़ा|बडी|बडा|गहरा|गहरी|ऊंचा|ऊंची|chhota|chhoti|bada|badi|gehra|shorter|longer|deeper|बढ़ा|बढ़ाओ|बढ़ाना|बढा|बढ़ाओ|घटा|घटाओ|घटाना|कम|ज़्यादा|ज्यादा|ढीला|ढीली|टाइट|badha|badhao|ghata|ghatao|kam|zyada|jyada|dheela|tight|loose|increase|decrease|reduce|less|more)(?:\s|$)/u.test(text)
    && (result.items.some(i => Object.values(i.measurements).some(v => v !== undefined && v < 6)) || halfField !== undefined);
  // “बाजू दो इंच छोटी”, “कमर आधा इंच ढीली”: a change BY an amount. Never written as the value itself; the conversation
  // turns it into a proposal from the current value when the direction is clear (“ऊँचा गला” is not: higher = shallower).
  let relativeChange: { key: FieldKey; delta: number } | undefined;
  if (relative) {
    const only = (halfField ? [[halfField, 0.5]] : result.items.flatMap(i => Object.entries(i.measurements).filter(([, v]) => v !== undefined))) as [FieldKey, number][];
    const down = /(?:^|\s)(?:छोटी|छोटा|छोटे|कम|घटा|घटाओ|घटाना|घटा दो|टाइट|chhota|chhoti|chhote|kam|ghata|ghatao|tight|shorter|reduce|decrease|less)(?:\s|$)/u.test(text);
    const up = /(?:^|\s)(?:बड़ी|बड़ा|बडी|बडा|गहरा|गहरी|बढ़ा|बढ़ाओ|बढ़ाना|बढा|ज़्यादा|ज्यादा|ढीला|ढीली|लूज़|लूज|bada|badi|gehra|gehri|badha|badhao|zyada|jyada|dheela|dheeli|loose|longer|deeper|increase|more)(?:\s|$)/u.test(text);
    if (only.length === 1 && up !== down) relativeChange = { key: only[0][0], delta: up ? only[0][1] : -only[0][1] };
    for (const it of result.items) it.measurements = {}; delete result.lastMeasurement; result.warnings = result.warnings.filter(w => w !== 'unassigned-number');
  }
  if (result.advance !== undefined && !said(META.advance) && words.length > 3) delete result.advance;
  // A question (“would full sleeves cost more?”, “कमर तीस कर दें क्या”) is not a decision: nothing is written.
  // What it would have changed is kept as a proposal the tailor can apply with one tap.
  let proposal: typeof result | undefined;
  if ((isQuestion(raw, text) || unclearHalf && result.lastMeasurement) && hasDecision(result)) {
    proposal = structuredClone(result);
    result.items = [{ measurements: {} }]; delete result.lastMeasurement; result.warnings = [];
    delete result.price; delete result.advance; delete result.shipping; delete result.materials; delete result.delivery; delete result.notes; delete result.name; delete result.phone;
    result.intent = 'empty';
  }
  // “one left pocket for my phone” / “बाएँ जेब फोन के लिए”: a pocket request is kept as an instruction, in her words.
  else if (/(?:^|\s)(?:pocket|pockets|पॉकेट|पाकेट|जेब|jeb|zeb)(?:\s|$)/iu.test(text) && !result.items.some(i => i.requirements?.instructions?.includes(text))) {
    const it = result.items.at(-1)!;
    const words=pocketNote(raw);
    if (words) it.requirements = { ...it.requirements, instructions: [it.requirements?.instructions, words].filter(Boolean).join(', ') };
    if (result.intent === 'empty') result.intent = 'order';
  }
  if (!proposal && result.notes && /(?:^|\s)(?:design|डिजाइन|डिज़ाइन)(?:\s|$)/u.test(text))
    result.items.at(-1)!.design = result.notes;
  const field = result.lastMeasurement;
  const hasWrittenField = result.items.some(i => Object.keys(i.measurements).length > 0);
  const tail = ending && result.items.at(-1)?.measurements[ending.key] === undefined
    && (namedField(intro?.tail ?? raw) === ending.key || hasWrittenField || (result.items.some(i => i.garment) && !hasNumber && fieldWords().filter(f => (' '+fieldEnding+' ').includes(' '+f.text+' ')).every(f => f.key === ending.key)))
    ? ending : undefined;
  let next = tail ? {field:tail.key,awaiting:true} : field ? {field,awaiting:false} : undefined;
  if (result.warnings.includes('unassigned-number') && !tail) next = undefined;
  const unassignedValue = !next && result.warnings.includes('unassigned-number') ? standaloneNumber(text.replace(correction,'')) : undefined;
  if (proposal) next = undefined;
  return {result,next:relative ? undefined : next,repeatLast,unassignedValue:relative || proposal ? undefined : unassignedValue,relative,relativeChange,proposal,measurementMentioned:!proposal && (hasNumber || hasField || hasCorrection)};
}

const hasDecision = (r: ReturnType<typeof parse>) => r.items.some(i => i.design || i.quantity || i.requirements || Object.keys(i.measurements).length)
  || r.price !== undefined || r.advance !== undefined || r.shipping !== undefined || Boolean(r.materials?.length || r.notes || r.delivery);
/**
 * Is this a question rather than an instruction? Question words decide; a “?” alone does not, because a tailor
 * reading the tape often says “छाती चौंतीस?” with a rising voice and means the value.
 */
export function isQuestion(raw: string, text: string) {
  const t = ' ' + text.trim() + ' ';
  const words = text.trim().split(/\s+/).length;
  if (/^\s*(?:would|should|could|can|will|shall|does|did|do you|is|are|was|how|what|why|which|whether)\s/iu.test(text)) return true;
  if (/\s(?:or|या|whether|या फिर|অথবা)\s/u.test(t)) return true;
  if (/^\s*(?:क्या|kya)\s/u.test(text) || /\s(?:क्या|kya)\s*$/u.test(t)) return true;
  if (/\s(?:कितना|कितनी|कितने|kitna|kitni|kitne|how much|cost|खर्चा|ज़्यादा पैसे|ज्यादा पैसे|पैसे लगेंगे)\s/u.test(t)) return true;
  return /\?\s*$/.test(raw) && words > 3;
}

const NAME_FILLER = new Set(['जी','ji','ka','का','ki','की','ke','के','ye','ये','यह','yeh','ho','हैं','hai','है','naam','naap','नाम','order','ordar','odar','आर्डर','ऑर्डर','ओडर','इनका','इनकी','inka','inki','madam','मैडम','mam','ma','आंटी','aunty','ji.','hain','हूँ','hu','mera','मेरा','मेरी','meri','my','name','is','its',"it's",'this','these','the','for']);
/**
 * The tailor was just asked “किसका ऑर्डर है?”. Her answer is a bare name: one to three words,
 * with or without “जी / ka naam / ye … ji ka hai”. Anything with a garment, measurement,
 * number, money or a yes/no is not a name. Returns undefined when it is not clearly a name.
 */
export function answerName(raw: string): string | undefined {
  if (isNoise(raw)) return;
  const text = normalize(raw).replace(/[.,!?।]+/gu, ' ').replace(/\s+/g, ' ').trim();
  const kept = text.split(' ').filter(w => w && !NAME_FILLER.has(w));
  if (!kept.length || kept.length > 3) return;
  if (!kept.every(w => /^[\p{L}\p{M}]+$/u.test(w))) return;
  if (kept.join('').length < 3 || kept.some(w => HALLUCINATIONS.has(w.toLowerCase()))) return;
  // “किसका ऑर्डर है” heard back from Naap's own speaker, or a counter-question, is not a name.
  if (kept.some(w => /^(?:किसका|किसकी|किसके|किस|कौन|क्या|कब|कहाँ|कहां|kiska|kiski|kaun|kya|whose|who|what)$/iu.test(w))) return;
  const r = parse(kept.join(' '));
  const hasData = r.items.some(i => i.garment || i.requirements || Object.keys(i.measurements).length) || r.price !== undefined || r.advance !== undefined || r.delivery || r.phone || r.notes;
  if (hasData || r.intent !== 'order' || r.warnings.length) return;
  if (kept.some(w => fieldWords().some(f => f.text === w))) return;
  if (!r.name) return;
  return kept.map(w => w[0].toUpperCase() + w.slice(1)).join(' ');
}

// Whisper writes these for silence, a beep or hall noise (seen in Naap's own stage tests and widely reported).
// They are never a tailor's words during a fitting, so they are dropped before anything else sees them.
const HALLUCINATIONS = new Set(['धन्यवाद','शुक्रिया','thank you','thanks','thank you so much','thanks for watching','thank you for watching',
  'प्रस्तुति','प्रस्तुति प्रस्तुति','झाल','पूछता है','सब्सक्राइब','subscribe','please subscribe','like and subscribe','बाय','bye','music','संगीत','you',
  'हम्म','हम्','उम्','hmm','hm','um','uh','ah','आह','ओह']);
export function isNoise(raw: string) {
  const t = raw.toLowerCase().replace(/[.,!?।"'()[\]♪*-]+/gu, ' ').replace(/\s+/g, ' ').trim();
  if (!t) return true;
  if (HALLUCINATIONS.has(t)) return true;
  // The same word over and over (“प्रस्तुति प्रस्तुति प्रस्तुति”) is a recognizer loop, unless it is a number said twice.
  const words = t.split(' ');
  return words.length > 1 && words.every(w => w === words[0]) && foldNumbers([words[0]])[0]?.n === undefined;
}
