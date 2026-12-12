import { foldNumbers } from './numbers.ts';
import { normalize, type Item } from './parse.ts';
import { GARMENTS, META } from './vocab.ts';

const each = /(?:^| )(?:per|each|every|apiece|har|prati|हर|प्रति|প্রতি)(?: |$)/u;
const garmentWords=GARMENTS.map(g=>({key:g.key,words:[g.key,...g.syn].map(normalize)}));
const has=(line:string,word:string)=>(' '+line+' ').includes(' '+word+' ');
type Quote={count:number;rate:number;total:number};
/** An unqualified multi-piece stitching amount needs an explicit basis before it can set a bill. */
export function unbasedStitching(words:string,items:Item[]):number|undefined {
  if (items.reduce((n,it)=>n+(it.quantity??1),0)<2) return;
  const line=normalize(words),parts=foldNumbers(line.split(' '));
  if (!META.price.some(w=>has(line,normalize(w))) || /(?:^| )(?:total|कुल|टोटल|पूरे|whole|all)(?: |$)/u.test(line)) return;
  const labels=new Set([...META.price,...META.rupee,'hai','है','is','का','की','ka','ki','charge','for','the','please'].map(normalize));
  const nums=parts.filter(t=>t.n!==undefined && !t.weak);
  if (nums.length===1 && parts.every(t=>t.n!==undefined || labels.has(t.t)) && !/[-−?？]/u.test(words)) return nums[0].n;
}
export function stitchingQuote(words:string,items:Item[]):Quote|'clarify'|undefined {
  const line=normalize(words);
  if (!each.test(line)) return;
  const charge=META.price.some(w=>has(line,normalize(w)));
  if (!charge && !/(?:₹|rupees?|rupaye|रुपये|रुपए|रुपया)/iu.test(words)) return;
  const excluded=[...META.advance,...META.shipping,'material','fabric','meter','metre','metre','yard','कपड़ा','मीटर','refund','minus','negative','discount','less','or','या','नहीं','nahi','if','अगर','would','should','क्या','kya'];
  if (excluded.some(w=>has(line,normalize(w))) || /[-−]\s*\d|[?？]/u.test(words)) return 'clarify';
  const nums=foldNumbers(line.split(' ')).filter(t=>t.n!==undefined && !t.weak);
  const rate=nums[0]?.n;
  if (nums.length!==1 || rate===undefined || rate<=0 || !items.length) return 'clarify';
  const mentioned=garmentWords.filter(g=>g.words.some(w=>has(line,w) || has(line,w+'s')));
  const generic=/(?:^| )(?:item|piece|garment|pcs|पीस|नग|कपडे)s?(?: |$)/u.test(line);
  if ((!mentioned.length && !generic && !has(line,'each') && !has(line,'apiece')) ||
      items.some(it=>!it.garment || (mentioned.length && !mentioned.some(g=>g.key===it.garment)))) return 'clarify';
  const known=new Set([...garmentWords.flatMap(g=>g.words.flatMap(w=>[...w.split(' '),w+'s'])),...META.price,...META.rupee,
    'per','each','every','apiece','har','हर','प्रति','prati','item','items','piece','pieces','garment','garments','pcs','पीस','नग','की','का','ki','ka','is','rupees','rupaye','for','the','at','hai','है','charge','me','में','please'].flatMap(w=>normalize(w).split(' ')));
  if (!foldNumbers(line.split(' ')).every(t=>t.n!==undefined || known.has(t.t))) return 'clarify';
  const count=items.reduce((n,it)=>n+(it.quantity??1),0);
  const total=Math.round(rate*100)*count/100;
  return Number.isSafeInteger(count) && count>0 && total<10000000 ? {rate,count,total} : 'clarify';
}
