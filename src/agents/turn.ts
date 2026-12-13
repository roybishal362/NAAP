import { garmentPrices, priceItems } from '../lib/itemPrices.ts';
// One turn of Naap's call (levels 4–5 glue): the checked proposals are written through the app's existing engine
// (Conversation.acceptProposal / applyParse, so every value lands exactly as a tapped or dictated one would),
// yes / no / undo / done are applied to the open question, dates are negotiated against her daily capacity, and the
// call plan picks the next question. Returns the FACTS Naap's reply is written from. Pure: no screen, no network.
import type { Draft } from '../lib/draft.ts';
import { applyParse } from '../lib/draft.ts';
import type { ParseResult } from '../lib/parse.ts';
import type { Conversation } from '../lib/conversation.ts';
import type { Customer } from '../lib/db.ts';
import { fieldLabel, spokenGarment, spokenNum, type Lang } from '../lib/format.ts';
import { requiredFor } from './spec.js';
import { phoneFrom, type Checked } from './checker.ts';
import { capacityOn, nextFreeDay, type RateCard } from './rateCard.ts';
import { dateLabel, markAsked, nextAsk, type CallState, type Pending } from './plan.ts';
import type { BookOut } from './types.ts';

export interface Facts {
  /** What was written this turn ("मुड्ढा 16", "{name}"). */
  done: string[];
  /** The one question to ask (already worded; the reply agent may rephrase it). */
  ask?: string;
  warn?: string;
  steer?: string;
  goodbye?: boolean;
  /** The question is the closing read-back: code already words it, so no reply model is waited for. */
  close?: boolean;
}
export interface Who {
  /** One exact record in the book. */
  customer?: Customer;
  /** Several possible records ("two Meeras"). */
  candidates?: Customer[];
  /** Her last fit of this garment, offered (never written) when the slip has no measurements yet. */
  lastFit?: { result: ParseResult; title: string };
}
export interface TurnIn {
  checked: Checked; draft: Draft; state: CallState; conv: Conversation; lang: Lang; card: RateCard;
  /** Orders already due on a day (open orders only). */
  due: (iso: string) => number;
  who?: Who;
}
export type TurnAction = 'save' | 'book' | 'repeat' | 'offer-fit' | 'same-design' | 'silent';
export interface TurnOut { draft: Draft; facts: Facts; action?: TurnAction; book?: BookOut; landed?: string; identityAsked?: boolean }

const H = (lang: Lang, hi: string, en: string) => lang === 'hi' ? hi : en;
const ACCEPT = /\b(?:haan|han|haanji|theek|thik|wahi|vahi|chalega|chalegi|kar do|kardo|pakka|done|ok|okay|sahi)\b|हाँ|हां|ठीक|वही|चलेगा|पक्का|सही/iu;
const REFUSE = /\b(?:nahi|nahin|nai|mat|galat|cancel)\b|नहीं|मत|गलत/iu;
const lastFour = (p?: string) => p ? p.replace(/\D/g, '').slice(-4) : '';

function writeResult(d: Draft, conv: Conversation, garment: string | undefined, result: ParseResult): { draft: Draft; landed?: string } {
  let next = d;
  // Open (or switch to) the garment first, so the values land on it and are approved there.
  if (garment && next.items[next.active]?.garment !== garment) next = applyParse(next, { intent: 'order', items: [{ garment, measurements: {} }], removals: [], warnings: [] }).draft;
  const step = conv.acceptProposal(next, { result, item: next.active }, 'listening');
  return { draft: step.draft, landed: step.landed };
}
const draftLevel = (d: Draft, r: Partial<ParseResult>) => applyParse(d, { intent: 'order', items: [], removals: [], warnings: [], ...r }).draft;

