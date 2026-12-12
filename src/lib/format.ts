import { isAgreed, decisionLine } from './history.ts';
import { billTotals, materialAmount, money, type Charges, type Studio } from './billing.ts';
import { requirementLines } from './requirements.ts';
import { FIELDS, GARMENTS, type FieldKey } from './vocab.ts';
import type { Item } from './parse.ts';
import { myLabel } from './words.ts';

export type Lang = 'hi' | 'en';

const FIELD = Object.fromEntries(FIELDS.map((f) => [f.key, f])) as Record<FieldKey, (typeof FIELDS)[number]>;
const GARMENT = Object.fromEntries(GARMENTS.map((g) => [g.key, g]));

export const fieldLabel = (k: FieldKey, lang: Lang) => myLabel(k, lang) ?? (lang === 'hi' ? FIELD[k].hi : FIELD[k].en);
export const garmentLabel = (k: string | undefined, lang: Lang) => (k && GARMENT[k] ? (lang === 'hi' ? GARMENT[k].hi : GARMENT[k].en) : lang === 'hi' ? 'कपड़ा' : 'Garment');
/** The garment as Naap SAYS it: one word, not the screen's "कोट / ब्लेज़र" (a reply model read that slash as a choice). */
export const spokenGarment = (k: string | undefined, lang: Lang) => garmentLabel(k, lang).split(' / ')[0];
export const garmentFields = (k?: string): FieldKey[] => (k && GARMENT[k] ? GARMENT[k].fields : []);
/** "1 order", "3 orders": English count words that agree with the number. */
export const many = (n: number, one: string, more = one + 's') => `${n} ${n === 1 ? one : more}`;
export const COMMON_FIELDS: FieldKey[] = ['chest', 'waist', 'shoulder', 'length'];
/** The next measurements to take, in the order the garment usually needs them: Naap asks for two at once, so a tailor can say
 *  "waist 28, shoulder 15", "28 and 15" or "28 15" and the numbers land on the two fields shown. */
export const askNext = (item: { garment?: string; measurements: Partial<Record<FieldKey, number>> }, n = 2): FieldKey[] =>
  (item.garment ? garmentFields(item.garment) : COMMON_FIELDS).filter((k) => item.measurements[k] === undefined).slice(0, n);
/** The two measurements shown to take next: the one Naap just asked for (if still empty) and the one after it.
 *  The screen and the listener both use this, so "40, 14" always fills exactly the two fields on screen. */
export const askPair = (item: { garment?: string; measurements: Partial<Record<FieldKey, number>> }, awaiting?: FieldKey): FieldKey[] =>
  awaiting && item.measurements[awaiting] === undefined
    ? [awaiting, ...askNext({ garment: item.garment, measurements: { ...item.measurements, [awaiting]: 0 } }, 1)]
    : askNext(item, 2);

/** 34.5 → "34½", 12.25 → "12¼", 12.75 → "12¾" — how tailors write it. */
export function fmtNum(v: number): string {
  const whole = Math.floor(v);
  const frac = Math.round((v - whole) * 100) / 100;
  const sym: Record<number, string> = { 0: '', 0.25: '¼', 0.5: '½', 0.75: '¾' };
  if (frac in sym) return `${whole || (frac ? '' : '0')}${sym[frac]}`;
  return String(v);
}

/** How the number should be spoken back in Hindi: "साढ़े 34", "सवा 12", "पौने 13", "डेढ़", "ढाई". */
export function spokenNum(v: number, lang: Lang): string {
  const whole = Math.floor(v);
  const frac = Math.round((v - whole) * 100) / 100;
  if (lang === 'en') {
    if (frac === 0.5) return `${whole} and a half`;
    if (frac === 0.25) return `${whole} and a quarter`;
    if (frac === 0.75) return `${whole} and three quarters`;
    return String(v);
  }
  if (v === 1.5) return 'डेढ़';
  if (v === 2.5) return 'ढाई';
  if (frac === 0.5) return `साढ़े ${whole}`;
  if (frac === 0.25) return `सवा ${whole}`;
  if (frac === 0.75) return `पौने ${whole + 1}`;
  return String(v);
}

