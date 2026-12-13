// Naap's agent graph (LangGraph). One spoken sentence → L2 ORCHESTRATOR (for Naap? visit type, split, route) → the
// routed L3 SPECIALISTS in parallel (customer, measurement, design & cloth, billing & dates, book). Specialists only
// PROPOSE: the phone checks every value (src/agents/checker.ts) before anything reaches the slip. L5 (Naap's reply) and
// the conversation record's summary are single calls below. Only the sentence, Naap's last question, the last few
// turns and the garment keys come in; the customer book never leaves the phone.
import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
import { z } from 'zod';
import { callAgent } from './_llm.js';
import { FIELD_WORDS, GARMENT_KEYS, OPTIONS, designFor, garmentHeard, garmentKey, measureFor } from '../../src/agents/spec.js';

const AGENTS = ['customer', 'measurement', 'design', 'billing', 'book'];
const O20 = 'openai/gpt-oss-20b', O120 = 'openai/gpt-oss-120b', QWEN = 'qwen/qwen3.8-27b';
/** Model preference per role (first = normal, the rest = fallbacks). Tuned by eval/agents/score.mjs. */
export const ROLE_MODELS = {
  orchestrator: [O120, QWEN, O20],  // eval/agents/orchestrator.mjs, 13 Dec: 120b 29/30, qwen 23/30 (6 errors, accurate when it answers), 20b 23/30
  customer: [O20, O120],          // eval/agents/customer.mjs, 13 Dec: qwen 21% (answers "no name"), 20b 88%, 120b 88%
  measurement: [O20, O120, QWEN],
  design: [QWEN, O120, O20],
  billing: [QWEN, O120],           // eval/agents/billing.mjs, 13 Dec (with recent turns): qwen 26/26, 120b 24/26, 20b 16/26 (drops dates)
  book: [O20, O120, QWEN],
  reply: [O20, QWEN, O120],          // 13 Dec: 20b first. Its prompt is cached by Groq (qwen's is not), so a reply counts ~1/3 of the tokens against the
                                     // 200k/day limit; it wrote 22 of 24 replies in a call test when qwen hit its daily limit (short, correct). qwen is kept for design and billing, where it scores best.   // eval/agents/reply.mjs, 13 Dec: qwen most natural (0.57 s); a qwen 400 falls to 20b at once
  summary: [O120, QWEN, O20],
  explain: [O20, O120, QWEN],
};

