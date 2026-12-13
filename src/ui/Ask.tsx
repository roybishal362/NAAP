// "Naap से पूछें": ask about the book or tell it what happened, by voice or typing.
// Answers are computed on the phone from her own book. A change is shown as a dashed "chalk" proposal and happens only
// when she taps "हाँ, करो"; every change can be undone. The cloud model (if configured) only helps understand the words.
import { useEffect, useRef, useState } from 'react';
import { answer, intentFromModel, understand, type Intent, type Proposal, type Reply } from '../lib/ask.ts';
import { money } from '../lib/billing.ts';
import { changeOrder, type Order } from '../lib/db.ts';
import type { Lang } from '../lib/format.ts';
import { addPayment, setStatus } from '../lib/history.ts';
import { dueReminder, garmentsLine, orderNo, readyMessage, waLink } from '../lib/orders.ts';
import { speak, speechSupported, stopSpeaking, VoiceSession, type ListenState } from '../lib/speech.ts';
import { I } from './Icon.tsx';
import { Money, OrderRow, statusWord, tr, useToast } from './kit.tsx';
import type { AskHint, OrdersFilter, Shop } from './types.ts';
import { nm } from '../lib/names.ts';

interface Turn { id: number; q: string; reply?: Reply; done?: 'yes' | 'no' | 'undone'; voice: boolean }

