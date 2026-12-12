// What every screen derives from an order: number, balance, late, days waiting, next step, the shop's day.
// Pure functions (no database, no React) so the rules are unit-tested once and every screen agrees.
import { billTotals, dialNumber, money } from './billing.ts';
import { daysFromToday, fmtDate, FEMININE_GARMENTS, garmentLabel, many, type Lang } from './format.ts';
import { STAGES, type Payment, type Status } from './history.ts';
import { localDay } from './schedule.ts';
import type { Order } from './db.ts';
import { nm } from './names.ts';

export const orderNo = (o: Pick<Order, 'id'>) => 'NP-' + String(o.id ?? 0).padStart(4, '0');

export const totals = (o: Order) => billTotals(o);
export const balanceOf = (o: Order) => billTotals(o).balance ?? 0;
export const isOpen = (o: Order) => o.status !== 'delivered';

/** Late = the delivery day has passed and the garment is not ready yet. Ready-but-not-collected is not late. */
export function isLate(o: Order, today = new Date()) {
  const d = daysFromToday(o.delivery, today);
  return d !== undefined && d < 0 && (STAGES.indexOf(o.status) < STAGES.indexOf('ready'));
}
export const lateDays = (o: Order, today = new Date()) => Math.max(0, -(daysFromToday(o.delivery, today) ?? 0));

/** Days a ready garment has been waiting for pickup (from the status timeline). */
export function waitingDays(o: Order, now = Date.now()) {
  if (o.status !== 'ready') return 0;
  const at = [...(o.statusHistory ?? [])].reverse().find((h) => h.status === 'ready')?.at ?? o.updatedAt;
  return Math.max(0, Math.floor((now - at) / 864e5));
}

/** The next step a tailor taps, never more than one. */
export function nextStatus(s: Status): Status | undefined {
  const i = STAGES.indexOf(s);
  if (s === 'stitching') return 'ready';   // trial is optional: offered as a second choice on the order page
  return i >= 0 && i < STAGES.length - 1 ? STAGES[i + 1] : undefined;
}

/** Track segments for the 6-step tape: done, current or future. */
export function track(o: Order, today = new Date()) {
  const cur = STAGES.indexOf(o.status);
  const seg = STAGES.map((_, i) => (i < cur ? 'd' : i === cur ? 'c' : ''));
  const tone = o.status === 'delivered' ? 'done' : o.status === 'ready' ? 'ok' : isLate(o, today) ? 'late' : '';
  return { seg, tone };
}

export const pieceCount = (o: Pick<Order, 'items'>) => o.items.reduce((sum, item) => sum + (item.quantity ?? 1), 0);

/** "2 ब्लाउज़", "लहंगा + ब्लाउज़", "3 कुर्ती". */
export function garmentsLine(o: Pick<Order, 'items'>, lang: Lang) {
  const counts = new Map<string, number>();
  for (const it of o.items) counts.set(it.garment ?? '', (counts.get(it.garment ?? '') ?? 0) + (it.quantity ?? 1));
  return [...counts].map(([g, n]) => (n > 1 ? n + ' ' : '') + garmentLabel(g || undefined, lang) + (n > 1 && lang === 'en' ? 's' : '')).join(' + ');
}

/** English verb for the order's garments: "your blouse is", "your 2 blouses are". */
export const enIs = (o: Pick<Order, 'items'>) => (pieceCount(o) > 1 ? 'are' : 'is');

/**
 * Hindi agreement with the order's garments. Several garments are plural ("आपके 2 ब्लाउज़ तैयार हैं"); one feminine
 * garment takes की ("आपकी कुर्ती तैयार है"). Customers read these words, so they must be right.
 */
export function hiAgree(o: Pick<Order, 'items'>) {
  const plural = pieceCount(o) > 1, fem = !plural && FEMININE_GARMENTS.has(o.items[0]?.garment ?? '');
  const ka = plural ? 'के' : fem ? 'की' : 'का';
  return { ka, aap: 'आप' + ka,hai: plural ? 'हैं' : 'है', raha: plural ? 'रहे' : fem ? 'रही' : 'रहा' };
}

const DAY = 864e5;
const sameDay = (at: number, day: string) => localDay(new Date(at)) === day;

/** Money received on a day: advances of orders booked that day plus payments made that day (refunds subtract). */
export function collectedOn(orders: Order[], day: string) {
  let sum = 0;
  for (const o of orders) {
    if (o.advance && sameDay(o.createdAt, day)) sum += o.advance;
    for (const p of o.payments ?? []) if (sameDay(p.at, day)) sum += p.amount;
  }
  return Math.round(sum * 100) / 100;
}

