import { spokenChoices } from './requirements.ts';
import { foldNumbers } from './numbers.ts';
import { FIELDS, GARMENTS, META } from './vocab.ts';

const tokens=(s:string)=>s.normalize('NFC').toLowerCase().replace(/़/gu,'').match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
const features=[...spokenChoices.flatMap(([, , aliases])=>aliases),...FIELDS.flatMap(f=>f.syn),...GARMENTS.flatMap(g=>g.syn),
  'pocket pockets jeb zeb जेब जेबें पाकेट पॉकेट piping seam seams hem stitch stitching stripe stripes pleat pleats embroidery border lace trim button buttons pin tuck tucks lining zip zipper flare dart elastic slit design दरी डोरी मोरी कढ़ाई सिलाई लेस बॉर्डर अस्तर कट सिलवट डिजाइन कपड़ा'];
const subject=new Set(features.flatMap(tokens));
const allowed=new Set([...subject,...tokens('add keep match cut put sew stitch attach remove omit skip use make need want leave take allow extra with without no not do don t one two on in into inside outside left right side one both for my the a an at it and of to from by up down longer shorter looser tighter loose tight high low deep regular small big phone mobile front back plain red blue gold silver green black white ivory cotton silk satin lining same as sample photo please narrow wide single double contrast half full inches inch cm middle elbow wrist तक तरफ़ वाली वाला लगाना लगाएं लगाइए रखो रखना रखें के लिए फोन फ़ोन मोबाइल एक दो बाएं बाएँ बायीं दाएं दाएँ दायीं दोनों मत नहीं और का की में पर आगे पीछे थोड़ा छोटा बड़ी लंबा हटा देना इस बिना नीला लाल हरा सुनहरा andar bahar rakho rakhna lagana lagao mat nahi ek do baaye daaye ke liye ka ki pe par aur aage peeche piche tak thoda phone')]);
/** Auto-written notes accept complete work clauses. The original conversation stays in the live session. */
export function fittingNote(input:string):string|undefined {
  const clauses=input.trim().replace(/[.।]+$/u,'').split(/[,;!?।\n]+|(?<!\d)\.|\.(?!\d)|\s+(?:and|aur|और)\s+/iu);
  const accepted=clauses.map(c=>c.trim()).filter(c=>{
    const words=tokens(c);
    return words.length>0 && words.some(w=>subject.has(w)) && words.every(w=>allowed.has(w) || /^\d{1,3}$/u.test(w));
  });
  return accepted.length ? accepted.join(', ').slice(0,300) : undefined;
}
const taskWords=new Set([...Object.values(META).flat().flatMap(tokens),...tokens('aage peeche elbow short shorter length shoulder inch inches centimetres cm rate per each whole order amount rupees rupaye item pieces piece group number actually final last correction is was now that it should could would can much how which what or if nahi nahin hai hain ji chest waist sleeve measurements measurement daam silai final kitna कितना चाहिए है होना कितना समूह पीस नंबर राशि कुल इंच सेंटीमीटर शाती')]);
/** Admit only fitting vocabulary to text review. Mixed private clauses need a fresh instruction. */
export function reviewableClause(value:string) {
  if (/@|(?:\d[ -]?){10}/u.test(value)) return false;
  return foldNumbers(tokens(value)).every(t=>t.n!==undefined || allowed.has(t.t) || taskWords.has(t.t));
}
export function pocketNote(raw:string) {
  const lines=fittingNote(raw)?.split(', ');
  return lines?.find(line=>/(?:^|\s)(?:pockets?|जेब|पॉकेट|पाकेट|jeb|zeb)(?:\s|$)/iu.test(line));
}
