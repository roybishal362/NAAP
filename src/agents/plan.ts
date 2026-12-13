// The call plan (level 4): what Naap asks next. It follows the order a tailor serves a customer (who → phone → garment
// → cloth → measurements → design → price → advance → date → closing summary → "anything else?"), but it only ever
// asks for what is still MISSING on the slip, so when the tailor leads (says design first, gives five values at once)
// Naap simply writes it and asks the next missing thing. Each question has a limit: Naap never nags.
import type { Draft } from '../lib/draft.ts';
import type { ParseResult } from '../lib/parse.ts';
import type { FieldKey } from '../lib/vocab.ts';
import type { Feature } from '../lib/requirements.ts';
import { choices } from '../lib/requirements.ts';
import { fieldLabel, spokenGarment, type Lang } from '../lib/format.ts';
import { billTotals, money } from '../lib/billing.ts';
import { askDesignFor, requiredFor } from './spec.js';
import { quote, type Extras, type RateCard } from './rateCard.ts';

/** A question waiting for yes / no (or a new value). */
export interface Pending {
  kind: 'price' | 'date' | 'value' | 'more' | 'fit' | 'customer';
  /** What a "yes" writes. */
  result?: ParseResult;
  iso?: string;
  ask: string;
}
export interface CallState {
  asked: Record<string, number>;
  steered: boolean;
  pending?: Pending;
  lastAsk?: string;
  extras: Extras;
  /** The slip before each agent write, for "undo" ("galat", "hatao"). */
  history: Draft[];
  /** "Anything else?" was answered yes: the next "no / bas" (before a new garment) ends the call. */
  adding?: boolean;
  /** The day she was told is full; naming it again after the warning books it anyway (her call). */
  fullWarned?: string;
  /** Naap's spoken lines and the shop's sentences, for the order's conversation record. */
  transcript: { t: string; who: 'naap' | 'shop'; text: string }[];
}
export const newCall = (): CallState => ({ asked: {}, steered: false, extras: {}, history: [], transcript: [] });

const limit = (key: string) => key.startsWith('m:') || key === 'who' || key === 'garment' || key === 'date' ? 2 : 1;
const H = (lang: Lang, hi: string, en: string) => lang === 'hi' ? hi : en;

const DESIGN_Q: Partial<Record<Feature, [string, string]>> = {
  bodiceCut: ['प्रिंसेस कट चाहिए या सादा?', 'Princess cut or plain?'],
  neckShape: ['आगे का गला कैसा? गोल, पान या चौकोर?', 'Front neck shape? Round, paan or square?'],
  backStyle: ['पीछे का डिज़ाइन कैसा? डोरी, यू या बंद?', 'Back design? Dori, U or closed?'],
  sleeve: ['बाजू कितनी? छोटी, कोहनी तक या पूरी?', 'Sleeves? Short, elbow or full?'],
  cups: ['कप लगाने हैं?', 'Cups inside?'],
  breasted: ['सिंगल ब्रेस्ट या डबल ब्रेस्ट?', 'Single or double breasted?'],
  buttons: ['कितने बटन? एक, दो या तीन?', 'How many buttons? One, two or three?'],
  collarStyle: ['लैपल कैसा? नॉच, पीक या शॉल?', 'Lapel? Notch, peak or shawl?'],
  vents: ['पीछे वेंट? बीच में, साइड में या नहीं?', 'Vents? Centre, side or none?'],
  pockets: ['जेब कैसी? फ्लैप या जेटेड?', 'Pockets? Flap or jetted?'],
  lining: ['अस्तर लगाना है?', 'With lining?'],
  fit: ['फिटिंग कैसी? स्लिम, रेगुलर या ढीली?', 'Fit? Slim, regular or loose?'],
  pleats: ['प्लीट चाहिए? बिना प्लीट, एक या दो?', 'Pleats? Flat front, single or double?'],
  turnUp: ['मोहरी मोड़नी है?', 'Turn-up at the hem?'],
  waistband: ['कमर में नाड़ा या इलास्टिक?', 'Drawstring or elastic waist?'],
};
const SHIRT_COLLAR: [string, string] = ['कॉलर कैसा? बैंड या नुकीला?', 'Collar? Band or point?'];