export interface ShopDay {
  toCollect: number; toCollectOrders: number; collectedToday: number;
  dueToday: Order[]; ready: Order[]; readyBalance: number; late: Order[]; open: Order[];
  week: { day: string; count: number }[];
}

/** The figures Today leads with. */
export function shopDay(orders: Order[], now = new Date()): ShopDay {
  const today = localDay(now);
  const open = orders.filter(isOpen);
  const owing = orders.filter((o) => balanceOf(o) > 0);
  const byDue = (a: Order, b: Order) => (a.delivery ?? '9999').localeCompare(b.delivery ?? '9999') || a.createdAt - b.createdAt;
  const late = open.filter((o) => isLate(o, now)).sort(byDue);
  const dueToday = open.filter((o) => o.delivery === today && !isLate(o, now)).sort(byDue);
  const ready = open.filter((o) => o.status === 'ready').sort((a, b) => waitingDays(b, now.getTime()) - waitingDays(a, now.getTime()));
  const week = Array.from({ length: 7 }, (_, i) => { const day = localDay(new Date(now.getTime() + i * DAY)); return { day, count: open.filter((o) => o.delivery === day).length }; });
  return { toCollect: owing.reduce((s, o) => s + balanceOf(o), 0), toCollectOrders: owing.length, collectedToday: collectedOn(orders, today),
    dueToday, ready, readyBalance: ready.reduce((s, o) => s + balanceOf(o), 0), late, open, week };
}

/** Dues grouped by how long the money has been waiting (from the delivery day, or booking if no date). */
export function duesByAge(orders: Order[], now = new Date()) {
  const groups = { notDue: [] as Order[], week: [] as Order[], month: [] as Order[], older: [] as Order[] };
  for (const o of orders) {
    if (balanceOf(o) <= 0) continue;
    const d = daysFromToday(o.delivery, now);
    const age = d === undefined ? Math.floor((now.getTime() - o.createdAt) / DAY) : -d;
    if (o.status !== 'ready' && o.status !== 'delivered' && age <= 0) groups.notDue.push(o);
    else if (age <= 7) groups.week.push(o);
    else if (age <= 30) groups.month.push(o);
    else groups.older.push(o);
  }
  return groups;
}

/** A plain UPI payment link (opens the customer's UPI app). Only built when the shop has a UPI ID. */
export function upiLink(upiId: string | undefined, shopName: string, amount: number, note: string) {
  const id = upiId?.trim();
  if (!id || !/^[\w.-]{2,256}@[a-zA-Z][\w.-]{1,64}$/.test(id) || !(amount > 0)) return undefined;
  const p = new URLSearchParams({ pa: id, pn: shopName.slice(0, 40), am: amount.toFixed(2), cu: 'INR', tn: note.slice(0, 40) });
  return 'upi://pay?' + p.toString();
}

/** The "it's ready" message the tailor sends from her own WhatsApp. No measurements, no tracking link. */
export function readyMessage(o: Order, shop: { shopName: string; shopAddress?: string; upiId?: string }, lang: Lang) {
  const bal = balanceOf(o);
  const what = garmentsLine(o, lang);
  const upi = upiLink(shop.upiId, shop.shopName, bal, orderNo(o));
  const L = lang === 'hi'
    ? [`*${shop.shopName}*`, `${nm(o.customerName, lang)} जी, ${hiAgree(o).aap} ${what} तैयार ${hiAgree(o).hai}।`, bal > 0 ? `बाकी: ${money(bal)}` : 'पूरा पैसा मिल गया है, धन्यवाद।',
      ...(upi ? [`UPI से दें: ${shop.upiId}`] : []), ...(shop.shopAddress ? [`दुकान: ${shop.shopAddress}`] : []), `ऑर्डर ${orderNo(o)}`]
    : [`*${shop.shopName}*`, `${nm(o.customerName, lang)}, your ${what.toLowerCase()} ${enIs(o)} ready.`, bal > 0 ? `Balance: ${money(bal)}` : 'Fully paid, thank you.',
      ...(upi ? [`Pay by UPI: ${shop.upiId}`] : []), ...(shop.shopAddress ? [`Shop: ${shop.shopAddress}`] : []), `Order ${orderNo(o)}`];
  return L.join('\n');
}

