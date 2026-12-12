import { standaloneNumber } from './dictation.ts';
import { normalize, type Item } from './parse.ts';
import { piecePhotos } from './piecePhotos.ts';
import { toLatin } from './translit.ts';
import { GARMENTS } from './vocab.ts';

const colors = [
  ['blue','navy','neela','neeli','neele','नीला','नीली','नीले'],
  ['red','laal','lal','लाल'], ['green','hara','hari','hare','हरा','हरी','हरे'],
  ['white','safed','सफेद'], ['black','kala','kali','kale','काला','काली','काले'],
  ['purple','violet','बैंगनी','baingani','पर्पल','परपल','पार्पल'],['brown','भूरा','भूरी'],['orange','नारंगी'],['grey','gray','स्लेटी'],
  ['pink','gulabi','गुलाबी'],['yellow','peela','peeli','पीला','पीली'],
].map(group=>group.map(normalize));
const garmentAliases=GARMENTS.map(g=>({key:g.key,words:[g.key,...g.syn].map(normalize)}));
const ordinals = [
  ['first','pehla','पहला','पहली'],['second','doosra','dusra','दूसरा','दूसरी'],
  ['third','teesra','तीसरा','तीसरी'],['fourth','chautha','चौथा','चौथी'],
];
const includes = (line:string,word:string)=>(' '+line+' ').includes(' '+word+' ');

