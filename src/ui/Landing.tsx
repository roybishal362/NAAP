import { useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { useSettings } from '../app/settings.ts';
import { GarmentFigure } from '../app/GarmentFigure.tsx';
import { FIGURE_GARMENTS } from '../lib/garments.ts';
import { fieldLabel, garmentLabel, type Lang } from '../lib/format.ts';
import { nm } from '../lib/names.ts';
import { HERO_LINE, sayNumber, saySep, spokenSteps } from '../lib/sampleFits.ts';
import type { FieldKey } from '../lib/vocab.ts';
import { Logo } from './logo.tsx';
import { I, IconSprite } from './Icon.tsx';
import './landing.css';

const examples = ['kurti','blouse','shirt','pant','sherwani'];
const ALL = 99;          // "every measurement has landed"
const STEP_MS = 820;     // one spoken measurement landing on the drawing
const calm = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const Wave = () => <span className="lp-wave" aria-hidden="true"><i/><i/><i/><i/><i/></span>;

/** Sections rise into place as they scroll in. Only when the visitor allows motion: otherwise, and without
 *  IntersectionObserver, everything is simply there. */
function useReveal(root: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const el = root.current;
    if (!el || calm() || !('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver((seen) => seen.forEach((e) => {
      if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
    }), { rootMargin: '0px 0px -6% 0px', threshold: 0.12 });
    // Whatever is already on screen stays as it is (no flash); only what is still below the fold waits to rise in.
    el.querySelectorAll('.lp-reveal').forEach((r) => { if (r.getBoundingClientRect().top < innerHeight * 0.94) r.classList.add('in'); else io.observe(r); });
    el.classList.add('lp-motion');
    return () => io.disconnect();
  }, [root]);
}

/** The sample fitting plays once the sheet is in view: each spoken measurement lands on the drawing in turn. */
function useSpokenFit(sheet: RefObject<HTMLElement | null>, total: number) {
  const [shown, setShown] = useState(() => (calm() ? ALL : 0));
  const [playing, setPlaying] = useState(false);
  const play = () => { if (calm()) { setShown(ALL); return; } setShown(0); setPlaying(true); };
  useEffect(() => {
    const el = sheet.current;
    if (!el || calm()) return;
    if (!('IntersectionObserver' in window)) { const id = setTimeout(() => setPlaying(true), 600); return () => clearTimeout(id); }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setPlaying(true); io.disconnect(); } }, { threshold: 0.45 });
    io.observe(el);
    return () => io.disconnect();
  }, [sheet]);
  useEffect(() => {
    if (!playing) return;
    // The last number keeps its highlight for one beat, then the sheet settles.
    const timer = setTimeout(() => { if (shown >= total) { setPlaying(false); setShown(ALL); } else setShown(shown + 1); }, shown === 0 ? 450 : STEP_MS);
    return () => clearTimeout(timer);
  }, [playing, shown, total]);
  const stop = () => { setPlaying(false); setShown(ALL); };
  return { landed: Math.min(shown, total), playing, play, stop };
}

function MiniDue({ lang }: { lang: Lang }) {
  const t = (h: string, e: string) => lang === 'hi' ? h : e;
  const rows: [string, string, string, string][] = [
    ['Babita Devi', '2 ' + garmentLabel('blouse', lang) + (lang === 'en' ? 's' : ''), t('2 दिन लेट', '2 d late'), 'late'],
    ['Mousumi Das', garmentLabel('blouse', lang), t('तैयार', 'Ready'), 'ok'],
    ['Pooja Singh', garmentLabel('kurti', lang) + ' + ' + garmentLabel('salwar', lang), t('कल', 'Tomorrow'), ''],
  ];
  return <ul className="lp-mini lp-mini-due" aria-label={t('नमूना: आज का काम', 'Sample: today’s work')}>{rows.map(([who, what, when, tone]) =>
    <li key={who}><b>{nm(who, lang)}</b><span>{what}</span><em className={tone}>{when}</em></li>)}</ul>;
}

function MiniFit({ lang }: { lang: Lang }) {
  const t = (h: string, e: string) => lang === 'hi' ? h : e;
  const cells: [FieldKey, number][] = [['waist', 28.5], ['sleeve_length', 8], ['neck_back', 9]];
  return <div className="lp-mini lp-mini-fit" aria-label={t('नमूना: पिछली फिटिंग', 'Sample: last fitting')}>
    <p className="lp-mini-h"><b>{garmentLabel('blouse', lang)}</b><em className="ok">{t('फ़िट सही · 17 नवं', 'Fitted well · 17 Nov')}</em></p>
    <dl>{cells.map(([k, v]) => <div key={k}><dt>{fieldLabel(k, lang)}</dt><dd>{sayNumber(v)}″</dd></div>)}</dl>
    <p className="lp-mini-note"><I n="check" s={16}/>{t('पीछे गहरा गला, डोरी के साथ', 'Deep back neck, with dori')}</p>
  </div>;
}