export function applyTurn(t: TurnIn): TurnOut {
  const { checked: c, state: s, conv, lang } = t;
  let d = t.draft;
  const facts: Facts = { done: [] };
  let action: TurnAction | undefined;
  let landed: string | undefined;
  let ask: { text: string; pending?: Pending; key?: string } | undefined;
  const before = d;

  // The answer to Naap's phone question is the customer's number, whichever agent the words were given to (seen on the
  // preview: "98301 23456" went to the book agent and the number was lost).
  if (!c.phone && s.lastAsk === 'phone' && c.price === undefined && c.advance === undefined && !garmentPrices(c.heard).length) {
    const ph = phoneFrom(c.heard);
    if (ph) { c.phone = ph; c.done.push(lang === 'hi' ? 'फ़ोन नंबर' : 'phone number'); c.book = undefined; c.ignored = false; }
    else if ((c.heard.replace(/[०-९]/gu, ch => String(ch.charCodeAt(0) - 0x966)).match(/\d/g) ?? []).length >= 4) { c.phoneUnclear = true; c.ignored = false; c.book = undefined; }
  }

  // The answer to "address?" is the address itself, in the tailor's words ("Lal Kothi, gali 3, Sector 5").
  // "nahi, bas itna hi" to the address question: no address, and the order is finished (the call closes as usual).
  if (s.lastAsk === 'address' && !d.address && c.control === 'done' && !c.writes.length) { s.asked.address = 9; s.pending = { kind: 'more', ask: '' }; }
  if (s.lastAsk === 'address' && !d.address && c.control === 'none' && !c.writes.length && c.price === undefined && c.advance === undefined && !c.dates.length && !c.phone) {
    const a = c.heard.trim().replace(/^(?:पता|pata|address)\s*(?:है|hai|is)?\s*[:,]?\s*/iu, '').replace(/[।.]+$/u, '');
    if (/^(?:pata\s+nahi|पता\s+नहीं|nahi\s+hai|नहीं\s+है|baad\s+me(?:in)?|बाद\s+में|no|nahi|नहीं|skip|chhodo|छोड़ो)\b/iu.test(a) || a.length < 3) s.asked.address = 9;
    else { d = { ...d, address: a }; c.done.push(lang === 'hi' ? 'पता' : 'address'); c.ignored = false; c.book = undefined; }
  }

  // ---- the open question: yes / no / undo / done / more / skip ----
  const p = s.pending;
  // "theek hai, wahi kar do" to Naap's yes/no question, with nothing else in it, is a yes (seen live: read as billing,
  // so the offered free day was never booked). Not for "anything else?", where "theek hai" can mean "that's all".
  if (c.control === 'none' && p && p.kind !== 'more' && !c.writes.length && !c.dates.length && c.price === undefined && c.advance === undefined
    && ACCEPT.test(c.heard) && !REFUSE.test(c.heard)) c.control = 'yes';
  if (c.control === 'undo') {
    const prev = s.history.pop();
    if (prev) { d = prev; facts.warn = H(lang, 'पिछली बात हटा दी।', 'Removed the last change.'); }
    s.pending = undefined;
  } else if (c.control === 'repeat') {
    return { draft: d, facts, action: 'repeat' };
  } else if (c.control === 'yes' && p && !c.writes.length && !c.dates.length && c.price === undefined) {
    s.pending = undefined;
    if (p.kind === 'more') {
      // Another garment for the same customer: the plan starts over for it (who and phone stay answered).
      for (const k of Object.keys(s.asked)) if (k !== 'who' && k !== 'phone') delete s.asked[k];
      s.adding = true;
      ask = { text: H(lang, 'क्या बनवाना है?', 'What shall we make?'), key: 'garment' };
    } else if (p.result) {
      if (p.kind === 'value' || p.kind === 'fit') { const w = writeResult(d, conv, undefined, p.result); d = w.draft; landed = w.landed; }
      else d = draftLevel(d, p.result);
      facts.done.push(p.kind === 'customer' && p.result?.phone ? H(lang, 'फ़ोन नंबर', 'phone number') : p.kind === 'price' ? H(lang, 'दाम लिख दिया', 'price written') : p.kind === 'date' && p.iso ? dateLabel(p.iso, lang) : H(lang, 'लिख दिया', 'written'));
    }
  } else if ((c.control === 'no' || c.control === 'done') && (p?.kind === 'more' || s.adding && !c.writes.length && !c.garment)) {
    s.adding = false;
    s.pending = undefined;
    return { draft: d, facts: { done: [], goodbye: true }, action: 'save' };
  } else if (c.control === 'no' && p && !c.writes.length && !c.dates.length && c.price === undefined) {
    s.pending = undefined;
    if (p.kind === 'customer' && p.result?.phone && !c.phone) { d = { ...d, phone: undefined }; ask = { text: H(lang, 'तो सही नंबर बताइए?', 'Then tell me the right number?'), key: 'phone' }; }
    else if (p.kind === 'price') ask = { text: H(lang, 'तो सिलाई कितनी लिखूँ?', 'Then what price shall I write?'), key: 'price' };
    else if (p.kind === 'date') ask = { text: H(lang, 'तो कौन सा दिन ठीक रहेगा?', 'Which day works then?'), key: 'date' };
    else if (p.kind === 'fit') ask = undefined; // fall through to the next measurement question
  } else if (c.control === 'done') {
    s.asked.close = 0; // "bas, ho gaya": go straight to the closing summary
    for (const k of Object.keys(s.asked)) if (k !== 'close') s.asked[k] = 99;
  } else if (c.control === 'skip' && s.lastAsk) {
    s.asked[s.lastAsk] = 99;
    s.pending = undefined;
  }
  // An old-style offer on screen (her last fit, a saved design) and a plain "haan".
  if (c.control === 'yes' && !p && conv.proposal && !c.writes.length) {
    const offered = conv.proposal;
    const step = conv.acceptProposal(d, offered, 'listening');
    d = step.draft; landed = step.landed;
    facts.done.push(H(lang, 'पिछला नाप लगा दिया', 'last fit applied'));
  }

  // ---- a book question (dues, status, payment): the screen answers it from the book ----
  if (c.book && (c.visit === 'question' || c.visit === 'pickup' || c.visit === 'ready' || !c.writes.length)) action = 'book';

  // ---- writes ----
  if (c.customer?.name) {
    d = draftLevel(d, { name: c.customer.name });
    if (c.customer.area && !d.address && !d.homeName) d = { ...d, address: c.customer.area };
  }
  if (c.phone) d = draftLevel(d, { phone: c.phone });
  // ---- garments taken off the slip: "blouse nahi, kurta hai" relabels the item (its measurements stay); "blouse hata do"
  // removes it; the only garment on the slip just loses its name, never its measurements ----
  const removed: string[] = [];
  for (const g of c.dropGarments ?? []) {
    const i = d.items.findIndex(x => x.garment === g);
    if (i < 0) continue;
    const repl = c.dropGarments.length === 1 ? c.garments.find(n => !d.items.some(x => x.garment === n)) : undefined;
    if (repl) {
      d = { ...d, items: d.items.map((x, k) => k === i ? { ...x, garment: repl } : x), active: i };
      removed.push(H(lang, `${spokenGarment(g, lang)} की जगह ${spokenGarment(repl, lang)} कर दिया`, `changed ${spokenGarment(g, lang)} to ${spokenGarment(repl, lang)}`));
    } else if (d.items.length > 1) {
      const items = d.items.filter((_, k) => k !== i);
      d = { ...d, items, active: Math.max(0, Math.min(d.active > i ? d.active - 1 : d.active === i ? 0 : d.active, items.length - 1)) };
      removed.push(H(lang, `${spokenGarment(g, lang)} हटा दिया`, `removed the ${spokenGarment(g, lang)}`));
    } else {
      d = { ...d, items: [{ ...d.items[0], garment: undefined }], active: 0 };
      removed.push(H(lang, `${spokenGarment(g, lang)} हटा दिया, नाप रखे हैं`, `removed the ${spokenGarment(g, lang)}; the measurements stay`));
    }
  }
  for (const g of c.declined ?? []) removed.push(H(lang, `ठीक है, ${spokenGarment(g, lang)} नहीं`, `Okay, no ${spokenGarment(g, lang)}`));
  if (removed.length && !c.garments.length && !d.items[d.active]?.garment) ask = { text: H(lang, 'तो क्या बनाना है?', 'Then what shall we make?'), key: 'garment' };
  if (removed.length) facts.warn = [facts.warn, removed.join(H(lang, ', ', ', ')) + H(lang, '।', '.')].filter(Boolean).join(' ');
  for (const w of c.writes) {
    const r = writeResult(d, conv, w.garment, w.result);
    d = r.draft; landed = r.landed ?? landed;
  }
  if (c.garment || c.writes.length) s.adding = false;
  // "blazer aur pant": both are open; the first one said is worked on first.
  if (c.garments.length > 1) { const i = d.items.findIndex(x => x.garment === c.garments[0]); if (i >= 0 && i !== d.active) d = { ...d, active: i }; }
  if (c.price !== undefined) d = draftLevel(d, { price: c.price });
  { const ip = garmentPrices(c.heard); const p = ip.length ? priceItems(d, ip) : d;
    if (p !== d) { d = p; const each = d.items.filter(x => x.price !== undefined).map(x => `${spokenGarment(x.garment!, lang)} ₹${x.price}`).join(', ');
      const named = new Set(d.items.map(x => x.garment && spokenGarment(x.garment, lang)));
      c.done = c.done.filter(x => !/^(?:सिलाई|stitching)/u.test(x) && !named.has(x)); facts.done.push(H(lang, `${each}, कुल ₹${d.price}`, `${each}, total ₹${d.price}`)); } }
  if (c.advance !== undefined) d = draftLevel(d, { advance: c.advance });
  if (c.rush) d = { ...d, rush: true };
  s.extras = { ...s.extras, ...(c.laceAmount !== undefined ? { laceAmount: c.laceAmount } : {}), ...(c.latkanCount !== undefined ? { latkanCount: c.latkanCount } : {}), ...(c.cupsFrom ? { cupsFrom: c.cupsFrom } : {}) };
  facts.done.push(...c.done);
  if (c.price !== undefined && s.pending?.kind === 'price') s.pending = undefined;

  if (c.advance !== undefined && d.price !== undefined && c.advance > d.price) facts.warn = H(lang, `एडवांस दाम से ${c.advance - d.price} रुपये ज़्यादा है`, `the advance is ${c.advance - d.price} more than the price`);

  // ---- the customer in the book ----
  const who = t.who;
  if (c.customer?.name && who?.customer) {
    const k = who.customer;
    d = { ...d, customerId: k.id, customerName: k.name, phone: d.phone ?? k.phone, address: d.address ?? k.address, homeName: k.homeName, newCustomer: false };
    facts.done.push(H(lang, 'पुराना खाता', 'returning customer'));
    const it = d.items[d.active];
    if (who.lastFit && it?.garment && !Object.keys(it.measurements).length) {
      const text = H(lang, 'इनका पिछला नाप है। वही लगा दूँ?', 'There is a saved fit. Use it?');
      ask = { text, pending: { kind: 'fit', ask: text, result: who.lastFit.result }, key: 'fit' };
    }
  } else if (c.customer?.name && who?.candidates?.length) {
    const list = who.candidates.slice(0, 3).map(k => [k.homeName || k.address?.split(',')[0], lastFour(k.phone) && H(lang, `फ़ोन ${lastFour(k.phone)}`, `phone ending ${lastFour(k.phone)}`)].filter(Boolean).join(' ')).filter(Boolean);
    const text = who.candidates.length === 1
      ? H(lang, `क्या ये ${who.candidates[0].name} हैं?`, `Is this ${who.candidates[0].name}?`)
      : H(lang, `इस नाम के ${who.candidates.length} ग्राहक हैं${list.length ? ': ' + list.join('; ') : ''}। फ़ोन के आखिरी चार अंक बताइए, या नई ग्राहक बोलें।`,
        `There are ${who.candidates.length} customers with this name${list.length ? ': ' + list.join('; ') : ''}. Say the last four phone digits, or say new customer.`);
    return { draft: d, facts: { ...facts, ask: text }, landed, identityAsked: true, action };
  } else if (c.customer?.name && !d.customerId) {
    facts.done.push(H(lang, 'पहला ऑर्डर', 'new customer'));
  }

  // ---- dates: negotiate, then write the agreed one ----
  const live = c.dates.filter(x => x.status !== 'declined');
  if (c.dates.length && !live.length && !ask) ask = { text: H(lang, 'तो कौन सा दिन ठीक रहेगा?', 'Which day works then?'), key: 'date' };
  const date = live.at(-1);
  if (date && date.kind === 'trial') {
    d = { ...d, trial: date.iso };
    facts.done.push(H(lang, `ट्रायल ${dateLabel(date.iso, lang)}`, `trial ${dateLabel(date.iso, lang)}`));
  } else if (date) {
    const load = t.due(date.iso), cap = capacityOn(date.iso, t.card);
    const full = load >= cap;
    const answering = c.answersLast && s.lastAsk === 'date';
    // She was told the day is full and still wants it ("nahi, shanivar hi pakka"): her shop, her call. Write it.
    const insisted = full && s.fullWarned === date.iso && (date.status === 'accepted' || c.control === 'yes' || answering);
    const write = () => {
      d = draftLevel(d, { delivery: date.iso });
      facts.done.push(H(lang, `डिलीवरी ${dateLabel(date.iso, lang)}`, `delivery ${dateLabel(date.iso, lang)}`));
      if (s.pending?.kind === 'date') s.pending = undefined;
    };
    const dateAsk = (iso: string, text: string) => ({ text, pending: { kind: 'date' as const, ask: text, iso, result: { intent: 'order' as const, items: [], removals: [], warnings: [], delivery: iso } }, key: 'date' });
    if (insisted) {
      write();
      facts.warn = H(lang, `उस दिन ${load + 1} ऑर्डर हो जाएँगे`, `that day will have ${load + 1} orders`);
      s.fullWarned = undefined;
    } else if (full) {
      // A full day is never booked silently: say how many are due and offer the next free day (a "haan" books it).
      const free = nextFreeDay(date.iso, t.due, t.card);
      s.fullWarned = date.iso;
      facts.warn = H(lang, `${dateLabel(date.iso, lang)} को पहले से ${load} ऑर्डर हैं`, `${dateLabel(date.iso, lang)} already has ${load} orders`);
      ask = free ? dateAsk(free, H(lang, `${dateLabel(free, lang)} कर दूँ?`, `Shall I make it ${dateLabel(free, lang)}?`))
        : { text: H(lang, 'कौन सा दिन ठीक रहेगा?', 'Which day works then?'), key: 'date' };
    } else if (date.status === 'accepted' || answering) write();
    else ask = dateAsk(date.iso, H(lang, `${dateLabel(date.iso, lang)} पक्का कर दूँ?`, `Confirm ${dateLabel(date.iso, lang)}?`));
  }

  // ---- things code will not write without asking ----
  if (!ask && c.outOfRange.length) {
    const o = c.outOfRange[0];
    const text = o.was !== undefined
      ? H(lang, `${fieldLabel(o.field, 'hi')} पहले ${spokenNum(o.was, 'hi')} लिखा था। अब ${spokenNum(o.value, 'hi')} कर दूँ?`, `${fieldLabel(o.field, 'en')} was ${spokenNum(o.was, 'en')}. Change it to ${spokenNum(o.value, 'en')}?`)
      : H(lang, `${fieldLabel(o.field, 'hi')} ${spokenNum(o.value, 'hi')}? ये असामान्य लग रहा है। सही है?`, `${fieldLabel(o.field, 'en')} ${spokenNum(o.value, 'en')}? That looks unusual. Is it right?`);
    ask = { text, pending: { kind: 'value', ask: text, result: { intent: 'order', items: [{ ...(o.garment ? { garment: o.garment } : {}), measurements: { [o.field]: o.value } }], removals: [], warnings: [] } }, key: 'range' };
  }
  // A new phone number is read back digit by digit and confirmed ("nahi" clears it and asks again).
  if (!ask && c.phone) {
    const spoken = c.phone.slice(0, 5).split('').join(' ') + ', ' + c.phone.slice(5).split('').join(' ');
    const text = H(lang, `फ़ोन नंबर ${spoken}। सही है?`, `Phone number ${spoken}. Is that right?`);
    ask = { text, pending: { kind: 'customer', ask: text, result: { intent: 'order', items: [], removals: [], warnings: [], phone: c.phone } }, key: 'phoneOk' };
  }
  if (!ask && c.relativeMissing.length) ask = { text: H(lang, `${fieldLabel(c.relativeMissing[0], 'hi')} अभी लिखा नहीं है। कितना लिखूँ?`, `${fieldLabel(c.relativeMissing[0], 'en')} is not written yet. What is it?`), key: 'm:' + c.relativeMissing[0] };
  if (!ask && c.customer?.unclear && !d.customerName) ask = { text: H(lang, 'किसका ऑर्डर है? नाम बताइए।', 'Whose order is it? Tell me the name.'), key: 'who' };
  if (!ask && c.phoneUnclear && (s.asked.phoneAgain ?? 0) < 2) {
    s.asked.phoneAgain = (s.asked.phoneAgain ?? 0) + 1;
    const n = (c.heard.replace(/[०-९]/gu, ch => String(ch.charCodeAt(0) - 0x966)).match(/\d/g) ?? []).length;
    ask = { text: n && n !== 10 ? H(lang, `नंबर में ${n} अंक आए, 10 चाहिए। पूरा नंबर फिर से बोलिए?`, `I heard ${n} digits; a phone number has 10. Say it again?`)
      : H(lang, 'फ़ोन नंबर पूरा नहीं सुना। फिर से बोलिए?', "I didn't get the whole number. Say it again?"), key: 'phone' };
  }
  if (!ask && c.dateUnclear) ask = { text: H(lang, `"${c.dateUnclear}" — कौन सी तारीख लिखूँ?`, `"${c.dateUnclear}": which date shall I write?`), key: 'date' };
  if (c.repeatLast && !ask) action = action ?? 'offer-fit';
  if (c.sameDesign && !ask) action = action ?? 'same-design';

  // ---- steering: design before any measurement → write it, then go back to measuring (once) ----
  const it = d.items[d.active];
  const styleKeys = c.writes.flatMap(w => Object.keys(w.result.items[0]?.requirements ?? {})).filter(k => k !== 'fabric' && k !== 'instructions');
  const designOnly = styleKeys.length > 0 && !c.answersLast && !c.writes.some(w => Object.keys(w.result.items[0]?.measurements ?? {}).length);
  const measured = Object.keys(it?.measurements ?? {}).length;
  if (!ask && designOnly && it?.garment && measured < 2 && requiredFor(it.garment).length && !s.steered) {
    s.steered = true;
    facts.steer = H(lang, 'ठीक है, पहले नाप ले लेते हैं।', "Okay, let's take the measurements first.");
  }

  // ---- the next question from the call plan ----
  if (ask) {
    if (ask.key) s.asked[ask.key] = (s.asked[ask.key] ?? 0) + 1;
    s.lastAsk = ask.key;
    s.pending = ask.pending;
    facts.ask = ask.text;
  } else if (action !== 'book' && action !== 'offer-fit' && action !== 'same-design') {
    const next = nextAsk(d, s, lang, { linked: Boolean(d.customerId && d.phone), card: t.card });
    // A question about the other garment switches the slip to it, so the bare answer lands on the right item.
    if (next?.item !== undefined && next.item !== d.active && d.items[next.item]) d = { ...d, active: next.item };
    markAsked(s, next);
    facts.ask = next?.text;
    if (next?.key === 'close') facts.close = true;
  }
  if (c.ignored && !facts.done.length && c.control === 'none') return { draft: t.draft, facts: { done: [] }, action: 'silent' };
  // "galat / hatao" restores the slip as it was before the last turn that changed it.
  if (d !== before && c.control !== 'undo') { s.history.push(before); if (s.history.length > 20) s.history.shift(); }
  return { draft: d, facts, action, book: c.book, landed };
}
