import { decisionLine, garmentSummary } from './decisions.ts';
// "Naap से पूछें": rules first. A question is turned into one small intent; the answer is computed from the shop's own
// book on the phone. Anything that would CHANGE the book comes back as a proposal the tailor taps (never applied here).
// An optional cloud model (gpt-oss-20b) only maps a phrase it could not place onto the same intents; it never sees the book.
import { money } from './billing.ts';
import type { Order } from './db.ts';
import type { Lang } from './format.ts';
import { garmentLabel, many } from './format.ts';
import type { PaymentMethod, Status } from './history.ts';
import { foldNumbers } from './numbers.ts';
import { balanceOf, collectedOn, dueText, garmentsLine, hiAgree, isLate, isOpen, lateDays, shopDay, briefText } from './orders.ts';
import { localDay } from './schedule.ts';
import { matchNames, nameKey } from './translit.ts';
import { GARMENTS } from './vocab.ts';
import { nm } from './names.ts';

export type ListWhich = 'due' | 'tomorrow' | 'week' | 'late' | 'ready' | 'collect' | 'open' | 'trial';
export type Intent =
  | { kind: 'list'; which: ListWhich }
  | { kind: 'money'; which: 'today' | 'week' | 'owed' }
  | { kind: 'brief' }
  | { kind: 'balance'; name: string; garment?: string; hint?: string }
  | { kind: 'choices'; name: string; garment?: string; hint?: string }
  | { kind: 'where'; name: string; garment?: string; hint?: string }
  | { kind: 'set'; name: string; status: Status; garment?: string; hint?: string }
  | { kind: 'pay'; name: string; amount: number; method?: PaymentMethod; garment?: string; hint?: string }
  | { kind: 'remind'; name: string; garment?: string; hint?: string }
  | { kind: 'customer'; name: string; hint?: string }
  | { kind: 'unknown' };

export type Proposal =
  | { kind: 'status'; order: Order; to: Status }
  | { kind: 'pay'; order: Order; amount: number; method?: PaymentMethod }
  | { kind: 'remind'; order: Order };

export interface Reply {
  intent: Intent;
  text: string;                 // spoken and shown
  orders?: Order[];             // rows to show under the answer
  proposal?: Proposal;          // a change for the tailor to accept (tap) or ignore
  choose?: Order[];             // more than one order fits: the tailor picks
  customerId?: number;
  filter?: 'due' | 'late' | 'ready' | 'collect' | 'week' | 'open';
  source: 'rules' | 'ai';
}