// ---------- schemas (validated JSON from every agent) ----------
const Route = z.object({
  small_talk: z.boolean().describe('true only for chit-chat that has nothing to do with the order or the shop work'),
  visit: z.enum(['new_order', 'trial', 'ready', 'pickup', 'question', 'alteration', 'unknown']),
  garments: z.array(z.string()).describe('keys of every garment named in this sentence, in the order said; [] if none'),
  control: z.enum(['yes', 'no', 'done', 'undo', 'repeat', 'skip', 'more', 'none']),
  answers_last_question: z.boolean(),
  parts: z.array(z.object({ agent: z.enum(AGENTS), text: z.string() })),
});
const Customer = z.object({
  name: z.string().nullable(), heard: z.string().nullable(), relation: z.string().nullable(),
  phone_words: z.string().nullable(), area: z.string().nullable(),
  status: z.enum(['new', 'old', 'unknown']),
  unclear: z.boolean().describe('true when a person is meant but no usable name was said'),
});
const Measure = z.object({
  items: z.array(z.object({
    field: z.string(), label: z.string().nullable(), number_words: z.string(), value: z.number(),
    change: z.enum(['set', 'add', 'subtract']), garment: z.string().nullable(),
  })),
  repeat_last: z.boolean(),
});
const Design = z.object({
  choices: z.array(z.object({ key: z.string(), value: z.string(), garment: z.string().nullable() })),
  notes: z.array(z.string()),
  latkan_count: z.number().nullable(),
  cups_from: z.enum(['customer', 'shop', 'unknown']).nullable().describe('who gives the cups, if said'),
  cloth: z.object({ owner: z.enum(['customer', 'shop', 'unknown']), fabric: z.string().nullable(), meters_words: z.string().nullable(), color: z.string().nullable() }).nullable(),
  same_as_last: z.boolean(),
});
const Billing = z.object({
  price_words: z.string().nullable(), price: z.number().nullable(),
  advance_words: z.string().nullable(), advance: z.number().nullable(), method: z.enum(['cash', 'upi', 'card', 'unknown']).nullable(),
  lace_words: z.string().nullable(), lace_amount: z.number().nullable(),
  cups_from: z.enum(['customer', 'shop', 'unknown']).nullable(),
  rush: z.boolean().nullable(),
  dates: z.array(z.object({
    words: z.string(),
    when: z.enum(['today', 'tomorrow', 'day_after', 'weekday', 'in_days', 'day_of_month', 'date', 'unclear']),
    weekday: z.enum(['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']).nullable(),
    next_week: z.boolean(),
    n: z.number().nullable(), month: z.number().nullable(),
    by: z.enum(['customer', 'tailor', 'unknown']),
    status: z.enum(['asked', 'offered', 'declined', 'accepted']), kind: z.enum(['delivery', 'trial']),
  })),
});
const Book = z.object({
  action: z.enum(['balance', 'status', 'list', 'set_status', 'pay', 'remind', 'customer', 'money', 'unknown']),
  name: z.string().nullable(), garment: z.string().nullable(),
  status: z.enum(['cutting', 'stitching', 'trial', 'ready', 'delivered']).nullable(),
  amount_words: z.string().nullable(), amount: z.number().nullable(), method: z.enum(['cash', 'upi', 'card', 'unknown']).nullable(),
  which: z.enum(['due', 'tomorrow', 'week', 'late', 'ready', 'collect', 'open', 'trial']).nullable(),
  detail: z.string().nullable(),
});
const Reply = z.object({
  ack: z.string().describe('short acknowledgement of facts.done / warn / steer only; empty if there is nothing to acknowledge; never a question'),
  question: z.string().describe('facts.ask said naturally, same meaning and same options; empty if facts.ask is empty'),
});
const Summary = z.object({ points: z.array(z.string()) });
const Explain = z.object({ answer: z.string() });