const HI_MONTHS = ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'];
const HI_DAYS = ['रविवार', 'सोमवार', 'मंगलवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार'];
const isIsoDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

export function fmtDate(iso: string | undefined, lang: Lang): string {
  if (!isIsoDay(iso)) return '';
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (lang === 'hi') return `${HI_DAYS[dt.getDay()]}, ${d} ${HI_MONTHS[m - 1]}`;
  return dt.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
}

export function daysFromToday(iso: string | undefined, today = new Date()): number | undefined {
  if (!isIsoDay(iso)) return undefined;
  const [y, m, d] = iso.split('-').map(Number);
  const a = new Date(y, m - 1, d).getTime();
  const b = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  return Math.round((a - b) / 86400000);
}

export interface OrderLike extends Charges { customerName?: string; phone?: string; homeName?: string; address?: string; studio?: Studio; createdAt?: number; items: Item[]; delivery?: string; orderedOn?: string; notes?: string }

/** The sentence read back to the tailor before saving. */
// Garments that take “की” in Hindi (प्रिया जी की कुर्ती); the rest take “का” (प्रिया जी का ब्लाउज़).
export const FEMININE_GARMENTS = new Set(['kurti', 'salwar', 'pant', 'shirt', 'frock', 'sherwani']);

export function pieceFitLines(item:Item,lang:Lang,before?:Item) {
  return Object.entries(item.pieceMeasurements ?? {}).flatMap(([slot,fit])=>{
    const changed=Object.entries(fit).filter(([k,v])=>before?.pieceMeasurements?.[Number(slot)]?.[k as FieldKey]!==v);
    if (!changed.length) return [];
    const piece=lang==='hi' ? 'पीस '+slot+' / '+(item.quantity ?? 1) : 'Piece '+slot+' of '+(item.quantity ?? 1);
    return [piece+' · '+changed.map(([key,v])=>fieldLabel(key as FieldKey,lang)+' '+fmtNum(v!)+'″').join(', ')];
  });
}

/** The final read-back before saving, said the way a shop helper would: one breath per garment, commas not stops. */
export function readback(o: OrderLike, lang: Lang): string {
  const hi = lang === 'hi';
  const name = o.customerName?.trim();
  const honorific = name && hi && !/\sजी$/u.test(name) ? name + ' जी' : name;
  const lines: string[] = [];
  o.items.forEach((it, i) => {
    const ms = Object.entries(it.measurements).map(([k, v]) => `${fieldLabel(k as FieldKey, lang)} ${spokenNum(v as number, lang)}`);
    const extras = [...pieceFitLines(it,lang), ...(it.catalogueTitle ? [it.catalogueTitle] : []), ...(it.design ? [it.design] : []), ...requirementLines(it.requirements, lang), ...(it.referenceDetail ? [it.referenceDetail] : []),
      ...(it.decisions ?? []).filter(n => n.kind === 'question').map(n => decisionLine(n,lang))];
    const garment = garmentLabel(it.garment, lang);
    const whose = i === 0 && honorific
      ? (hi ? `${honorific} ${FEMININE_GARMENTS.has(it.garment ?? '') ? 'की' : 'का'} ${garment}` : `${honorific}'s ${garment.toLowerCase()}`)
      : garment;
    lines.push(whose + ((it.quantity ?? 1) > 1 ? (hi ? `, ${it.quantity} पीस` : `, ${it.quantity} pieces`) : '') + (ms.length || extras.length ? ': ' + [...extras, ...ms].join(', ') : ''));
  });
  if (!o.items.length && honorific) lines.push(honorific);
  const money_: string[] = [];
  if (o.delivery) money_.push(hi ? `${fmtDate(o.delivery, 'hi')} को डिलीवरी` : `delivery ${fmtDate(o.delivery, 'en')}`);
  if (o.price !== undefined) money_.push(hi ? `${o.price} रुपये` : `${o.price} rupees`);
  for (const line of o.materials ?? []) money_.push(`${line.name}, ${line.quantity} ${line.unit}, ${money(materialAmount(line))}`);
  if (o.shipping !== undefined) money_.push((hi ? 'डिलीवरी शुल्क ' : 'shipping ') + money(o.shipping));
  if (o.materials?.length || o.shipping !== undefined) money_.push((hi ? 'कुल बिल ' : 'bill total ') + money(billTotals(o).total!));
  if (o.advance !== undefined) money_.push(hi ? `${o.advance} एडवांस` : `${o.advance} advance`);
  if (money_.length) lines.push(money_.join(', '));
  lines.push(hi ? 'सेव कर दूँ?' : 'Shall I save it?');
  return lines.join(hi ? '। ' : '. ');
}