/** A polite balance reminder (not ready yet, or ready and unpaid is covered by readyMessage). */
export function dueReminder(o: Order, shop: { shopName: string; upiId?: string }, lang: Lang) {
  const bal = balanceOf(o);
  const upi = upiLink(shop.upiId, shop.shopName, bal, orderNo(o)) ? shop.upiId : undefined;
  return lang === 'hi'
    ? [`*${shop.shopName}*`, `नमस्ते ${nm(o.customerName, lang)} जी।`, bal > 0 ? `${hiAgree(o).ka === 'की' ? 'आपकी' : 'आपके'} ${garmentsLine(o, 'hi')} का ${money(bal)} बाकी है।` : `${hiAgree(o).aap} ${garmentsLine(o, 'hi')} ${o.delivery ? dueText(o, 'hi').toLowerCase() : `बन ${hiAgree(o).raha} ${hiAgree(o).hai}`}।`, ...(upi ? [`UPI: ${upi}`] : []), `ऑर्डर ${orderNo(o)}`].join('\n')
    : [`*${shop.shopName}*`, `Hello ${nm(o.customerName, lang)}.`, bal > 0 ? `${money(bal)} is due for your ${garmentsLine(o, 'en').toLowerCase()}.` : `Your ${garmentsLine(o, 'en').toLowerCase()} ${enIs(o)} in work.`, ...(upi ? [`UPI: ${upi}`] : []), `Order ${orderNo(o)}`].join('\n');
}

export const waLink = (phone: string | undefined, text: string) => {
  const n = dialNumber(phone);
  return 'https://wa.me/' + (n.length >= 10 && !/•/.test(phone ?? '') ? n : '') + '?text=' + encodeURIComponent(text);
};

export const payMethodLabel = (m: Payment['method'], lang: Lang) =>
  m === 'upi' ? 'UPI' : m === 'cash' ? (lang === 'hi' ? 'नकद' : 'Cash') : (lang === 'hi' ? 'दूसरा' : 'Other');

export const dueText = (o: Order, lang: Lang, today = new Date()) => {
  const d = daysFromToday(o.delivery, today);
  if (d === undefined) return lang === 'hi' ? 'तारीख नहीं' : 'No date';
  if (d === 0) return lang === 'hi' ? 'आज' : 'Today';
  if (d === 1) return lang === 'hi' ? 'कल' : 'Tomorrow';
  return fmtDate(o.delivery, lang);
};

/** Money that can walk in today: balances on garments that are ready or due today. */
export const collectableToday = (d: ShopDay) => {
  const seen = new Set<Order>([...d.ready, ...d.dueToday]);
  return [...seen].reduce((s, o) => s + Math.max(0, balanceOf(o)), 0);
};

/** The morning brief: a fixed template filled from the shop's own records (labelled "auto summary", not AI). */
export function briefText(d: ShopDay, lang: Lang, now = new Date()) {
  const hi = lang === 'hi';
  const due = d.dueToday.length, readyDue = d.dueToday.filter((o) => o.status === 'ready').length;
  const parts: string[] = [];
  if (due) parts.push(hi ? `आज ${due} डिलीवरी ${due > 1 ? 'हैं' : 'है'}: ${readyDue} तैयार, ${due - readyDue} अभी बन ${due - readyDue === 1 ? 'रहा है' : 'रहे हैं'}।` : `${many(due, 'delivery', 'deliveries')} today: ${readyDue} ready, ${due - readyDue} still in work.`);
  else parts.push(hi ? 'आज कोई डिलीवरी नहीं है।' : 'No deliveries today.');
  for (const o of d.late.slice(0, 2)) parts.push(hi ? `${nm(o.customerName, lang)} ${hiAgree(o).ka} ${garmentsLine(o, 'hi')} ${lateDays(o, now)} दिन लेट ${hiAgree(o).hai}।` : `${nm(o.customerName, lang)}'s ${garmentsLine(o, 'en').toLowerCase()} ${enIs(o)} ${many(lateDays(o, now), 'day')} late.`);
  if (d.late.length > 2) parts.push(hi ? `और ${d.late.length - 2} ऑर्डर लेट हैं।` : `${many(d.late.length - 2, 'more order')} ${d.late.length === 3 ? 'is' : 'are'} late.`);
  const waiting = d.ready.filter((o) => waitingDays(o, now.getTime()) >= 3);
  if (waiting.length) parts.push(hi ? `${waiting.length} कपड़े 3 दिन से ज़्यादा से तैयार रखे हैं।` : `${many(waiting.length, 'finished order')} ${waiting.length === 1 ? 'has' : 'have'} waited over 3 days.`);
  const cash = collectableToday(d);
  if (cash > 0) parts.push(hi ? `आज ${money(cash)} तक मिल सकते हैं।` : `Up to ${money(cash)} can come in today.`);
  return parts.join(' ');
}