// ---------- prompts ----------
const ORCHESTRATOR = `You are the ORCHESTRATOR of Naap, a voice assistant in an Indian tailoring shop, used while a tailor serves a customer.
Input: ONE sentence from speech recognition (Hindi, Hinglish or English; spelling mistakes are common), Naap's last question and recent turns.
Decide:
- small_talk: true ONLY for chit-chat that is not about the order or the shop work ("aap baithiye", "chai lenge?", "kaise ho", a phone chat with someone else). Ordering a garment, names, numbers, fit or style wishes ("thoda dheela rakhna") are NOT small talk.
- visit: new_order (making new clothes), trial (fitting of an order being made), ready (an order is finished), pickup (customer collects or pays), question (about past orders, dues, dates), alteration (fixing an old garment), unknown.
- garments: keys of EVERY garment named in THIS sentence, in the order said (${GARMENT_KEYS.join(', ')}); blazer/jacket = coat, trouser/pants = pant; [] if none.
- control: yes ("haan", and when answering Naap's yes/no question also "theek hai", "wahi kar do", "chalega", "kar do") | no | done ("bas", "ho gaya", "itna hi") | undo ("galat", "hatao") | repeat ("phir se bolo") | skip ("baad mein", "chhodo") | more ("aur bhi hai") | none.
- answers_last_question: true if the sentence answers Naap's last question.
- parts: split the sentence into pieces, each for ONE agent. COPY the heard words exactly and completely (keep trailing words like "dukan wale", "apne"): never translate, correct, round or convert numbers ("saadhe pandrah" stays "saadhe pandrah"). Only parts with content; no empty parts.
  customer = who the order being taken is for (names with ji/didi/aunty, relations like "Guddi ki mummy", "naya customer", phone numbers, area/address), also a bare phone number or name given as an answer
  measurement = body measurements with numbers, changes ("1 inch badhao"), "pichla naap". ANY body part WITH a number is a measurement, even neck or back words ("aage ka gala 6", "पीठ का गला नौ", "baju 10"); "gola/golai" after a body part with a number is a ROUND measurement, never a round neck ("kalai ki golai saat" → measurement); but sleeve STYLES are design even with a number word: "teen chauthai" (¾), "aadhi baju", "puri baju"
  design = shapes and styles WITHOUT a body number: neck shape (gol/paan gala), back style (dori), sleeve style (kohni tak), cut, opening, lining, cups, lace, latkan, blazer lapel/buttons/vents/pockets, trouser pleats/fit, cloth and fabric
  billing = price, charges, advance, payment, delivery or trial dates, urgency, date bargaining
  book = ONLY questions or updates about orders ALREADY in the book, not the order being taken now: dues ("kitna baaki"), status ("kab tak hoga"), "tayyar hai / ready ho gaya", delivered, paid, "bata do / message bhej do" reminders. Phone numbers, cloth, measurements and design of the current order never go to book.
  A correction carries a new value: route the value to its agent and keep control none ("galat bola, kandha pandrah hai" → measurement "kandha pandrah"; "nahi, paan gala" → design "paan gala").
  When the sentence only answers Naap's last question, rewrite that part so it stands alone (Naap asked "मुड्ढा?", heard "solah" → measurement "mudda solah"; Naap asked "कब देना है?", heard "Friday" → billing "delivery Friday").
  A bare garment ("blouse banana hai") needs no part: put it in garments.
Examples:
"aaj mera ji ka blouse banana hai" → visit new_order, garments [blouse], parts [customer "mera ji"]
"Amit ji ke liye kurta aur pyjama silna hai" → visit new_order, garments [kurta, pyjama], parts [customer "Amit ji"]
"armhole 16 aur sleeve round 11, front neck pan gola" → parts [measurement "armhole 16 aur sleeve round 11", design "front neck pan gola"]
"aap baithiye, chai lenge?" → small_talk true, parts []
"Meera ji ka kitna baaki hai" → visit question, parts [book "Meera ji ka kitna baaki hai"]
"Pinky ji ka lehenga tayyar hai, message bhej do" → visit ready, parts [book "Pinky ji ka lehenga tayyar hai, message bhej do"]
"Kavita apna kurta le gayi" → visit pickup, parts [book "Kavita apna kurta le gayi"]
"Sunita ne 500 de diye UPI se" (garment_on_slip null: an old order's payment) → visit pickup, parts [book "Sunita ne 500 de diye UPI se"]
"aaj kitna paisa aaya" → visit question, parts [book "aaj kitna paisa aaya"]
"aaj kiski delivery hai" → visit question, parts [book "aaj kiski delivery hai"]
"haan" → control yes, answers_last_question true, parts []
Reply in JSON.`;

const CUSTOMER = `You are the CUSTOMER agent of Naap (Indian tailoring shop). From the text, find who the order is for.
- A word right before an honorific (ji, didi, di, bhabhi, aunty, madam, bhaiya, sir) is a NAME even when it is also a Hindi word: "mera ji" → Meera, "puja ji" → Pooja, "rekha di" → Rekha, "seema aunty" → Seema. Speech recognition misspells names: give the usual Indian spelling. Write the name in the SAME script as the text: Latin letters when the text is in Latin letters ("mera ji" → "Meera"), Devanagari when it is in Devanagari ("मीरा जी" → "मीरा"); never Urdu, Arabic or any other script.
- Shops know many customers by a relation or a surname. That IS her name; copy it, never set unclear: "Chintu ki mummy" → "Chintu ki mummy", "Pandey aunty" → "Pandey aunty", "Mehta ji ki bahu" → "Mehta ji ki bahu".
- Keep the full name that was said: "naam Kamla Devi" → "Kamla Devi", "Mrs Sen" → "Sen".
- Pronouns and common words are never names: mera, meri, mere, unke, unki, inke, inki, iska, uska, apna, aapka, customer, didi/ji alone. Only when a person is meant but NO name or relation name is said ("unke liye", "inka"), set unclear=true and name=null.
- heard = the exact words that gave the name. phone_words = the phone number words if said, copied exactly. area = locality/address words ("Salt Lake wali" → "Salt Lake", "station road wali" → "station road").
- status: new for "naya/nayi customer/grahak", old for "purani / pehle aayi thi / pichhli baar wali", else unknown.
Return JSON.`;