// ---- words ----
const W = (s: string) => new RegExp(`(?:^|[\\s,.?!।])(?:${s})(?=$|[\\s,.?!।])`, 'i');
const Q_WORDS = W('क्या|kya|kyaa|is|are|has|have|hai\\s*kya|हुआ\\s*क्या|hua\\s*kya|कब|kab|when|कहाँ|कहां|kahan|kaha|where|status|कितना|kitna|kitne|how|which|कौन|kaun|किसकी|किसका|kiski|kiska|kisko|who|whose');
const QMARK = /\?|？/;
const TODAY = W('आज|aaj|aj|today|todays');
const TOMORROW = W('कल|kal|tomorrow');
const WEEK = W('हफ़्ते|हफ्ते|हफ़्ता|हफ्ता|hafte|hafta|week|सप्ताह');
const DELIVERY = W('डिलीवरी|डिलिवरी|delivery|deliveries|due|देना|देनी|देने|dena|deni|dene|लेने\\s*आएगी|लेने\\s*आएगा|pickup|pickups|pick\\s*up');
const LATE = W('लेट|late|देर|der|overdue|पीछे');
const READY = W('तैयार|तयार|taiyar|tayyar|taiyaar|tayar|ready|बन\\s*गया|बन\\s*गई|बन\\s*गयी|ban\\s*gaya|ban\\s*gayi|done|finished');
const TRIAL = W('ट्रायल|trial|फिटिंग\\s*देखने|fitting\\s*dekhne');
const CUTTING = W('कटिंग|cutting|कट\\s*गया|कट\\s*गई|cut|kat\\s*gaya|kat\\s*gayi|kata');
const STITCHING = W('सिलाई\\s*में|सिलाई\\s*चालू|सिल\\s*रहा|सिल\\s*रही|stitching|silai\\s*me|silai\\s*mein|sil\\s*raha|sil\\s*rahi');
const DELIVERED = W('ले\\s*गई|ले\\s*गए|ले\\s*गया|ले\\s*गयी|le\\s*gayi|le\\s*gaye|le\\s*gaya|delivered|दे\\s*दिया|दे\\s*दी|de\\s*diya|de\\s*di|picked\\s*up|collected\\s*it|सौंप\\s*दिया');
const OWED = W('बाकी|बाक़ी|baki|baaki|bakaya|बकाया|उधार|udhaar|udhar|owe|owes|owed|due|pending|लेना|lena|outstanding|unpaid');
const RECEIVED = W('मिले|मिला|mile|mila|आया|आई|aaya|aya|आए|आये|aaye|aye|collected|received|got|get|came\\s*in|came|earned|earn|आमदनी|कमाई|kamai|kamaya');
const PAID = W('दिए|दिये|दिया|diye|diya|de\\s*gayi|de\\s*gaye|दे\\s*गई|दे\\s*गए|दे\\s*गया|paid|pay|gave|जमा|jama|deposit|भेजे|bheje|bheja|मिले|mile|mila|मिला|received|got');
const REFUND = W('वापस|wapas|vapas|refund|lautaye|लौटाए|लौटाये|return');
const UPI = W('upi|यूपीआई|gpay|g\\s*pay|phonepe|phone\\s*pe|paytm|online|ऑनलाइन|qr|scan');
const CASH = W('cash|नकद|नक़द|naqad|nakad|कैश');
const REMIND = W('याद|yaad|remind|reminder|मैसेज|message|msg|whatsapp|व्हाट्सएप|बोल\\s*दो|bata\\s*do|बता\\s*दो');
const BRIEF = W('हाल|haal|summary|brief|सारांश|प्लान|प्लैन|आज\\s*का\\s*काम|aaj\\s*ka\\s*kaam|क्या\\s*करना\\s*है|kya\\s*karna\\s*hai|what\\s*to\\s*do|plan');
const WHERE = W('कहाँ\\s*तक|कहां\\s*तक|kahan\\s*tak|kaha\\s*tak|status|हाल|haal|कब|kab|when|where|order|ऑर्डर|आर्डर');
const MONEY_WORD = W('पैसा|पैसे|paisa|paise|money|rupaye|रुपये|रुपए|हिसाब|hisab|hisaab|payment');
const OPEN_ALL = W('चालू|chalu|open|pending\\s*orders|कितने\\s*ऑर्डर|kitne\\s*order');

const STOP = new Set(['का', 'की', 'के', 'ने', 'को', 'से', 'है', 'हैं', 'था', 'थी', 'ka', 'ki', 'ke', 'ne', 'ko', 'se', 'hai', 'hain', 'tha', 'thi', 'ji', 'जी', 'is', 'the', 'a', 'an', 'of', 'for', 'to', 'mark', 'set', 'did', 'does', 'how', 'much', 'many', 'and', 'aur', 'और', 'ab', 'अब', 'mera', 'मेरा', 'please', 'plz', 'rs', 'rupaye', 'rupees', 'रुपये', 'रुपए', '₹', 'mrs', 'mr', 'didi', 'दीदी', 'bhabhi', 'भाभी', 'bhaiya', 'भैया', 'aunty', 'आंटी', 'wali', 'वाली', 'wala', 'वाला']);