function MiniMoney({ lang }: { lang: Lang }) {
  const t = (h: string, e: string) => lang === 'hi' ? h : e;
  return <dl className="lp-mini lp-mini-money" aria-label={t('नमूना: हिसाब', 'Sample: the bill')}>
    <div><dt>{t('सिलाई', 'Stitching')}</dt><dd>₹850</dd></div>
    <div><dt>{t('पेशगी · 2 दिसं', 'Advance · 2 Dec')}</dt><dd className="ok">− ₹400</dd></div>
    <div className="due"><dt>{t('बाकी', 'Balance due')}</dt><dd>₹450</dd></div>
  </dl>;
}

export function Landing() {
  const [settings,set] = useSettings();
  const lang = settings.lang;
  const hi = lang === 'hi';
  const t = (h: string,e: string) => hi ? h : e;
  const root = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLElement>(null);
  const [garment, setGarment] = useState('kurti');
  const [field, setField] = useState<FieldKey>();
  const [all, setAll] = useState(false);
  const steps = spokenSteps(garment, hi ? 'deva' : 'latin');
  const { landed, playing, play, stop } = useSpokenFit(sheet, steps.length);
  const sample = '/app?sample&lang='+lang;
  const values = Object.fromEntries(steps.slice(0, landed).map((s) => [s.field, s.value]));
  const latest = landed > 0 ? steps[landed - 1].field : undefined;
  const active = playing ? latest : steps.some((s) => s.field === field) ? field : latest;
  const choose = (g: string) => { setGarment(g); setField(undefined); play(); };
  useReveal(root);
  useEffect(() => {
    document.title = hi ? 'Naap · दर्ज़ी की नाप-बही' : 'Naap · The tailor’s measurement book';
    document.documentElement.lang = lang;
  },[hi,lang]);
  return <div className="lp" lang={lang} ref={root}>
    <IconSprite/>
    <a className="lp-skip" href="#main">{t('मुख्य सामग्री पर जाएँ','Skip to content')}</a>
    <header className="lp-head"><div className="lp-wrap lp-bar">
      <a href="/" aria-label="Naap"><Logo size={35} word/></a>
      <nav aria-label={t('पेज','Page')}><a href="#how">{t('फिटिंग','The fitting')}</a><a href="#features">{t('दुकान','The shop')}</a><a href="#trust">{t('गोपनीयता','Privacy')}</a></nav>
      <div className="lp-lang" role="group" aria-label="भाषा / Language">{(['hi','en'] as const).map(l=><button key={l} aria-pressed={l===lang} onClick={()=>set({lang:l,...(!settings.onboarded && {speechLang:l==='hi'?'hi-IN':'en-IN'})})}>{l==='hi'?'हिं':'EN'}</button>)}</div>
      <a className="lp-top-action" href="/app">{t('मेरी बही खोलें','Open my book')} <I n="chev-r" s={16}/></a>
    </div></header>
    <main id="main">
      <section className="lp-wrap lp-hero">
        <div className="lp-intro">
          <h1>{t('दर्ज़ी की नाप-बही।','The tailor’s measurement book.')}</h1>
          <p className="lp-lead">{t('नाप अपने शब्दों में बोलिए। Naap हर नंबर सही कपड़े पर लिखता है, ग्राहक की पसंद याद रखता है और कारीगर को हर कपड़े की अलग पर्ची देता है।','Say the measurements in your own words. Naap writes each one on the right garment, remembers what the customer chose and gives the cutter a sheet for each garment.')}</p>
          <p className="lp-say"><Wave/><q>{HERO_LINE[lang]}</q><I n="arrow-r" s={16}/><span>{fieldLabel('chest', lang)} <b>36″</b> · {fieldLabel('waist', lang)} <b>32″</b></span></p>
          <div className="lp-actions"><a className="lp-primary" href={sample}>{t('नमूना दुकान आज़माइए','Try the sample shop')} <I n="chev-r" s={18}/></a><a className="lp-text-link" href="/app">{t('मेरी बही शुरू करें','Start my book')}</a></div>
        </div>
        <figure className="lp-emblem"><img src="/brand/emblem.webp" alt={t('Naap का चिह्न, नाप के निशान और आवाज़ की लहर के साथ','Naap monogram with a voice waveform and measuring scale')} width="660" height="735" fetchPriority="high"/></figure>
      </section>
      <section id="how" className="lp-rule lp-section"><div className="lp-wrap lp-fitting">
        <div className="lp-reveal"><h2>{t('जैसे हमेशा बोलते हैं, वैसे ही बोलिए।','Say it the way you always do.')}</h2>
          <p>{t('हर नंबर तस्वीर पर वहीं जाता है जहाँ नाप लिया जाता है, चाहें तो दो-दो एक साथ। आपके अपने शब्द भी चलते हैं: सेटिंग में जोड़ दीजिए।','Each number lands where it is measured, two at a time if you like. Your own words work too: add them in Settings.')}</p>
          <div className="lp-options" role="group" aria-label={t('कपड़ा','Garment')}>{(all?FIGURE_GARMENTS:examples).map(g=><button key={g} aria-pressed={g===garment} onClick={()=>choose(g)}>{garmentLabel(g,lang)}</button>)}</div>
          <button className="lp-text-link lp-expand" aria-expanded={all} onClick={()=>{setAll(!all);if(all && !examples.includes(garment))choose('kurti');}}>{all?t('कम कपड़े दिखाएँ','Show fewer garments'):t('सभी कपड़े देखें','See all garments')}</button>
        </div>
        <figure className="lp-sheet lp-reveal" ref={sheet} style={{'--i':1} as CSSProperties}>
          <figcaption><strong>{garmentLabel(garment,lang)}</strong><span>{t('नमूना फिटिंग · इंच','Sample fitting · inches')}</span>
            <button className="lp-replay" onClick={play} disabled={playing}><I n="play" s={16}/>{t('फिर से','Play again')}</button></figcaption>
          <p className="lp-heard" data-live={playing ? '' : undefined}><Wave/>
            <span className="lp-said"><span className="lp-sr">{t('दर्ज़ी बोलता है: ','The tailor says: ')}</span>{steps.map((s, i) =>
              <span key={s.field} className={i < landed ? (playing && i === landed - 1 ? 'now' : 'done') : 'next'}><mark>{s.word} {sayNumber(s.value)}</mark>{saySep(steps, i)}</span>)}</span></p>
          <div className="lp-drawing" key={garment}><GarmentFigure garment={garment} values={values} active={active} lang={lang} sleeve="elbow" onPick={k=>{if(k in values){stop();setField(k);}}}/></div>
          <div className="lp-measures" role="group" aria-label={t('नाप','Measurements')}>{steps.map((s, i)=><button key={s.field} disabled={i >= landed} aria-pressed={s.field===active} onClick={()=>{stop();setField(s.field);}}>{fieldLabel(s.field,lang)} <b>{i < landed ? sayNumber(s.value)+'″' : '—'}</b></button>)}</div>
        </figure>
      </div></section>
      <section id="features" className="lp-wrap lp-section"><h2 className="lp-reveal">{t('फिटिंग के बाद का काम।','After the fitting.')}</h2>
        <div className="lp-jobs">{([
          ['किसकी डिलीवरी है?','Who is due today?','दुकान खोलते ही तैयार, लेट और आज देने वाले ऑर्डर देखें।','See overdue work, today’s deliveries and orders ready for pickup.','orders', MiniDue],
          ['पिछली बार क्या सिला था?','What did they choose?','ग्राहक की बही में कपड़े के हिसाब से पुराने नाप और पसंद देखें।','Open a customer’s history to see the last fit and agreed details for that garment.','customers', MiniFit],
          ['कितना बाकी है?','What is still owed?','पेशगी, भुगतान और बाकी रकम एक साथ देखें।','See the advance, payments and outstanding balance alongside the order.','money', MiniMoney]
        ] as const).map(([hh,he,dh,de,path,Mini],i)=><article key={path} className="lp-reveal" style={{'--i':i} as CSSProperties}><h3>{t(hh,he)}</h3><p>{t(dh,de)}</p><Mini lang={lang}/><a className="lp-text-link" href={'/app/'+path+'?sample&lang='+lang}>{t('नमूना देखें','View in sample shop')} <I n="chev-r" s={16}/></a></article>)}</div>
        <a className="lp-org lp-reveal" href={'/app/preview?sample&section=branches&lang='+lang}>{t('बड़ी दुकानों के लिए शाखा और यूनिफ़ॉर्म का नमूना देखें','Explore the branch and uniform-work preview')} <I n="chev-r" s={16}/></a>
      </section>
      <section id="trust" className="lp-rule lp-section lp-privacy"><div className="lp-wrap"><h2 className="lp-reveal">{t('बही आपके पास।','Your shop keeps its book.')}</h2><div className="lp-reveal" style={{'--i':1} as CSSProperties}><p>{t('ग्राहक और ऑर्डर इस डिवाइस पर रहते हैं। ऑफ़लाइन भी नाप लिखें और सेटिंग से बैकअप लें। क्लाउड आवाज़ चुनने पर ऑडियो प्रोसेसिंग के लिए भेजा जाता है।','Customer and order records stay on this device. Enter measurements offline and export a backup from Settings. Cloud voice sends audio for processing when selected.')}</p><a className="lp-primary" href="/app">{t('मेरी बही खोलें','Open my book')} <I n="chev-r" s={16}/></a></div></div></section>
    </main>
    <footer className="lp-wrap lp-foot"><Logo size={28} word/><a href={sample}>{t('नमूना दुकान','Sample shop')}</a><a href="/app">{t('मेरी बही','My book')}</a></footer>
  </div>;
}