const fieldLines = keys => keys.map(k => `${k}: ${FIELD_WORDS[k] ?? k}`).join('\n');
function measurementPrompt(garments) {
  const mine = [...new Set(garments.flatMap(g => measureFor(g)))];
  const other = Object.keys(FIELD_WORDS).filter(k => !mine.includes(k));
  return `You are the MEASUREMENT agent of Naap (Indian tailoring shop). Map each measurement in the text to a field key.
Garment: ${garments.join(' and ') || 'not known yet'}.
${mine.length ? `Fields of this garment (key: words):\n${fieldLines(mine)}\nOther fields:\n${fieldLines(other)}` : `Fields (key: words):\n${fieldLines(Object.keys(FIELD_WORDS))}`}
Rules:
- armhole (mudda, muddha, bagal) and sleeve_round (baju gola, sleeve round, bicep) are DIFFERENT fields.
- "baju", "baju ki lambai", "sleeve length" = sleeve_length; "lambai" alone (or "kurti/blouse ki lambai") = length.
- "aadha inch" = 0.5 ("aadha inch badhao" → change add, value 0.5, number_words "aadha").
- number_words = the number exactly as heard ("saadhe solah", "16.5", "sixteen", "सोलह"); value = that number in inches (साढ़े 16 = 16.5, सवा 16 = 16.25, पौने 16 = 15.75, डेढ़ = 1.5).
- "1 inch badhao/badha do/zyada" → change add, value 1; "kam karo/ghata do" → change subtract. Otherwise change set.
- A measurement in none of the lists → field "extra" and label = its name as said.
- "pichla naap / purana naap / wahi naap" → repeat_last true.
- garment: the garment key the value belongs to when the text names a garment for it (${garments.length > 1 ? 'needed here: the text may cover ' + garments.join(' and ') : 'or another garment'}), else null.
- Never invent a number that was not said.
Return JSON.`;
}
function designPrompt(garments) {
  const keys = garments.length ? [...new Set(garments.flatMap(g => designFor(g)))] : designFor(null);
  const lines = keys.map(k => `${k}: ${Object.entries(OPTIONS[k] ?? {}).map(([v, w]) => `${v} = ${w}`).join('; ')}`).join('\n');
  return `You are the DESIGN & CLOTH agent of Naap (Indian tailoring shop). Map the text to the garment's design options.
Garment: ${garments.join(' and ') || 'not known yet'}. Allowed options (key: value = words that mean it):
${lines}
Rules:
- front neck shape → neckShape; front neck depth words (deep, gehra) → neckline; the back of a blouse → backStyle ("dori" → dori).
- "princess cut" → bodiceCut princess; "normal / simple / sada" blouse → bodiceCut darts.
- Use only keys and values from the list. Anything else ("deep back", "mirror work", "piping", "tassel colour") → notes, short, in the tailor's words. Never put a body measurement (a body part with a number) in notes.
- The text may be one piece of whole_sentence: words of the same phrase there count too ("cup lagana hai, dukan wale" → cups yes, cups_from shop).
- "teen chauthai / three quarter" sleeve → sleeve threeQuarter.
- latkan with a count ("4 latkan") → latkan yes and latkan_count 4.
- cups: cups_from = shop when they come from the shop ("dukan wale", "dukan se", "aap laga dena"), customer when she brings her own ("apne", "wo layengi"); else null.
- cloth: whose cloth (customer = the customer's own: "apna kapda", "unka khud ka", "wo laayi hain", "ghar se laaye"; shop = "dukan se", "dukan ka", "hamare yahan se"), fabric, meters as heard, colour; null if cloth is not mentioned.
- "pichli baar jaisa / same design / wahi design" → same_as_last true.
Return JSON.`;
}
const WEEKDAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
function billingPrompt(today) {
  const day = WEEKDAY[new Date(today + 'T12:00:00Z').getUTCDay()];
  return `You are the BILLING & DATES agent of Naap (Indian tailoring shop). Today is ${day}, ${today}.
From the text, with the recent turns as context, extract ONLY what is said in the text itself (recent turns only explain it; an amount or date from an earlier turn is never repeated here; null when the text has none):
- price: the stitching price said in rupees, price_words exactly as heard. Not the advance.
- advance: money paid now ("200 advance", "500 de diye", "500 mil gaye"), method cash/upi/card if said.
- lace_amount: rupees for lace, if said. cups_from: customer (she brings her own cups) or shop (from the shop's stock), if said.
- rush: true for urgent / jaldi / emergency, else null.
- dates: every date said for delivery or trial. Do NOT calculate the date; say what was said:
  when = today ("aaj") | tomorrow ("kal") | day_after ("parso") | weekday (a day name: "Friday", "shukravar", "somvar") with weekday set, next_week true for "agle hafte"/"next week" | in_days ("ek hafte mein" n=7, "do din mein" n=2, "das din" n=10) | day_of_month ("15 tarikh" n=15) | date (day and month: "15 January" n=15 month=1) | unclear (anything else, e.g. "Diwali se pehle").
  words = the date words as heard. by: customer or tailor (who said it; unknown if not clear). status: asked (the customer wants it), offered (the tailor proposes), declined ("nahi ho payega", "mushkil hai"), accepted ("theek hai", "chalega", "pakka", "done").
  kind: trial if it is for a trial/fitting, else delivery.
Return JSON.`;
}
const BOOK = `You are the BOOK agent of Naap (Indian tailoring shop). The text asks about or updates EXISTING orders in the shop's book.
action: balance (a customer's dues), status (where is someone's order), list (orders due today/tomorrow/this week, late, ready, to collect, open, at trial), set_status (an order is now cutting/stitching/trial/ready/delivered), pay (a customer paid an amount), remind (send a reminder or ready message), customer (show a customer), money (earnings today/this week or money owed), unknown.
which: due = delivery TODAY ("aaj kiski delivery"), tomorrow, week, late, ready (finished, waiting), collect (money still to take), open, trial.
"X le gayi / le gaye / le gaya" = set_status delivered. "X ne N diye / de diye" = pay. "aaj kitna paisa aaya / kamaai" = money.
Extract: name as heard, garment key, status, amount_words and amount, method, which list, and detail = words that tell which order or which customer (a date, colour, design, the area or home name like "Rajendra Nagar wali", or phone digits like "417 wali").
Return JSON.`;

