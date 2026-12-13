// The shop's rate card: stitching prices per garment, blouse extras and how many orders the shop finishes in a day.
// Naap quotes a new order from this card when the tailor has not said a price, and warns when a delivery day is full.
// Every change is saved at once with its date; orders already booked keep the price they were booked at.
import { useState, type KeyboardEvent } from 'react';
import { addGarment, DEFAULT_RATES, readRates, resetRates, saveRates, setRate, type RateCard, type RateKey } from '../agents/rateCard.ts';
import { money } from '../lib/billing.ts';
import { garmentLabel, type Lang } from '../lib/format.ts';
import { GARMENTS } from '../lib/vocab.ts';
import { I } from './Icon.tsx';
import { relTime, tr, useToast } from './kit.tsx';

const EXTRA: Record<string, [string, string]> = {
  blouseDesigned: ['डिज़ाइन वाला ब्लाउज़ (प्रिंसेस कट या डिज़ाइन वाला गला)', 'Designed blouse (princess cut or a designed neck)'],
  blousePlain: ['सादा ब्लाउज़', 'Plain blouse'],
  latkanEach: ['एक लटकन', 'One latkan'],
  cupsFromShop: ['कप, दुकान से (ग्राहक लाए तो मुफ़्त)', 'Cups from the shop (free if she brings her own)'],
  'capacity.normal': ['आम दिन', 'Normal day'],
  'capacity.season': ['त्योहार / शादी का मौसम', 'Festival / wedding season'],
  'capacity.max': ['सबसे ज़्यादा, किसी भी दिन', 'The most, on any day'],
};

const monthDay = (md: string, lang: Lang) => new Date(`2026-${md}T12:00:00`).toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'short' });

/** A number field that saves when the tailor leaves it or presses Enter. */
function RateInput({ value, label, onSave, unit = '₹' }: { value: number; label: string; onSave: (n: number) => void; unit?: string }) {
  const [text, setText] = useState(String(value));
  const [was, setWas] = useState(value);
  if (was !== value) { setWas(value); setText(String(value)); }   // the card changed (undo, reset): show the new number
  const commit = () => {
    const n = Number(text.replace(/[^\d.]/g, ''));
    if (text.trim() === '' || !Number.isFinite(n)) { setText(String(value)); return; }
    if (Math.round(n) !== value) onSave(n); else setText(String(value));
  };
  return <label className="rate-input"><span className="sr">{label}</span>{unit === '₹' && <span aria-hidden="true">₹</span>}
    <input inputMode="numeric" value={text} onChange={e => setText(e.target.value.replace(/[^\d]/g, '').slice(0, 6))} onBlur={commit}
      onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => { if (e.key === 'Enter') e.currentTarget.blur(); }} /></label>;
}

