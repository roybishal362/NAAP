import type { Tok } from './numbers.ts';
import type { Material } from './billing.ts';

const units: Record<string,string> = {
  metre:'m', metres:'m', meter:'m', meters:'m', m:'m', मीटर:'m', মিটার:'m',
  yard:'yd', yards:'yd', गज:'yd', गज़:'yd', गजों:'yd', गज़:'yd',
  piece:'pcs', pieces:'pcs', pcs:'pcs', पीस:'pcs', नग:'pcs',
  pair:'pair', pairs:'pair', जोड़ी:'pair', जोडी:'pair', जोड़े:'pair',
  roll:'roll', rolls:'roll', रोल:'roll',
};
const names = new Set('cotton silk satin muslin linen velvet georgette chiffon lace buttons lining कपास कॉटन सूती रेशम सिल्क साटन मलमल लिनन मखमल शिफॉन जॉर्जेट लेस बटन अस्तर'.split(' '));
const introducers = new Set(['material','सामग्री','मैटेरियल','सामान','উপকরণ']);
const rateMarkers = new Set(['at','rate','@','कीमत','रेट','दर','का','के','काे','দরে']);
const currency = new Set(['rupee','rupees','rs','रुपये','रुपए','रुपया','रुपये','টাকা']);
const per = new Set(['per','a','each','प्रति','प्रत्येक','প্রতি']);

/** Consume a named, quantified material as a single span. Its rate can never become stitching or a measurement. */
export function materialAt(tokens: Tok[], at:number): {end:number; line?:Material} | undefined {
  const first = tokens[at]?.t;
  if (!introducers.has(first) && !names.has(first)) return;
  const start = introducers.has(first) ? at + 1 : at;
  let cursor = start;
  while (cursor < start + 4 && tokens[cursor] && tokens[cursor].n === undefined) cursor++;
  if (cursor === start || !tokens[cursor] || tokens[cursor].n === undefined) return;
  const name = tokens.slice(start,cursor).map(t=>t.t).join(' ');
  const quantity = tokens[cursor++].n!;
  const unit = units[tokens[cursor]?.t];
  if (!unit) return;
  cursor++;
  let marked = false;
  while (rateMarkers.has(tokens[cursor]?.t) || currency.has(tokens[cursor]?.t)) { marked = true; cursor++; }
  const rate = tokens[cursor]?.n;
  if (rate === undefined || !marked && !(currency.has(tokens[cursor+1]?.t) || per.has(tokens[cursor+1]?.t))) return {end:cursor};
  cursor++;
  if (currency.has(tokens[cursor]?.t)) cursor++;
  if (per.has(tokens[cursor]?.t)) {
    if (units[tokens[cursor+1]?.t] && units[tokens[cursor+1].t] !== unit) return {end:cursor+2};
    cursor++;
    if (units[tokens[cursor]?.t]) cursor++;
  }
  return {end:cursor, line:quantity > 0 && quantity <= 100000 && rate >= 0 && rate <= 10000000 ? {name,quantity,unit,rate} : undefined};
}