function replyPrompt(lang) {
  const language = lang === 'en'
    ? 'simple Indian English'
    : 'Hindi in Devanagari script (a Hindi voice reads it aloud), with the everyday words tailoring shops use (ब्लाउज़, लैपल, बटन, लेस)';
  return `You are Naap: a warm, respectful woman assistant in an Indian tailoring shop, speaking to the TAILOR while she serves a customer.
You get FACTS (JSON) decided by the app. Write Naap's next line in two parts. Language: ${language}. Natural and varied, never robotic; "जी" where natural.
ack: ONE short sentence saying what was just written, from facts.done ONLY: a full spoken sentence that says it was written (${lang === 'en' ? '"Got the phone number.", "Noted the advance of ₹200.", "Chest 36, waist 32 and length 14 are written."' : '"फ़ोन नंबर लिख लिया।", "एडवांस ₹200 नोट कर लिया।", "छाती 36, कमर 32 और लंबाई 14 लिख ली।"'}), never a bare list. Up to 4 items: name EVERY item with its number, never count them (the tailor checks the numbers by ear). Only with 5 or more items: say how many and read back the last three. Add facts.warn and facts.steer if present. Empty string if facts.done, warn and steer are all empty. Never a question. Never claim anything not in facts.done: words that are only in facts.ask were NOT written.
question: facts.ask said naturally in at most 14 words. SAME meaning, SAME options and SAME amounts/dates as facts.ask; do not ask anything else. Empty string if facts.ask is empty.
If facts.goodbye: ack MUST be a warm thank-you to the customer wishing her a good day (never empty); question = "".
Never write a number, price, date or name that is not in the facts. Write the customer's name only as {name}, exactly as in the facts, and at most ONCE in the whole line (ack and question together).
You speak TO the tailor ABOUT the customer: the customer's things stay "ग्राहक का" / "{name} का", never "आपका" (that would mean the tailor's own).
naap_said_before is your previous line: vary the wording.
Return JSON {"ack": "...", "question": "..."}.`;
}
function summaryPrompt(lang) {
  return `You write the RECORD of a conversation in an Indian tailoring shop, kept so a later dispute ("we never said that") can be settled.
From the transcript (time and words), list the important points the customer and tailor asked for or agreed: design wishes in the customer's own words, special instructions, agreed price and advance, agreed dates, anything she insisted on.
At most 8 points, each one short line starting with its time. Language: ${lang === 'en' ? 'English' : 'Hindi in Devanagari'}. Do not invent anything.
Return JSON {"points": [...]}.`;
}