export function receiptText(o: OrderLike, shop: string, orderNo: string): string {
  const studio = o.studio;
  const L: string[] = [`*${studio?.shopName || shop}*`];
  for (const line of [studio?.tailorName, studio?.shopPhone, studio?.shopAddress]) if (line) L.push(line);
  L.push(`Order ${orderNo.startsWith('NP-') ? orderNo : '#' + orderNo}` + (o.createdAt ? ' · ' + new Date(o.createdAt).toLocaleDateString('en-IN') : ''));
  if (o.customerName) L.push(`ग्राहक / Customer: ${o.customerName}`);
  if (o.phone) L.push(o.phone);
  if (o.address) L.push(o.address);
  for (const it of o.items) {
    L.push('', `*${garmentLabel(it.garment, 'hi')} / ${garmentLabel(it.garment, 'en')}*`);
    if ((it.quantity ?? 1) > 1) L.push(`पीस / Pieces: ${it.quantity}`);
    if (it.catalogueTitle) L.push(it.catalogueTitle);
    const hindi = requirementLines(it.requirements,'hi');
    requirementLines(it.requirements,'en').forEach((line,i) => L.push(hindi[i] === line ? line : hindi[i] + ' / ' + line));
    if (it.design) L.push(`डिज़ाइन / Design: ${it.design}`);
    for (const [k, v] of Object.entries(it.measurements)) L.push(`• ${fieldLabel(k as FieldKey, 'hi')} (${fieldLabel(k as FieldKey, 'en')}): ${fmtNum(v as number)}"`);
    if (it.referenceDetail) L.push(it.referenceDetail);
    for (const note of it.decisions ?? []) {
      if (note.kind !== 'question') continue;
      L.push(isAgreed(note) ? decisionLine(note, 'en') : 'पूछना बाकी / ' + decisionLine(note, 'en'));
    }
  }
  L.push('');
  if (o.orderedOn) L.push(`ऑर्डर लिया / Booked on: ${fmtDate(o.orderedOn, 'hi')}`);
  if (o.delivery) L.push(`डिलीवरी / Delivery: ${fmtDate(o.delivery, 'hi')}`);
  if (o.materials?.length) {
    L.push('*सामग्री / Materials*');
    for (const line of o.materials) L.push(`${line.name}: ${line.quantity} ${line.unit} × ${money(line.rate)} = ${money(materialAmount(line))}`);
  }
  if (o.price !== undefined) L.push(`${o.studio || o.materials?.length ? 'सिलाई / Stitching' : 'दाम / Price'}: ${money(o.price)}`);
  if (o.shipping !== undefined) L.push(`डिलीवरी शुल्क / Shipping: ${money(o.shipping)}`);
  const { total, balance } = billTotals(o);
  if (total !== undefined) L.push(`कुल / Total: ${money(total)}`);
  if (o.advance !== undefined) L.push(`एडवांस / Advance: ₹${o.advance}`);
  for (const p of o.payments ?? []) {
    const when = p.at ? ' · ' + new Date(p.at).toLocaleDateString('en-IN') : '';
    L.push(p.amount < 0 ? `वापस / Refund: ${money(-p.amount)}${when}` : `जमा / Paid: ${money(p.amount)}${when}`);
  }
  if (balance !== undefined) L.push(`*बाकी / Balance: ${money(balance)}*`);
  if (o.notes) L.push(`नोट: ${o.notes}`);
  L.push('', 'धन्यवाद 🙏');
  return L.join('\n');
}