const has = (re: RegExp, s: string) => re.test(' ' + s + ' ');
const tokens = (s: string) => s.toLowerCase().replace(/[₹,.?!।:;"“”'’]/g, ' ').split(/\s+/).filter(Boolean);

/** The garment a phrase mentions (by any of its spoken names), if any. */
export function garmentIn(text: string): string | undefined {
  const t = ' ' + tokens(text).join(' ') + ' ';
  for (const g of GARMENTS) if (g.syn.some((w) => t.includes(' ' + w.toLowerCase() + ' ') || t.includes(' ' + w.toLowerCase() + 's '))) return g.key;
  return undefined;
}

function amountIn(text: string): number | undefined {
  const toks = foldNumbers(tokens(text.replace(/(\d),(\d)/g, '$1$2')));
  const n = toks.find((t) => t.n !== undefined && t.n >= 1 && t.n < 1e7);
  return n?.n;
}

interface Who { name: string; customerId: number; score: number }
/** Finds the customer a phrase talks about, from the names (and home names) in the book. */
export function whoIn(text: string, orders: Order[]): Who | undefined {
  const people = new Map<number, { name: string; customerId: number }[]>();
  for (const o of orders) {
    const l = people.get(o.customerId) ?? [];
    if (!l.some((x) => x.name === o.customerName)) l.push({ name: o.customerName, customerId: o.customerId });
    if (o.homeName && !l.some((x) => x.name === o.homeName)) l.push({ name: o.homeName, customerId: o.customerId });
    people.set(o.customerId, l);
  }
  const list = [...people.values()].flat();
  const garmentWords = new Set(GARMENTS.flatMap((g) => g.syn.map((w) => nameKey(w))));
  const words = tokens(text).filter((w) => !STOP.has(w) && !/^\d/.test(w) && !garmentWords.has(nameKey(w)));
  let best: Who | undefined;
  const tryName = (q: string) => {
    const hits = matchNames(q, list);
    const top = hits[0];
    if (!top) return;
    // Two different people match equally: not sure enough to pick, unless they have the very same name (two Priyas):
    // then the name is certain and answer() asks which one.
    if (hits[1] && hits[1].item.customerId !== top.item.customerId && hits[1].score >= top.score - 0.02 && hits[1].item.name !== top.item.name) return;
    if (top.score >= 0.8 && (!best || top.score > best.score)) best = { name: top.item.name, customerId: top.item.customerId, score: top.score };
  };
  for (let i = 0; i < words.length; i++) {
    if (words[i].length < 3 && !/[ऀ-ॿ]/.test(words[i])) continue;
    tryName(words[i]);
    if (words[i + 1]) tryName(words[i] + ' ' + words[i + 1]);
  }
  return best;
}

/** Rules: phrase → intent. `who` is resolved from the book so a name never has to be spelled exactly. */
export function understand(text: string, orders: Order[]): Intent {
  const s = text.trim().replace(/['’]s(?=\s|$)/g, 's');
  if (!s) return { kind: 'unknown' };
  const who = whoIn(s, orders);
  const question = QMARK.test(s) || has(Q_WORDS, s);
  const garment = garmentIn(s);
  if (who) {
    const name = who.name;
    if (/cho[o]?se|chosen|agreed|finally decide|fitting decisions|final choice|क्या तय|पसंद|kya tay|kya tai|pasand/i.test(s)) return { kind: 'choices', name, garment };
    const amount = amountIn(s);
    if (amount !== undefined && (has(PAID, s) || has(REFUND, s)) && !(question && has(OWED, s))) {
      const method: PaymentMethod | undefined = has(UPI, s) ? 'upi' : has(CASH, s) ? 'cash' : undefined;
      return { kind: 'pay', name, amount: has(REFUND, s) ? -amount : amount, method, garment };
    }
    if (has(REMIND, s)) return { kind: 'remind', name, garment };
    if (has(OWED, s) || /kitna|कितना|how much/i.test(s)) return { kind: 'balance', name, garment };
    const status: Status | undefined = has(DELIVERED, s) ? 'delivered' : has(READY, s) ? 'ready' : has(TRIAL, s) ? 'trial'
      : has(STITCHING, s) ? 'stitching' : has(CUTTING, s) ? 'cutting' : undefined;
    if (status && !question) return { kind: 'set', name, status, garment };
    if (status || has(WHERE, s) || question) return { kind: 'where', name, garment };
    return { kind: 'customer', name };
  }
  if (has(BRIEF, s) && !has(DELIVERY, s)) return { kind: 'brief' };
  if (has(LATE, s)) return { kind: 'list', which: 'late' };
  if (has(RECEIVED, s) && !has(OWED, s)) return { kind: 'money', which: has(WEEK, s) ? 'week' : 'today' };
  if (has(OWED, s) && (!has(DELIVERY, s) || has(MONEY_WORD, s))) return /kitna|कितना|how much|total|कुल|kul/i.test(s) ? { kind: 'money', which: 'owed' } : { kind: 'list', which: 'collect' };
  if (has(TRIAL, s)) return { kind: 'list', which: 'trial' };
  if (has(READY, s)) return { kind: 'list', which: 'ready' };
  if (has(DELIVERY, s) || has(TODAY, s) || has(TOMORROW, s) || has(WEEK, s)) {
    if (has(WEEK, s)) return { kind: 'list', which: 'week' };
    if (has(TOMORROW, s) && !has(TODAY, s)) return { kind: 'list', which: 'tomorrow' };
    if (has(DELIVERY, s) || has(TODAY, s)) return { kind: 'list', which: 'due' };
  }
  if (has(OPEN_ALL, s)) return { kind: 'list', which: 'open' };
  return { kind: 'unknown' };
}

/** Validates an intent that came from the cloud model (untrusted JSON) and re-resolves the name against the book. */
export function intentFromModel(raw: unknown, orders: Order[]): Intent {
  if (!raw || typeof raw !== 'object') return { kind: 'unknown' };
  const r = raw as Record<string, unknown>;
  const str = (v: unknown, max = 60) => (typeof v === 'string' && v.length <= max ? v : undefined);
  const kind = str(r.intent, 20);
  const whichList: ListWhich[] = ['due', 'tomorrow', 'week', 'late', 'ready', 'collect', 'open', 'trial'];
  const statuses: Status[] = ['cutting', 'stitching', 'trial', 'ready', 'delivered'];
  const name = str(r.name);
  const who = name ? whoIn(name, orders) : undefined;
  const garment = str(r.garment) && GARMENTS.some((g) => g.key === r.garment) ? String(r.garment) : undefined;
  switch (kind) {
    case 'list': return whichList.includes(r.which as ListWhich) ? { kind: 'list', which: r.which as ListWhich } : { kind: 'unknown' };
    case 'money': return r.which === 'today' || r.which === 'week' || r.which === 'owed' ? { kind: 'money', which: r.which } : { kind: 'unknown' };
    case 'brief': return { kind: 'brief' };
  }
  if (!who) return { kind: 'unknown' };
  switch (kind) {
    case 'balance': case 'where': case 'remind': return { kind, name: who.name, garment };
    case 'customer': return { kind: 'customer', name: who.name };
    case 'set': return statuses.includes(r.status as Status) ? { kind: 'set', name: who.name, status: r.status as Status, garment } : { kind: 'unknown' };
    case 'pay': {
      const amount = typeof r.amount === 'number' && Number.isFinite(r.amount) && Math.abs(r.amount) >= 1 && Math.abs(r.amount) < 1e7 ? Math.round(r.amount) : undefined;
      const method = r.method === 'upi' || r.method === 'cash' ? r.method : undefined;
      return amount ? { kind: 'pay', name: who.name, amount, method, garment } : { kind: 'unknown' };
    }
  }
  return { kind: 'unknown' };
}

const STATUS_HI: Record<Status, string> = { new: 'नया', cutting: 'कटिंग में', stitching: 'सिलाई में', trial: 'ट्रायल पर', ready: 'तैयार', delivered: 'दे दिया' };
const STATUS_EN: Record<Status, string> = { new: 'new', cutting: 'in cutting', stitching: 'being stitched', trial: 'at trial', ready: 'ready', delivered: 'delivered' };
const st = (s: Status, lang: Lang) => (lang === 'hi' ? STATUS_HI[s] : STATUS_EN[s]);
const names = (l: Order[], lang: Lang, max = 4) => {
  const n = [...new Set(l.map((o) => o.customerName))];
  const shown = n.slice(0, max).join(', ');
  return n.length > max ? shown + (lang === 'hi' ? ` और ${n.length - max} और` : ` and ${n.length - max} more`) : shown;
};

/** Picks the order an intent is about: open ones first, narrowed by garment. */
function pick(orders: Order[], customerId: number, garment?: string) {
  const mine = orders.filter(o => o.customerId === customerId && (!garment || o.items.some(i => i.garment === garment)))
    .sort((a, b) => b.createdAt - a.createdAt);
  const open = mine.filter(isOpen);
  return open.length ? open : mine;
}

/** Computes the answer for an intent from the book. Pure: nothing is written. */
const lastDigits = (phone?: string) => { const d = (phone ?? '').replace(/\D/g, ''); return d.length >= 4 && !/•/.test(phone ?? '') ? d.slice(-4) : ''; };
const orderNoOf = (o: Order) => '#' + (o.id ?? '');
/** One order per distinct customer with this name, narrowed by a hint (last phone digits, area or home name). */
export function sameName(orders: Order[], name: string, hint?: string): Order[] {
  const by = new Map<number, Order>();
  for (const o of [...orders].sort((a, b) => b.createdAt - a.createdAt)) if ((o.customerName === name || o.homeName === name) && !by.has(o.customerId)) by.set(o.customerId, o);
  let list = [...by.values()];
  if (list.length > 1 && hint) {
    const digits = hint.match(/\d{3,}/u)?.[0];
    const words = hint.toLowerCase().split(/[\s,]+/u).filter(w => w.length > 2 && !/^\d+$/u.test(w));
    const hit = list.filter(o => (digits && (o.phone ?? '').replace(/\D/g, '').endsWith(digits))
      || words.some(w => (o.address ?? '').toLowerCase().includes(w) || (o.homeName ?? '').toLowerCase().includes(w)));
    if (hit.length) list = hit;
  }
  return list;
}

export function answer(intent: Intent, orders: Order[], lang: Lang, now = new Date(), source: Reply['source'] = 'rules', orderId?: number): Reply {
  const hi = lang === 'hi';
  const t = (h: string, e: string) => (hi ? h : e);
  const N = (name: string) => nm(name, lang);
  const day = shopDay(orders, now);
  const base = { intent, source } as const;
  const custOf = (name: string) => orders.find((o) => o.customerName === name || o.homeName === name);
  switch (intent.kind) {
    case 'brief': return { ...base, text: briefText(day, lang, now) };
    case 'list': {
      const today = localDay(now), tomorrow = localDay(new Date(now.getTime() + 864e5)), weekEnd = localDay(new Date(now.getTime() + 6 * 864e5));
      const map: Record<ListWhich, [Order[], string, string, Reply['filter']?]> = {
        due: [day.dueToday, 'आज किसी की डिलीवरी नहीं है।', 'Nothing is due today.', 'due'],
        tomorrow: [day.open.filter((o) => o.delivery === tomorrow), 'कल किसी की डिलीवरी नहीं है।', 'Nothing is due tomorrow.'],
        week: [day.open.filter((o) => o.delivery && o.delivery >= today && o.delivery <= weekEnd), 'इस हफ़्ते कोई डिलीवरी नहीं।', 'Nothing is due this week.', 'week'],
        late: [day.late, 'कोई ऑर्डर लेट नहीं है।', 'No order is late.', 'late'],
        ready: [day.ready, 'अभी कोई कपड़ा तैयार रखा नहीं है।', 'Nothing is ready and waiting.', 'ready'],
        trial: [day.open.filter((o) => o.status === 'trial'), 'अभी कोई ट्रायल पर नहीं है।', 'No one is at trial.'],
        collect: [orders.filter((o) => balanceOf(o) > 0).sort((a, b) => balanceOf(b) - balanceOf(a)), 'किसी का पैसा बाकी नहीं।', 'No one owes anything.', 'collect'],
        open: [day.open, 'कोई ऑर्डर चालू नहीं है।', 'No open orders.', 'open'],
      };
      const [list, noneHi, noneEn, filter] = map[intent.which];
      if (!list.length) return { ...base, text: t(noneHi, noneEn), filter };
      const n = list.length;
      const head: Record<ListWhich, [string, string]> = {
        due: [`आज ${n} डिलीवरी: ${names(list, lang)}।`, `${n} due today: ${names(list, lang)}.`],
        tomorrow: [`कल ${n} डिलीवरी: ${names(list, lang)}।`, `${n} due tomorrow: ${names(list, lang)}.`],
        week: [`इस हफ़्ते ${n} डिलीवरी: ${names(list, lang)}।`, `${n} due this week: ${names(list, lang)}.`],
        late: [`${n} ऑर्डर लेट हैं: ${list.slice(0, 4).map((o) => `${N(o.customerName)} (${lateDays(o, now)} दिन)`).join(', ')}।`, `${n} late: ${list.slice(0, 4).map((o) => `${N(o.customerName)} (${lateDays(o, now)} d)`).join(', ')}.`],
        ready: [`${n} कपड़े तैयार रखे हैं: ${names(list, lang)}। इन पर ${money(day.readyBalance)} बाकी।`, `${n} ready and waiting: ${names(list, lang)}. ${money(day.readyBalance)} due on these.`],
        trial: [`${n} ट्रायल पर: ${names(list, lang)}।`, `${n} at trial: ${names(list, lang)}.`],
        collect: [`${n} ऑर्डर पर कुल ${money(day.toCollect)} बाकी है। सबसे ज़्यादा: ${N(list[0].customerName)}, ${money(balanceOf(list[0]))}।`, `${money(day.toCollect)} is due on ${many(n, 'order')}. Most: ${N(list[0].customerName)}, ${money(balanceOf(list[0]))}.`],
        open: [`${n} ऑर्डर चालू हैं, ${day.late.length} लेट।`, `${many(n, 'open order')}, ${day.late.length} late.`],
      };
      return { ...base, text: t(...head[intent.which]), orders: list.slice(0, 12), filter };
    }
    case 'money': {
      if (intent.which === 'owed') return { ...base, text: t(`कुल ${money(day.toCollect)} लेना है, ${orders.filter((o) => balanceOf(o) > 0).length} ऑर्डर पर।`, `${money(day.toCollect)} to collect, on ${many(orders.filter((o) => balanceOf(o) > 0).length, 'order')}.`), filter: 'collect' };
      if (intent.which === 'week') {
        const sum = Array.from({ length: 7 }, (_, i) => collectedOn(orders, localDay(new Date(now.getTime() - i * 864e5)))).reduce((a, b) => a + b, 0);
        return { ...base, text: t(`पिछले 7 दिन में ${money(sum)} मिले।`, `${money(sum)} came in over the last 7 days.`) };
      }
      return { ...base, text: t(`आज ${money(day.collectedToday)} मिले।`, `${money(day.collectedToday)} came in today.`) };
    }
    case 'unknown': return { ...base, text: t('यह समझ नहीं आया। ऐसे पूछें: "आज किसकी डिलीवरी है", "प्रिया का कितना बाकी है", "प्रिया ने 300 दिए"।', 'I did not get that. Try: "Who is due today", "How much does Priya owe", "Priya paid 300".') };
  }
  // Two customers with the same name are never mixed up: a chosen order, the last phone digits or the area said decide;
  // otherwise Naap asks which one, naming each by area and phone ending.
  const same = sameName(orders, intent.name, intent.hint);
  const chosen = orderId !== undefined ? orders.find(o => o.id === orderId) : undefined;
  if (!chosen && same.length > 1) {
    const label = (o: Order) => [o.homeName || o.address?.split(',')[0]?.trim(), lastDigits(o.phone) && t(`फ़ोन ${lastDigits(o.phone)}`, `phone ${lastDigits(o.phone)}`)].filter(Boolean).join(' · ') || orderNoOf(o);
    return { ...base, text: t(`${N(intent.name)} नाम के ${same.length} ग्राहक हैं: ${same.slice(0, 4).map(label).join('; ')}। कौन से? फ़ोन के आखिरी चार अंक या जगह बताइए।`,
      `There are ${same.length} customers named ${N(intent.name)}: ${same.slice(0, 4).map(label).join('; ')}. Which one? Say the last four phone digits or the area.`), choose: same };
  }
  const c = chosen ?? same[0] ?? custOf(intent.name);
  if (!c) return { ...base, intent: { kind: 'unknown' }, text: t('यह ग्राहक बही में नहीं मिला।', 'That customer is not in the book.') };
  const customerId = c.customerId;
  if (intent.kind === 'customer') return { ...base, text: t(`${N(c.customerName)} की बही खोल रहे हैं।`, `Opening ${N(c.customerName)}.`), customerId };
  if (intent.kind === 'balance') {
    const mine = orders.filter((o) => o.customerId === customerId && balanceOf(o) > 0 && (!intent.garment || o.items.some((i) => i.garment === intent.garment)));
    const sum = mine.reduce((s, o) => s + balanceOf(o), 0);
    if (!sum) return { ...base, text: t(`${N(c.customerName)} का कुछ बाकी नहीं।`, `${N(c.customerName)} owes nothing.`), customerId };
    return { ...base, text: t(`${N(c.customerName)} का ${money(sum)} बाकी है${mine.length > 1 ? `, ${mine.length} ऑर्डर पर` : ` (${garmentsLine(mine[0], 'hi')})`}।`, `${N(c.customerName)} owes ${money(sum)}${mine.length > 1 ? ` on ${mine.length} orders` : ` (${garmentsLine(mine[0], 'en').toLowerCase()})`}.`), orders: mine, customerId };
  }
  let pool = pick(orders, customerId, intent.garment);
  if (intent.kind === 'choices') pool = orders.filter(o => o.customerId === customerId && (!intent.garment || o.items.some(i => i.garment === intent.garment)));
  if (orderId !== undefined) pool = pool.filter(o => o.id === orderId);
  if (!pool.length) return { ...base, text: t('इस कपड़े का ऑर्डर नहीं मिला।','No matching garment order was found.') };
  // Narrow by what the action implies: money goes to an order that owes; "she took it" is the ready one.
  const narrow = (f: (o: Order) => boolean) => { const n = pool.filter(f); if (n.length) pool = n; };
  if (intent.kind === 'pay' && intent.amount > 0) narrow((o) => balanceOf(o) > 0);
  if (intent.kind === 'set' && intent.status === 'delivered') narrow((o) => o.status === 'ready');
  if (intent.kind === 'set' && intent.status !== 'delivered') narrow((o) => o.status !== intent.status);
  if (intent.kind === 'remind') { narrow((o) => o.status === 'ready' || balanceOf(o) > 0); narrow((o) => o.status === 'ready'); }
  if (pool.length > 1 && intent.kind !== 'where') {
    return { ...base, text: t(`${N(c.customerName)} के ${pool.length} ऑर्डर हैं। कौन सा?`, `${N(c.customerName)} has ${pool.length} orders. Which one?`), choose: pool, customerId };
  }
  if (intent.kind === 'choices') {
    const chosen = pool[0];
    const lines = chosen.items.filter(i => !intent.garment || i.garment === intent.garment).map(i => garmentSummary(i,lang));
    for (const q of chosen.questions ?? []) lines.push(t('पूरा ऑर्डर · ','Whole order · ') + decisionLine(q,lang));
    return { ...base, text: lines.join(' / '), orders: [chosen], customerId };
  }
  if (intent.kind === 'where') {
    const lines = pool.slice(0, 3).map((o) => hi
      ? `${garmentsLine(o, 'hi')}: ${st(o.status, 'hi')}${o.status !== 'delivered' && o.delivery ? `, ${isLate(o, now) ? `${lateDays(o, now)} दिन लेट` : dueText(o, 'hi', now)}` : ''}`
      : `${garmentsLine(o, 'en')}: ${st(o.status, 'en')}${o.status !== 'delivered' && o.delivery ? `, ${isLate(o, now) ? `${lateDays(o, now)} d late` : dueText(o, 'en', now).toLowerCase()}` : ''}`);
    return { ...base, text: `${N(c.customerName)}: ${lines.join(hi ? '। ' : '. ')}${hi ? '।' : '.'}`, orders: pool.slice(0, 3), customerId };
  }
  const o = pool[0];
  const g = o.items.map((i) => garmentLabel(i.garment, lang)).join(' + ');
  if (intent.kind === 'set') {
    if (o.status === intent.status) return { ...base, text: t(`${N(c.customerName)} ${hiAgree(o).ka} ${g} पहले से ${st(o.status, 'hi')} ${hiAgree(o).hai}।`, `${N(c.customerName)}'s ${g.toLowerCase()} is already ${st(o.status, 'en')}.`), orders: [o], customerId };
    const warn = intent.status === 'delivered' && balanceOf(o) > 0 ? t(` ध्यान दें: ${money(balanceOf(o))} अभी बाकी है।`, ` Note: ${money(balanceOf(o))} is still due.`) : '';
    return { ...base, text: t(`${N(c.customerName)} ${hiAgree(o).ka} ${g}: ${st(o.status, 'hi')} → ${st(intent.status, 'hi')}?${warn}`, `${N(c.customerName)}'s ${g.toLowerCase()}: ${st(o.status, 'en')} → ${st(intent.status, 'en')}?${warn}`), proposal: { kind: 'status', order: o, to: intent.status }, customerId };
  }
  if (intent.kind === 'pay') {
    const bal = balanceOf(o);
    const over = intent.amount > 0 && intent.amount > bal ? t(` यह बाकी (${money(bal)}) से ज़्यादा है।`, ` That is more than the ${money(bal)} due.`) : '';
    return { ...base, text: intent.amount > 0
      ? t(`${N(c.customerName)} से ${money(intent.amount)} मिले, ${g} पर? बाद में ${money(Math.max(0, bal - intent.amount))} बाकी रहेगा।${over}`, `Got ${money(intent.amount)} from ${N(c.customerName)} for the ${g.toLowerCase()}? ${money(Math.max(0, bal - intent.amount))} will be left.${over}`)
      : t(`${N(c.customerName)} को ${money(-intent.amount)} वापस किए?`, `Refunded ${money(-intent.amount)} to ${N(c.customerName)}?`), proposal: { kind: 'pay', order: o, amount: intent.amount, method: intent.method }, customerId };
  }
  // remind
  const bal = balanceOf(o);
  return { ...base, text: o.status === 'ready'
    ? t(`${N(c.customerName)} को बताएँ कि ${g} तैयार है${bal > 0 ? `, ${money(bal)} बाकी` : ''}?`, `Tell ${N(c.customerName)} the ${g.toLowerCase()} is ready${bal > 0 ? `, ${money(bal)} due` : ''}?`)
    : t(`${N(c.customerName)} को ${bal > 0 ? `${money(bal)} बाकी की` : 'ऑर्डर की'} याद दिलाएँ?`, `Remind ${N(c.customerName)}${bal > 0 ? ` about ${money(bal)} due` : ' about the order'}?`), proposal: { kind: 'remind', order: o }, customerId };
}