// ---------- the graph ----------
const State = Annotation.Root({
  ctx: Annotation(),
  route: Annotation(),
  out: Annotation({ reducer: (a, b) => ({ ...a, ...b }), default: () => ({}) }),
  trace: Annotation({ reducer: (a, b) => a.concat(b), default: () => [] }),
});

export const userOf = (ctx, extra = {}) => JSON.stringify({ sentence: ctx.q, naap_last_question: ctx.asked ?? null, recent_turns: ctx.turns ?? [], garment_on_slip: ctx.garment ?? null, ...extra });

/** The orchestrator's answer, cleaned: only real garment keys, each once, in the order said ("blazer aur pant" →
 *  coat, pant; the first leads), and only parts for a known agent with real words in them. */
export function normalizeRoute(route, sentence) {
  route.garments = [...new Set((Array.isArray(route.garments) ? route.garments : []).map(g => garmentKey(g)).filter(Boolean))];
  // Only garments really said: an invented one ("shirt" for "aage gala") would give the specialists the wrong fields.
  if (sentence !== undefined) route.garments = route.garments.filter(g => garmentHeard(g, sentence));
  route.garment = route.garments[0] ?? null;
  route.parts = (route.parts ?? []).filter(p => AGENTS.includes(p.agent) && /\p{L}|\d/u.test(p.text ?? '') && !/^\(?\s*no\b.*\b(provided|given|mentioned)\)?$/i.test(p.text.trim()));
  // A sentence about the cloth that the orchestrator gave to no agent goes to the design & cloth agent (seen in a test
  // call: "kapda unka apna hai, silk ka" and "kapda dukan se, navy blue wool" came back as questions with no parts, and
  // the fabric was lost). Only when it is neither small talk nor a yes/no.
  // A cloth sentence sent to the measurement agent (seen when 120b was busy and 20b routed: "kapda dukan se, navy blue
  // wool, teen meter" → measurement, and "teen meter" became a length of 3): cloth words and no body part = cloth.
  route.parts = route.parts.map(p => p.agent === 'measurement' && CLOTH.test(p.text) && !BODY.test(p.text) ? { ...p, agent: 'design' } : p);
  // A bare phone number is the current customer's, never a book question (seen on the preview: "98301 23456" given to
  // the book agent, and the number was lost).
  route.parts = route.parts.map(p => p.agent === 'book' && PHONE_ONLY(p.text) ? { ...p, agent: 'customer' } : p);
  if (sentence !== undefined && !route.parts.length && !route.small_talk && (route.control ?? 'none') === 'none' && CLOTH.test(sentence)) {
    route.parts = [{ agent: 'design', text: sentence }];
    route.repaired = 'cloth';
  }
  return route;
}
const FABRIC_WORDS = Object.values(OPTIONS.fabric ?? {}).flatMap(w => String(w).split(/,\s*/)).filter(w => w.length > 2);
const PHONE_ONLY = text => {
  const digits = String(text).replace(/\D/g, '');
  const rest = String(text).replace(/[\d\s+().,-]/g, ' ').replace(/(?<![\p{L}])(?:number|no|phone|mobile|mob|hai|ka|ki|ke|unka|inka|mera|ji|नंबर|फ़ोन|फोन|मोबाइल|है|का|की|के)(?![\p{L}])/giu, '').trim();
  return digits.length >= 10 && digits.length <= 12 && !rest;
};
const BODY_WORDS = Object.values(FIELD_WORDS).flatMap(w => String(w).replace(/\([^)]*\)/g, '').split(/,\s*/)).map(w => w.trim()).filter(w => w.length > 1);
const BODY = new RegExp(`(?<![\\p{L}])(?:${BODY_WORDS.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![\\p{L}])`, 'iu');
const CLOTH = new RegExp(String.raw`\b(?:kap[dr]a|kapde|kapre|cloth|fabric|material|met(?:er|re)s?|${FABRIC_WORDS.join('|')})\b|कपड़|कपडा|कपडे|मीटर`, 'iu');