export function RateCardPage({ lang, onBack }: { lang: Lang; onBack?: () => void }) {
  const t = tr(lang), hi = lang === 'hi';
  const toast = useToast();
  const [card, setCard] = useState<RateCard>(() => readRates());
  const [adding, setAdding] = useState('');
  const label = (key: RateKey) => EXTRA[key] ? EXTRA[key][hi ? 0 : 1] : garmentLabel(key, lang);
  const show = (key: RateKey, n: number) => key.startsWith('capacity.') ? t(`${n} ऑर्डर`, `${n} orders`) : money(n);
  const keep = (next: RateCard) => { saveRates(next); setCard(next); };
  const change = (key: RateKey, n: number) => {
    const before = card, next = setRate(card, key, n);
    if (next === card) return;
    keep(next);
    const c = next.changes![next.changes!.length - 1];
    toast({ text: `${label(key)}: ${show(key, c.from)} → ${show(key, c.to)}`, undo: () => keep(before) });
  };
  const row = (key: RateKey, value: number, unit?: string) => <li key={key} className="rate-row">
    <span className="rate-name">{label(key)}{card.examples.includes(key) && <span className="chip chip-sample">{t('उदाहरण', 'Example')}</span>}</span>
    <RateInput value={value} label={label(key)} unit={unit} onSave={n => change(key, n)} /></li>;
  const garments = Object.keys(card.garments).filter(k => k !== 'blouse');
  const missing = GARMENTS.filter(g => !(g.key in card.garments));
  const recent = (card.changes ?? []).slice(-12).reverse();
  const examples = card.examples.filter(k => k in card.garments).length;

  return <div className="main">
    {onBack && <div className="hstack noprint"><button className="backlink" onClick={onBack}><I n="chev-l" s={20} />{t('वापस', 'Back')}</button></div>}
    <div className="pagehead">
      <div className="titles"><h1>{t('रेट कार्ड', 'Rate card')}</h1>
        <p>{t('नए ऑर्डर का दाम इसी से बनता है। बदलते ही सेव हो जाता है। पहले से लिए ऑर्डर का दाम नहीं बदलता।', 'New orders are priced from this card. A change saves at once. Orders already booked keep their price.')}</p></div></div>
    {examples > 0 && <p className="card card-pad t-meta" style={{ marginBottom: 16 }}>{t(`${examples} दाम अभी "उदाहरण" हैं। अपनी दुकान का दाम लिखते ही वह आपका हो जाता है।`, `${examples} prices are still "examples". Type your shop's price and it becomes yours.`)}</p>}
    <div className="grid2">
      <div className="stack">
        <section className="card card-pad stack">
          <h2 className="t-section"><I n="tape" s={20} /> {t('ब्लाउज़', 'Blouse')}</h2>
          <ul className="rate-list">{(['blouseDesigned', 'blousePlain', 'latkanEach', 'cupsFromShop'] as const).map(k => row(k, card[k]))}</ul>
        </section>
        <section className="card card-pad stack">
          <h2 className="t-section"><I n="calendar" s={20} /> {t('एक दिन में कितने ऑर्डर', 'Orders finished in a day')}</h2>
          <p className="t-meta">{t('डिलीवरी की तारीख चुनते समय Naap यही देखकर बताता है कि दिन भरा है या खाली।', 'When a delivery date is picked, Naap uses this to say whether the day is free or full.')}</p>
          <ul className="rate-list">{(['normal', 'season', 'max'] as const).map(k => row('capacity.' + k, card.capacity[k], 'n'))}</ul>
          <p className="t-meta">{t('मौसम: ', 'Seasons: ')}{card.seasons.map(s => `${s.label} (${monthDay(s.from, lang)} – ${monthDay(s.to, lang)})`).join(' · ')}</p>
        </section>
        <section className="card card-pad stack">
          <h2 className="t-section"><I n="history" s={20} /> {t('दाम कब बदले', 'Price changes')}</h2>
          {recent.length ? <ol className="rate-changes">{recent.map((c, i) => <li key={i}><b>{label(c.key)}</b> <span className="delta"><s>{show(c.key, c.from)}</s> → {show(c.key, c.to)}</span> <span className="t-meta">{relTime(c.at, lang)}</span></li>)}</ol>
            : <p className="t-meta">{t('अभी तक कोई दाम नहीं बदला।', 'No price changed yet.')}</p>}
        </section>
      </div>
      <section className="card card-pad stack">
        <h2 className="t-section"><I n="rupee" s={20} /> {t('सिलाई का दाम (एक पीस)', 'Stitching price (one piece)')}</h2>
        <ul className="rate-list">{garments.map(k => row(k, card.garments[k]))}</ul>
        {missing.length > 0 && <div className="hstack">
          <label className="field" style={{ flex: 1 }}>{t('और कपड़ा जोड़ें', 'Add a garment')}
            <select value={adding} onChange={e => setAdding(e.target.value)}><option value="">{t('चुनें', 'Choose')}</option>
              {missing.map(g => <option key={g.key} value={g.key}>{hi ? g.hi : g.en}</option>)}</select></label>
          <button className="btn btn-secondary" disabled={!adding} onClick={() => { keep(addGarment(card, adding, 0)); setAdding(''); }}><I n="plus" s={18} />{t('जोड़ें', 'Add')}</button>
        </div>}
        <button className="btn btn-quiet" onClick={() => {
          if (!confirm(t('शुरू वाले दाम वापस लाएँ? आपके बदले हुए दाम हट जाएँगे।', 'Go back to the starting prices? Your changed prices are removed.'))) return;
          const before = card; resetRates(); setCard(DEFAULT_RATES);
          toast({ text: t('शुरू वाले दाम वापस आए', 'Starting prices are back'), undo: () => keep(before) });
        }}><I n="undo" s={18} />{t('शुरू वाले दाम वापस लाएँ', 'Back to the starting prices')}</button>
      </section>
    </div>
  </div>;
}