export function chosenPosition(words:string) {
  const line=normalize(words).replace(/^(?:the|group|समूह|number|नंबर) /u,'').replace(/ (?:one|वाला|वाली|group|समूह)$/u,'');
  if (/^\d+$/u.test(line)) return Number(line);
  const digit=standaloneNumber(line);
  if (digit!==undefined) return digit;
  const index=ordinals.findIndex(o=>o.some(term=>line===normalize(term)));
  return index<0 ? undefined : index+1;
}
const positionWord=String.raw`((?:(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety) (?:one|two|three|four|five|six|seven|eight|nine)(?= |$))|[\p{L}\p{M}\d]+)`;
const groupCommand=new RegExp('(?:^| )(?:group|समूह|ग्रुप) (?:number |नंबर )?'+positionWord+'(?= |$)','u');
const pieceCommand=new RegExp('(?:^| )(?:piece|पीस) (?:number |नंबर )?'+positionWord+'(?= |$)','u');
const ordinalPiece=new RegExp('(?:^| )('+ordinals.flat().join('|')+') (?:piece|पीस)(?= |$)','u');
function pieceRef(line:string) {
  const match=line.match(ordinalPiece) ?? line.match(pieceCommand);
  const index=match && chosenPosition(match[1]);
  if (match && typeof index==='number') return {match:match[0],index};
}
export function groupInstruction(words:string) {
  let line=normalize(words);
  const group=line.match(groupCommand);
  if (group && chosenPosition(group[1])!==undefined) line=line.replace(group[0],' ');
  const piece=pieceRef(line);
  if (piece) line=line.replace(piece.match,' ');
  return piece || group ? line.replace(/\s+/gu,' ').trim() : words;
}
export interface Target { groups:number[]; explicit:boolean; pieceOnly?:boolean; piece?:number; scoped?:boolean; pieceByGroup?:Record<number,number> }
export function garmentTarget(words:string,items:Item[],active:number):Target {
  const line=normalize(words);
  const numbered=line.match(groupCommand);
  const group=numbered && chosenPosition(numbered[1]);
  const groupsMentioned=[...line.matchAll(new RegExp(groupCommand.source,'gu'))];
  const piecesMentioned=[...line.matchAll(new RegExp(pieceCommand.source,'gu'))].filter(m=>chosenPosition(m[1])!==undefined);
  const multiPart=/^\s+(?:hundred|thousand|सौ|हजार|point|दशमलव|or|या)(?: |$)/u;
  const dubious=[...groupsMentioned,...piecesMentioned].some(m=>multiPart.test(line.slice(m.index!+m[0].length)) || !Number.isInteger(chosenPosition(m[1])));
  const signed=/(?:piece|group|ग्रुप|समूह|पीस)\s+(?:(?:number|नंबर)\s+)?(?:[-−]\d|minus\s|negative\s)/iu.test(words);
  const listed=[...groupsMentioned,...piecesMentioned].some(m=>/^\s+(?:and|aur|और|से|to|through)\s+(?:\d|one\b|two\b|three\b|four\b|पांच|दो|तीन|चार)/u.test(line.slice(m.index!+m[0].length)));
  if (dubious || listed || signed || numbered && group===undefined || groupsMentioned.length>1 || piecesMentioned.length>1)
    return {groups:[],explicit:true,scoped:true};
  const piece=pieceRef(line);
  const instruction=groupInstruction(line);
  const garment=garmentAliases.find(g=>g.words.some(w=>includes(instruction,w)))?.key;
  // A label may be any shop wording. Only treat it as an address in a referring phrase.
  const ref=instruction.match(/(?:^| )([\p{L}\p{M}]+) (?:one|wala|wali|wale|वाला|वाले|वाली|fabric|cloth|कपड़ा|कपड़े)(?= |$)/u);
  const neutral=ref && /^(?:the|this|that|which|on|is|us|iss|उस|इस|किस)$/u.test(ref[1]);
  const word=ref && !neutral ? ref[1] : undefined;
  const reference=instruction.split(/ (?:with|needs|gets|add|लगाओ|लगाना) /u)[0];
  const palette=garment || word ? colors.filter(aliases=>aliases.some(term=>includes(reference,term))) : [];
  const anchors=palette.map(aliases=>[...aliases]);
  if (word && !anchors.some(aliases=>aliases.includes(word)) && !ordinals.flat().includes(word)) anchors.push([word]);
  // Prefer the complete shop label when two groups share a colour (e.g. blue silk and blue cotton).
  const wholeLabels=items.flatMap(item=>piecePhotos(item).map(p=>normalize(p.label ?? ''))).filter(label=>label.includes(' ') && includes(instruction,label));
  if (wholeLabels.length && (garment || word || /(?:^| )(?:on|for|वाले|वाली)(?: |$)/u.test(instruction))) anchors.push(wholeLabels);
  const scoped=Boolean(group!=null || anchors.length || piece);
  const addressed=scoped || garment;
  if (!addressed) return {groups:[active],explicit:false};
  const ordinal=ordinals.findIndex(o=>o.some(term=>includes(normalize(instruction),normalize(term))));
  const pieceByGroup:Record<number,number>={};
  let indices=items.flatMap((item,i)=>{
    if (group!=null && i!==group-1 || garment && item.garment!==garment) return [];
    if (piece && !(piece.index>=1 && piece.index<=(item.quantity ?? 1))) return [];
    if (group==null && !garment && !anchors.length && i!==active) return [];
    if (anchors.length) {
      const matching=piecePhotos(item).filter(photo=>{
        const label=normalize(photo.label ?? '');
        return anchors.every(aliases=>aliases.some(term=>includes(label,term) || includes(toLatin(label),toLatin(term)))) && (!piece || !photo.piece || photo.piece===piece.index);
      });
      if (!matching.length) return [];
      const slots=new Set(matching.map(p=>p.piece));
      // A label attached to several individual pieces cannot safely stand for the whole group.
      if (!piece && !slots.has(undefined) && slots.size>1) return [];
      if (slots.size===1 && matching[0].piece) pieceByGroup[i]=matching[0].piece;
    }
    return [i];
  });
  if (ordinal>=0 && !piece && group==null) indices=indices[ordinal]===undefined ? [] : [indices[ordinal]];
  if (!indices.length && !scoped && garment && ordinal<0) return {groups:[active],explicit:false};
  const slot=piece?.index ?? (indices.length===1 ? pieceByGroup[indices[0]] : undefined);
  return {groups:indices,explicit:true,scoped,...(Object.keys(pieceByGroup).length ? {pieceByGroup} : {}),...(slot!==undefined && {pieceOnly:true,piece:slot})};
}