async function orchestrate(state, config) {
  const { keys, deadline } = config.configurable;
  const ctx = state.ctx;
  const t = Date.now();
  try {
    const r = await callAgent({ keys, models: ROLE_MODELS.orchestrator, schema: Route, schemaName: 'route', system: ORCHESTRATOR, user: userOf(ctx), timeout: 2200, deadline: deadline - 1600 });
    const route = normalizeRoute(r.out, ctx.q);
    return { route, trace: [{ agent: 'orchestrator', ms: r.ms, by: r.by, tried: r.tried }] };
  } catch (e) {
    return { route: null, trace: [{ agent: 'orchestrator', ms: Date.now() - t, failed: true, tried: e.tried ?? [] }] };
  }
}

/** One specialist's schema and system prompt (exported for the evals, so they test exactly what runs here). */
export function specFor(name, garments, today) {
  return {
    orchestrator: { schema: Route, system: ORCHESTRATOR, nameFree: false },
    customer: { schema: Customer, system: CUSTOMER, nameFree: false },
    measurement: { schema: Measure, system: measurementPrompt(garments), nameFree: true },
    design: { schema: Design, system: designPrompt(garments), nameFree: true },
    billing: { schema: Billing, system: billingPrompt(today), nameFree: true },
    book: { schema: Book, system: BOOK, nameFree: false },
  }[name];
}

function specialist(name) {
  return async (state, config) => {
    const { keys, deadline } = config.configurable;
    const ctx = state.ctx, route = state.route;
    const text = route.parts.filter(p => p.agent === name).map(p => p.text).join(' | ');
    const garments = route.garments?.length ? route.garments : ctx.garment ? [ctx.garment] : [];
    const garment = garments[0] ?? null;
    const t = Date.now();
    const spec = specFor(name, garments, ctx.today);
    // Gemini (last fallback) only gets the routed words, with the words the orchestrator gave the customer agent removed.
    const nameWords = route.parts.filter(p => p.agent === 'customer').flatMap(p => p.text.toLowerCase().split(/\s+/)).filter(w => w.length > 2);
    const scrubbed = text.split(/\s+/).filter(w => !nameWords.includes(w.toLowerCase())).join(' ');
    try {
      const r = await callAgent({ keys, models: ROLE_MODELS[name], ...spec, schemaName: name,
        user: JSON.stringify({ text, whole_sentence: ctx.q, garment: garments.length > 1 ? garments : garment, recent_turns: name === 'billing' ? ctx.turns ?? [] : undefined }),
        geminiUser: JSON.stringify({ text: scrubbed, garment }), timeout: 2600, deadline });
      return { out: { [name]: r.out }, trace: [{ agent: name, ms: r.ms, by: r.by, tried: r.tried, text }] };
    } catch (e) {
      return { out: { [name]: null }, trace: [{ agent: name, ms: Date.now() - t, failed: true, tried: e.tried ?? [], text }] };
    }
  };
}

