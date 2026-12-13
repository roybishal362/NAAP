// "आज का काम": the day's to-do, worked out from the order book (nothing to type). Most urgent first:
// late work, today's deliveries, today's trials, ready-but-not-told, money to collect, tomorrow's cutting.
import type { Order } from './db.ts';
import { balanceOf, isLate, lateDays } from './orders.ts';
import { localDay } from './schedule.ts';
import { garmentLabel, type Lang } from './format.ts';

export interface Task { id: string; order: Order; text: string; kind: 'late' | 'due' | 'trial' | 'tell' | 'collect' | 'cut' }

const DAY = 86400000;
const garments = (o: Order, lang: Lang) => [...new Set(o.items.map(x => garmentLabel(x.garment, lang)).filter(Boolean))].join(lang === 'hi' ? ' और ' : ' and ') || (lang === 'hi' ? 'कपड़ा' : 'garment');

export function todayTasks(orders: Order[], lang: Lang, now = new Date()): Task[] {
  const hi = lang === 'hi';
  const today = localDay(now), tomorrow = localDay(new Date(now.getTime() + DAY));
  const open = orders.filter(o => o.status !== 'delivered');
  const out: Task[] = [];
  const add = (o: Order, kind: Task['kind'], h: string, e: string) => { if (!out.some(x => x.order.id === o.id && x.kind === kind)) out.push({ id: `${kind}:${o.id}:${today}`, order: o, kind, text: hi ? h : e }); };
  for (const o of open.filter(o => isLate(o, now) && o.status !== 'ready')) add(o, 'late', `${o.customerName} का ${garments(o, lang)} ${lateDays(o, now)} दिन लेट है, आज पूरा करें`, `${o.customerName}'s ${garments(o, lang)} is ${lateDays(o, now)} days late: finish today`);
  for (const o of open.filter(o => o.delivery === today && o.status !== 'ready')) add(o, 'due', `${o.customerName} का ${garments(o, lang)} आज देना है`, `${o.customerName}'s ${garments(o, lang)} is due today`);
  for (const o of open.filter(o => o.trial === today)) add(o, 'trial', `${o.customerName} का ट्रायल आज है`, `${o.customerName}'s trial is today`);
  for (const o of open.filter(o => o.status === 'ready' && !o.sharedAt)) add(o, 'tell', `${o.customerName} को WhatsApp पर बताएँ कि ${garments(o, lang)} तैयार है`, `Tell ${o.customerName} on WhatsApp that the ${garments(o, lang)} is ready`);
  for (const o of open.filter(o => o.status === 'ready' && balanceOf(o) > 0)) add(o, 'collect', `${o.customerName} से ₹${balanceOf(o)} लेने हैं`, `Collect ₹${balanceOf(o)} from ${o.customerName}`);
  for (const o of open.filter(o => o.delivery && o.delivery <= localDay(new Date(now.getTime() + 2 * DAY)) && o.delivery >= tomorrow && o.status === 'new')) add(o, 'cut', `${o.customerName} का ${garments(o, lang)} ${o.delivery === tomorrow ? 'कल' : 'परसों'} देना है, आज कटिंग शुरू करें`, `${o.customerName}'s ${garments(o, lang)} is due ${o.delivery === tomorrow ? 'tomorrow' : 'in 2 days'}: start cutting today`);
  return out.slice(0, 10);
}