export function dateLabel(iso: string, lang: Lang) {
  return new Intl.DateTimeFormat(lang === 'hi' ? 'hi-IN' : 'en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(iso + 'T12:00:00Z'));
}
/** "{name}" → "मीरा जी" / "Meera". */
export function fillName(text: string, name: string | undefined, lang: Lang) {
  if (!text.includes('{name}')) return text;
  const n = name?.trim();
  const who = !n ? H(lang, 'ग्राहक', 'the customer') : lang === 'hi' && !/(?:\sji|\sजी|जी)$/iu.test(n) ? n + ' जी' : n;
  return text.replaceAll('{name}', who).replace(/(जी)(?:\s+जी)+/gu, '$1').replace(/\b(ji)(?:\s+ji)+\b/giu, '$1');
}

// Cloth is asked once per order: "kapda dukan se, navy wool" said for a blazer covers its trousers too.
const clothKnown = (d: Draft) => Boolean(d.materials?.length
  || d.items.some(it => it.requirements?.fabric || /कपड़ा|cloth/iu.test(it.requirements?.instructions ?? '')));

/** A short spoken summary of the whole slip (the closing read-back). The name stays a {name} placeholder. */
export function summaryLine(d: Draft, lang: Lang) {
  const items = d.items.filter(i => i.garment || Object.keys(i.measurements).length);
  const parts = items.map(i => {
    const n = Object.keys(i.measurements).length;
    const design = Object.entries(i.requirements ?? {}).filter(([k]) => k !== 'instructions')
      .map(([k, v]) => (choices as Record<string, Record<string, readonly [string, string]>>)[k]?.[v as string]?.[lang === 'hi' ? 1 : 0]).filter(Boolean).slice(0, 3);
    const missing = requiredFor(i.garment).filter(f => i.measurements[f] === undefined).slice(0, 3).map(f => fieldLabel(f, lang));
    const qty = (i.quantity ?? 1) > 1 ? ` × ${i.quantity}` : '';
    return [spokenGarment(i.garment, lang) + qty, n ? H(lang, `${n} नाप`, `${n} measurements`) : '', ...design,
      missing.length ? H(lang, `${missing.join(', ')} बाकी`, `${missing.join(', ')} still missing`) : ''].filter(Boolean).join(', ');
  });
  const money_: string[] = [];
  if (d.price !== undefined) money_.push(H(lang, `सिलाई ${money(d.price)}`, `stitching ${money(d.price)}`));
  if (d.advance !== undefined) money_.push(H(lang, `एडवांस ${money(d.advance)}`, `advance ${money(d.advance)}`));
  const balance = billTotals(d).balance;
  if (d.price !== undefined && d.advance !== undefined && balance !== undefined) money_.push(balance >= 0 ? H(lang, `बाकी ${money(balance)}`, `balance ${money(balance)}`)
    : H(lang, `${money(-balance)} ज़्यादा मिले हैं`, `${money(-balance)} paid over the price`));
  // A missing date is said out loud in the read-back, so the tailor notices before the order is saved.
  const when = d.delivery ? H(lang, `डिलीवरी ${dateLabel(d.delivery, lang)}`, `delivery ${dateLabel(d.delivery, lang)}`)
    : d.items.some(i => i.garment) ? H(lang, 'डिलीवरी की तारीख अभी नहीं लिखी', 'no delivery date yet') : '';
  const head = d.customerName ? H(lang, '{name} का ऑर्डर: ', "{name}'s order: ") : '';
  return [head + parts.join('; '), money_.join(', '), when].filter(Boolean).join(H(lang, '। ', '. ')) + H(lang, '।', '.');
}

export interface Ask {
  key: string; text: string; pending?: Pending;
  /** The slip item this question is about; the screen switches to it so a bare answer ("34") lands there. */
  item?: number;
}

/**
 * The next question for the tailor, or undefined when nothing is missing and the summary was given.
 * `linked`: the customer is a known record (no phone question). `due(day)`: orders already due that day.
 */
/** Naap's fixed questions: their voice is fetched when the fitting opens, so asking them costs no wait. */
export const COMMON_ASKS = (lang: Lang) => lang === 'hi'
  ? ['किसका ऑर्डर है?', 'क्या बनवाना है?', 'कपड़ा ग्राहक का है या दुकान से?', 'सिलाई कितनी लेंगी?', 'एडवांस कितना मिला?', 'कब तक चाहिए?', 'और कुछ बनवाना है?', 'तो क्या बनाना है?', 'छाती कितनी?', 'कमर कितनी?', 'लंबाई कितनी?', 'कंधा कितना?']
  : ['Whose order is this?', 'What are we making?', 'Is the cloth hers, or from the shop?', 'What is the stitching price?', 'How much advance was paid?', 'When is it needed?', 'Anything else to make?'];

export function nextAsk(d: Draft, s: CallState, lang: Lang, o: { linked: boolean; card: RateCard }): Ask | undefined {
  const can = (key: string) => (s.asked[key] ?? 0) < limit(key);
  const it = d.items[d.active];
  const g = it?.garment;
  if (!d.customerName && can('who')) return { key: 'who', text: H(lang, 'किसका ऑर्डर है?', 'Whose order is this?') };
  if (!d.phone && !o.linked && d.customerName && can('phone')) return { key: 'phone', text: H(lang, '{name} का फ़ोन नंबर बता दीजिए?', "{name}'s phone number?") };
  if (!g && can('garment')) return { key: 'garment', text: H(lang, 'क्या बनवाना है?', 'What are we making?') };
  if (g && !clothKnown(d) && can('cloth')) return { key: 'cloth', text: H(lang, 'कपड़ा ग्राहक का है या दुकान से?', 'Is the cloth hers, or from the shop?') };
  // Each garment in turn (the one being worked on first): its missing measurements, then its design. With two
  // garments on the slip the question names the garment ("पैंट: कमर कितना?"), and the keys are per item, so the
  // trousers' waist is asked even after the blazer's waist was.
  const many = d.items.filter(i => i.garment).length > 1;
  for (const i of [d.active, ...d.items.map((_, k) => k).filter(k => k !== d.active)]) {
    const item = d.items[i], ig = item?.garment;
    if (!item || (!ig && i !== d.active)) continue;
    const tag = i === 0 ? '' : '@' + i;
    const head = many && ig ? spokenGarment(ig, lang) + ': ' : '';
    for (const f of requiredFor(ig) as FieldKey[]) if (item.measurements[f] === undefined && can('m:' + f + tag)) return { key: 'm:' + f + tag, text: head + H(lang, `${fieldLabel(f, 'hi')} ${howMuch(fieldLabel(f, 'hi'))}?`, `${fieldLabel(f, 'en')}?`), item: i };
    for (const k of askDesignFor(ig) as Feature[]) if (item.requirements?.[k] === undefined && can('d:' + k + tag)) {
      const q = k === 'collarStyle' && ig !== 'coat' ? SHIRT_COLLAR : DESIGN_Q[k];
      if (q) return { key: 'd:' + k + tag, text: head + q[lang === 'hi' ? 0 : 1], item: i };
    }
  }
  if (d.price === undefined && can('price')) {
    // The rate card needs these before a blouse can be priced: who gives the cups (₹80 from the shop, free if hers),
    // how many latkans (₹15 each), and the lace amount (said each time).
    for (const i of d.items) if (i.garment === 'blouse') {
      const r = i.requirements ?? {};
      if (r.cups === 'yes' && !s.extras.cupsFrom && can('cupsFrom')) return { key: 'cupsFrom', text: H(lang, 'कप दुकान से लगेंगे या ग्राहक के अपने हैं?', 'Cups from the shop, or her own?') };
      if (r.latkan === 'yes' && !s.extras.latkanCount && can('latkanCount')) return { key: 'latkanCount', text: H(lang, 'कितने लटकन लगेंगे?', 'How many latkans?') };
      if (r.lace === 'yes' && s.extras.laceAmount === undefined && can('laceAmount')) return { key: 'laceAmount', text: H(lang, 'लेस के कितने रुपये लगेंगे?', 'How much for the lace?') };
    }
    // Every garment on the slip is priced (a blazer AND its trousers), each from the card; unknown garments → ask.
    const garments = d.items.filter(i => i.garment);
    const quotes = garments.map(i => ({ g: i.garment!, q: quote(i, s.extras, lang, o.card) }));
    const q = quotes.length && quotes.every(x => x.q) ? {
      total: quotes.reduce((sum, x) => sum + x.q!.total, 0),
      lines: quotes.length === 1 ? quotes[0].q!.lines : quotes.map(x => ({ label: spokenGarment(x.g, lang), amount: x.q!.total })),
    } : undefined;
    if (q) {
      const breakdown = q.lines.length > 1 ? ` (${q.lines.map(l => `${l.label} ${money(l.amount)}`).join(', ')})` : '';
      const text = H(lang, `रेट कार्ड से ${money(q.total)} बनता है${breakdown}। यही लिख दूँ?`, `The rate card says ${money(q.total)}${breakdown}. Shall I write that?`);
      return { key: 'price', text, pending: { kind: 'price', ask: text, result: { intent: 'order', items: [], removals: [], warnings: [], price: q.total, ...(quotes.length > 1 ? { itemPrices: quotes.map(x => ({ garment: x.g, price: x.q!.total })) } : {}) } } };
    }
    return { key: 'price', text: H(lang, 'सिलाई कितनी लेंगी?', 'What is the stitching price?') };
  }
  if (d.advance === undefined && can('advance')) return { key: 'advance', text: H(lang, 'एडवांस कितना मिला?', 'How much advance was paid?') };
  if (!d.delivery && can('date')) return { key: 'date', text: H(lang, 'कब तक चाहिए?', 'When is it needed?') };
  if (!d.address && !o.linked && d.customerName && can('address')) return { key: 'address', text: H(lang, '{name} का पता बता दीजिए? नहीं है तो "छोड़ो" बोलिए।', '{name}\'s address? Say "skip" if not needed.') };
  if (can('close')) {
    const text = summaryLine(d, lang) + ' ' + H(lang, 'और कुछ बनवाना है?', 'Anything else to make?');
    return { key: 'close', text, pending: { kind: 'more', ask: text } };
  }
  return undefined;
}

/** Remember that a question was asked (and which one is open). */
export function markAsked(s: CallState, ask: Ask | undefined) {
  if (!ask) { s.lastAsk = undefined; return; }
  s.asked[ask.key] = (s.asked[ask.key] ?? 0) + 1;
  s.lastAsk = ask.key;
  s.pending = ask.pending;
}

/** "छाती कितनी?" but "कंधा कितना?": Hindi agrees with the measurement word (the last word of the label). */
export function howMuch(label: string): string {
  return /(?:ई|ी|ि|कमर|बाजू|बाज़ू|जांघ|जाँघ|बांह|बाँह|आस्तीन)$/u.test(label.trim()) ? 'कितनी' : 'कितना';
}