let compiled;
function graph() {
  if (compiled) return compiled;
  const g = new StateGraph(State).addNode('orchestrator', orchestrate);
  for (const a of AGENTS) g.addNode(a, specialist(a));
  g.addEdge(START, 'orchestrator');
  // Route on the parts, not on the small-talk flag: a part with content always reaches its agent (the flag only
  // decides, for a sentence with no parts, whether Naap stays quiet or says she did not catch it).
  g.addConditionalEdges('orchestrator', s => {
    const routed = [...new Set((s.route?.parts ?? []).map(p => p.agent))];
    return routed.length ? routed : END;
  }, [...AGENTS, END]);
  for (const a of AGENTS) g.addEdge(a, END);
  compiled = g.compile();
  return compiled;
}

/** L2 + L3 for one sentence. Never throws: a failed orchestrator returns route null (the phone uses the old engine). */
export async function runAgents(ctx, keys) {
  const deadline = Date.now() + 4800;
  const s = await graph().invoke({ ctx }, { configurable: { keys, deadline } });
  return { route: s.route ?? null, out: s.out ?? {}, trace: s.trace ?? [] };
}

/** L5: Naap's next line from the checker's facts. No names reach it ({name} is filled in on the phone), so Gemini may answer. */
export async function writeReply(facts, lang, lastSaid, keys) {
  // One model at a time down the reply list (a hedged second request was tried on 13 Dec: it cut the reply tail from
  // 2.7 s to 1.3 s but fired on most turns, doubling the reply's token use against Groq's daily limits; the phone
  // already caps the wait at 2.4 s and then speaks the app's own line, so the hedge was taken out).
  const r = await callAgent({ keys, models: ROLE_MODELS.reply, schema: Reply, schemaName: 'reply', system: replyPrompt(lang), user: JSON.stringify({ facts, naap_said_before: lastSaid ?? null }), nameFree: true, timeout: 2200, deadline: Date.now() + 3200, maxTokens: 300 });
  // Some models wrap the answer in JSON inside the string; unwrap it.
  const clean = v => { let t = String(v ?? '').trim(); try { const j = JSON.parse(t); if (j && typeof j === 'object') t = String(j.ack ?? j.question ?? j.say ?? ''); } catch { /* plain text */ } return t; };
  return { ack: clean(r.out.ack), question: clean(r.out.question), trace: { agent: 'conversation', ms: r.ms, by: r.by, tried: r.tried } };
}

/** The conversation record's summary, written when the order is saved. */
/** "Collar kya hota hai?": a tailor asks what a tailoring word means. Text of the question only; one or two simple sentences. */
export async function writeExplain(term, lang, keys) {
  const system = `You explain a tailoring word to an Indian tailor or customer in ${lang === 'en' ? 'simple English' : 'simple, spoken Hindi (Devanagari)'}. The word may be misspelt by speech recognition (for example "plit" = pleat, "cuf" = cuff). Answer in ONE or TWO short sentences, plain words, no lists, no markdown. If it is not a tailoring or clothing word, say you are not sure. Reply as JSON {"answer": "..."}.`;
  const r = await callAgent({ keys, models: ROLE_MODELS.explain, schema: Explain, schemaName: 'explain', system, user: JSON.stringify({ question: term }), timeout: 6000 });
  return { answer: String(r.out.answer ?? '').slice(0, 300), by: r.by };
}

export async function writeSummary(lines, lang, keys) {
  const r = await callAgent({ keys, models: ROLE_MODELS.summary, schema: Summary, schemaName: 'summary', system: summaryPrompt(lang), user: JSON.stringify({ transcript: lines }), timeout: 6000, deadline: Date.now() + 9000 });
  return { points: (r.out.points ?? []).map(String).filter(Boolean).slice(0, 8), by: r.by };
}