async function askCloud(q: string, signal: AbortSignal): Promise<unknown | undefined> {
  try {
    const r = await fetch('/api/ai/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ q }), signal });
    if (!r.ok) return undefined;
    return (await r.json())?.intent;
  } catch { return undefined; }
}

export const ASK_EXAMPLES: [string, string][] = [
  ['प्रिया की कुर्ती में क्या तय हुआ?', 'What did Priya choose for her kurti?'],
  ['आज किसकी डिलीवरी है?', 'Who is due today?'], ['कौन लेट है?', 'What is late?'], ['किसका पैसा बाकी है?', 'Who owes money?'],
  ['प्रिया का कितना बाकी है?', 'How much does Priya owe?'], ['प्रिया का ब्लाउज़ तैयार है', "Priya's blouse is ready"], ['प्रिया ने 300 दिए', 'Priya paid 300'],
];

function hintIntent(hint?: AskHint): Intent | undefined {
  if (!hint?.name) return;
  if (hint.intent === 'billing') return { kind: 'balance', name: hint.name };
  if (hint.intent === 'status') return { kind: 'where', name: hint.name };
  if (hint.intent === 'customer') return { kind: 'customer', name: hint.name };
}

export function Ask({ lang, orders, shop, initial, speakInitial, hint, speechLang, onOpen, onCustomer, onFilter }: {
  lang: Lang; orders: Order[]; shop: Shop; initial?: string; speakInitial?: boolean; hint?: AskHint; speechLang?: string;
  onOpen: (o: Order) => void; onCustomer: (id: number) => void; onFilter: (f: OrdersFilter) => void;
}) {
  const t = tr(lang);
  const toast = useToast();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [q, setQ] = useState('');
  const [mic, setMic] = useState<ListenState>('idle');
  const [heard, setHeard] = useState('');
  const session = useRef<VoiceSession | null>(null);
  const ordersRef = useRef(orders);
  useEffect(() => { ordersRef.current = orders; }, [orders]);
  const end = useRef<HTMLDivElement>(null);
  const asked = useRef(false);

  const run = async (text: string, voice = false) => {
    const question = text.trim().slice(0, 300);
    if (!question) return;
    const id = Date.now();
    setTurns((l) => [...l, { id, q: question, voice }]);
    const heard = understand(question, ordersRef.current);
    // The question's own words ("417 wali", "Rajendra Nagar wali") tell two customers of the same name apart.
    let reply = answer('name' in heard ? { ...heard, hint: question } : heard, ordersRef.current, lang);
    // Handed over by the Naap Call front desk, which already understood who and what: no second cloud call needed.
    const known = question === initial ? hintIntent(hint) : undefined;
    if (reply.intent.kind === 'unknown' && known) reply = answer(known, ordersRef.current, lang, new Date(), 'ai');
    if (reply.intent.kind === 'unknown') {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 7000);
      const raw = await askCloud(question, ctrl.signal);
      clearTimeout(timer);
      const intent = raw ? intentFromModel(raw, ordersRef.current) : undefined;
      if (intent && intent.kind !== 'unknown') reply = answer(intent, ordersRef.current, lang, new Date(), 'ai');
    }
    setTurns((l) => l.map((x) => (x.id === id ? { ...x, reply } : x)));
    if (voice) void speak(reply.text, lang).catch(() => {});
  };

  useEffect(() => {
    if (initial && !asked.current) { asked.current = true; void run(initial, speakInitial); }
    return () => { session.current?.stop(); stopSpeaking(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' }); }, [turns]);

  const listen = () => {
    if (session.current) { session.current.stop(); session.current = null; setMic('idle'); return; }
    stopSpeaking();
    const s = new VoiceSession(speechLang ?? (lang === 'hi' ? 'hi-IN' : 'en-IN'), {
      onInterim: setHeard,
      onFinal: (x) => { s.stop(); session.current = null; setHeard(''); setMic('idle'); void run(x, true); },
      onState: (st) => { setMic(st); if (st === 'denied' || st === 'error' || st === 'unsupported') session.current = null; },
    });
    session.current = s;
    s.start();
  };

  const accept = async (turn: Turn, p: Proposal) => {
    const o = p.order, id = o.id!;
    if (p.kind === 'status') {
      const from = o.status;
      await changeOrder(id, (x) => setStatus(x, p.to));
      toast({ text: `${nm(o.customerName, lang)}: ${statusWord(p.to, lang)}`, undo: async () => { await changeOrder(id, (x) => setStatus(x, from)); mark(turn.id, 'undone'); } });
    } else if (p.kind === 'pay') {
      const at = Date.now();
      await changeOrder(id, (x) => addPayment(x, p.amount, at, p.method, t('Naap से पूछें', 'Ask Naap')));
      toast({ text: p.amount > 0 ? t(`${nm(o.customerName, lang)} से ${money(p.amount)} मिले`, `Got ${money(p.amount)} from ${nm(o.customerName, lang)}`) : t(`${money(-p.amount)} वापस`, `${money(-p.amount)} refunded`),
        undo: async () => { await changeOrder(id, (x) => ({ ...x, payments: (x.payments ?? []).filter((y) => y.at !== at), updatedAt: Date.now() })); mark(turn.id, 'undone'); } });
    } else {
      const text = o.status === 'ready' || o.status === 'trial' ? readyMessage(o, shop, lang) : dueReminder(o, shop, lang);
      open(waLink(o.phone, text), '_blank', 'noopener');
      await changeOrder(id, (x) => ({ ...x, sharedAt: Date.now(), updatedAt: Date.now() }));
    }
    mark(turn.id, 'yes');
  };
  const mark = (id: number, done: Turn['done']) => setTurns((l) => l.map((x) => (x.id === id ? { ...x, done } : x)));
  const choose = (turn: Turn, o: Order) => {
    const reply = answer(turn.reply!.intent, ordersRef.current, lang, new Date(), turn.reply!.source, o.id);
    setTurns((l) => l.map((x) => (x.id === turn.id ? { ...x, reply } : x)));
  };

  const live = mic === 'listening' || mic === 'hearing' || mic === 'starting';
  return <div className="main ask-page">
    <div className="pagehead"><div className="titles"><h1>{t('Naap से पूछें', 'Ask Naap')}</h1><p>{t('जवाब आपकी बही से · बदलाव तभी, जब आप हाँ कहें', 'Answers from your book · nothing changes until you say yes')}</p></div></div>
    {!turns.length && <section className="card stack">
      <p className="t-label">{t('ऐसे पूछें या बताएँ:', 'Ask or tell, like:')}</p>
      <div className="fchips wrap">{ASK_EXAMPLES.map(([h, e]) => <button key={h} className="fchip" onClick={() => void run(t(h, e))}>{t(h, e)}</button>)}</div>
    </section>}
    <div className="ask-log" aria-live="polite">
      {turns.map((turn) => <div key={turn.id} className="ask-turn">
        <p className="bubble-me">{turn.voice && <I n="mic" s={16} />} {turn.q}</p>
        {!turn.reply ? <div className="card answer"><span className="t-meta">{t('देख रहे हैं…', 'Looking…')}</span></div> : <div className="card answer">
          <p className="t-body">{turn.reply.text}</p>
          <span className="src"><I n={turn.reply.source === 'ai' ? 'info' : 'lock'} s={16} />{turn.reply.source === 'ai' ? t('सवाल AI ने समझा; जवाब आपकी बही से, इसी फ़ोन पर', 'AI read the question; the answer is from your book, on this phone') : t('आपकी बही से, इसी फ़ोन पर', 'From your book, on this phone')}
            <button className="btn btn-quiet btn-sm" onClick={() => void speak(turn.reply!.text, lang)} aria-label={t('सुनें', 'Listen')}><I n="speaker" s={16} /></button></span>
          {turn.reply.orders && turn.reply.orders.length > 0 && <div className="rows">{turn.reply.orders.map((o) => <OrderRow key={o.id} o={o} lang={lang} onOpen={onOpen} />)}</div>}
          {turn.reply.choose && <div className="rows">{turn.reply.choose.map((o) => <button key={o.id} className="row" onClick={() => choose(turn, o)}>
            <span className="body"><span className="nm">{garmentsLine(o, lang)}</span><span className="sub">{orderNo(o)} · {statusWord(o.status, lang)}</span></span><Money o={o} lang={lang} /></button>)}</div>}
          {turn.reply.proposal && <Proposal p={turn.reply.proposal} lang={lang} done={turn.done} onYes={() => void accept(turn, turn.reply!.proposal!)} onNo={() => mark(turn.id, 'no')} />}
          <div className="hstack wrap">
            {turn.reply.filter && <button className="btn btn-secondary btn-sm" onClick={() => onFilter(turn.reply!.filter!)}>{t('सब देखें', 'See all')}<I n="chev-r" s={16} /></button>}
            {turn.reply.customerId !== undefined && <button className="btn btn-secondary btn-sm" onClick={() => onCustomer(turn.reply!.customerId!)}><I n="person" s={16} />{t('ग्राहक खोलें', 'Open customer')}</button>}
          </div>
        </div>}
      </div>)}
      <div ref={end} />
    </div>
    <form className="ask ask-dock" onSubmit={(e) => { e.preventDefault(); void run(q); setQ(''); }}>
      <I n="search" s={20} />
      <label className="sr" htmlFor="ask-q">{t('पूछें', 'Ask')}</label>
      <input id="ask-q" value={live ? heard || t('सुन रहे हैं…', 'Listening…') : q} readOnly={live} onChange={(e) => setQ(e.target.value)} maxLength={300} autoComplete="off"
        placeholder={t('पूछें या बताएँ…', 'Ask or tell…')} />
      {speechSupported() && <button type="button" className={'ask-mic' + (live ? ' live' : '')} onClick={listen} aria-label={live ? t('रोकें', 'Stop') : t('बोलकर पूछें', 'Ask by voice')}><I n={live ? 'close' : 'mic'} s={20} /></button>}
      {!live && q.trim() && <button type="submit" className="btn btn-primary btn-sm">{t('पूछें', 'Ask')}</button>}
    </form>
    {mic === 'denied' && <p className="t-meta">{t('माइक की इजाज़त नहीं मिली। लिखकर पूछें।', 'Microphone not allowed. Type instead.')}</p>}
  </div>;
}

function Proposal({ p, lang, done, onYes, onNo }: { p: Proposal; lang: Lang; done?: Turn['done']; onYes: () => void; onNo: () => void }) {
  const t = tr(lang);
  const what = p.kind === 'status' ? <><b>{nm(p.order.customerName, lang)}</b> · {garmentsLine(p.order, lang)}: {statusWord(p.order.status, lang)} <I n="arrow-r" s={16} /> <b>{statusWord(p.to, lang)}</b></>
    : p.kind === 'pay' ? <><b>{nm(p.order.customerName, lang)}</b> · {orderNo(p.order)}: {p.amount > 0 ? t(`${money(p.amount)} मिले`, `received ${money(p.amount)}`) : t(`${money(-p.amount)} वापस`, `refund ${money(-p.amount)}`)}{p.method && ` · ${p.method === 'upi' ? 'UPI' : t('नकद', 'cash')}`}</>
    : <><b>{nm(p.order.customerName, lang)}</b> · {t('WhatsApp पर संदेश', 'WhatsApp message')}</>;
  if (done === 'yes') return <p className="chip chip-ok"><I n="check" s={16} />{t('हो गया', 'Done')}</p>;
  if (done === 'undone') return <p className="chip"><I n="undo" s={16} />{t('वापस ले लिया', 'Undone')}</p>;
  if (done === 'no') return <p className="chip">{t('छोड़ दिया', 'Left as it was')}</p>;
  return <div className="proposal">
    <div className="ph"><I n="check-q" s={18} />{t('प्रस्ताव · आप हाँ कहें तभी होगा', 'Proposal · happens only if you say yes')}</div>
    <div className="pb"><p>{what}</p></div>
    <div className="pa"><button className="btn btn-secondary" onClick={onNo}>{t('रहने दो', 'Leave it')}</button>
      <button className="btn btn-primary" onClick={onYes}>{p.kind === 'remind' ? <><I n="wa" s={20} />{t('WhatsApp खोलो', 'Open WhatsApp')}</> : <><I n="check" s={20} />{t('हाँ, करो', 'Yes, do it')}</>}</button></div>
  </div>;
}
