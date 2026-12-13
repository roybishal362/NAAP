import { designWithPhoto } from './lib/photos.ts';
// Naap app shell (Direction "Ink & Tape").
// Phone < 600: bottom bar आज · ऑर्डर · [फिटिंग] · ग्राहक · और.  Tablet 600–1199: 88 px rail.  Laptop ≥ 1200: sidebar + top bar with the omnibox.
// Screens are history entries, so Android's back button walks back through them instead of leaving the app.
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Onboarding } from './ui/Onboarding.tsx';
import { saveBackup, SettingsPage, snapshot } from './ui/SettingsPage.tsx';
import { RateCardPage } from './ui/RateCardPage.tsx';
import { Catalogue, DesignGallery } from './app/Catalogue.tsx';
import { addDesign } from './lib/catalogue.ts';
import { emptyDraft, type Draft } from './lib/draft.ts';
import { SAMPLE_SHOP, useSettings, type Settings } from './app/settings.ts';
import { db, type Order } from './lib/db.ts';
import { sampleShop, scriptedDemo } from './lib/workspace.ts';
import { matchNames } from './lib/translit.ts';
import { shopDay } from './lib/orders.ts';
import { IconSprite, I, type IconName } from './ui/Icon.tsx';
import { Toasts, tr, useToast } from './ui/kit.tsx';
import { Today } from './ui/Today.tsx';
import { Logo } from './ui/logo.tsx';
import { Orders } from './ui/Orders.tsx';
import { OrderDetail } from './ui/OrderDetail.tsx';
import { CustomerPage, Customers } from './ui/Customers.tsx';
import { MoneyScreen } from './ui/Money.tsx';
import { Ask } from './ui/Ask.tsx';
import type { Screen, Shop } from './ui/types.ts';
import type { Lang } from './lib/format.ts';
import './ui/naap.css';
import './ui/luxe.css';
import { localDay } from './lib/schedule.ts';
import { fromUrl, toUrl } from './lib/routes.ts';
import { nm } from './lib/names.ts';

// Demo script: a returning customer, a misheard number caught by Naap Check, fillers cleaned, read-back, save.
export const DEMO = [
  'Priya, blouse',
  'chest 38, kamar 28',
  'nahi, chest 34',
  'haan likh do',
  'umm kandha saade 14, matlab lambai 15, baju 11',
  'haan',
  'gala aage 7, gala peeche 9',
  'theek hai',
  'Friday delivery, silai 800, 200 advance',
  'ho gaya',
  'haan theek hai',
];

function useMedia(q: string) {
  const [m, setM] = useState(() => matchMedia(q).matches);
  useEffect(() => { const mq = matchMedia(q); const on = () => setM(mq.matches); mq.addEventListener('change', on); return () => mq.removeEventListener('change', on); }, [q]);
  return m;
}

const OrderScreen=lazy(()=>import('./app/OrderScreen.tsx'));
const Preview = lazy(() => import('./ui/Preview.tsx').then(m => ({ default: m.Preview })));
const demoEntry = scriptedDemo && ['/app', '/app/', '/app/fitting'].includes(location.pathname);

export default function App() {
  const [s, set] = useSettings();
  // The UPI QR card can take the shop's UPI ID on the spot; keep it with the shop's settings.
  useEffect(() => { const on = (e: Event) => { const v = (e as CustomEvent<string>).detail; if (typeof v === 'string') set({ upiId: v }); }; window.addEventListener('naap:upi', on); return () => window.removeEventListener('naap:upi', on); }, [set]);
  const lang = s.lang;
  // Browsers only let a page speak after a tap, so the demo link waits for one (otherwise Naap's voice is muted).
  const [tapped, setTapped] = useState(!demoEntry);
  const [ready, setReady] = useState(!sampleShop);
  const [failed, setFailed] = useState(false);
  useEffect(() => { document.documentElement.lang = lang; document.title = lang === 'hi' ? 'नाप · दर्ज़ी की बही' : 'Naap · The tailor’s book'; }, [lang]);
  useEffect(() => {
    if (!sampleShop || !tapped) return;
    import('./app/sampleData.ts').then(m => m.seedSampleShop(lang)).then(() => setReady(true)).catch(() => setFailed(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tapped]);

  // In the sample shop a language switch re-labels the shop (names, addresses, catalogue); the visitor's own changes stay.
  const lastLang = useRef(lang);
  useEffect(() => {
    if (!sampleShop || !ready || lastLang.current === lang) return;
    lastLang.current = lang;
    const shopFor = SAMPLE_SHOP[lang];
    set({ shopName: shopFor.shopName, tailorName: shopFor.tailorName, shopAddress: shopFor.shopAddress });
    void import('./app/sampleData.ts').then(m => m.relocalizeSample(lang)).catch(() => setFailed(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang, ready]);

  let body: ReactNode;
  if (failed) body = <div className="main"><p className="empty card">{tr(lang)('नमूना दुकान खुल नहीं पाई।', 'The sample shop could not be opened.')}</p>
    <button className="btn btn-primary" onClick={() => location.reload()}>{tr(lang)('फिर कोशिश करें', 'Try again')}</button></div>;
  else if (!tapped) body = <><div className="sample-band"><I n="eye" s={18} /><span>{tr(lang)('नमूना दुकान · आपकी बही अलग रहती है', 'Sample shop · your book stays separate')}</span><a className="band-back" href="/app"><I n="chev-l" s={16} />{tr(lang)('अपनी बही पर लौटें', 'Back to my book')}</a></div><main className="demo-gate"><button type="button" data-start-demo className="btn btn-primary btn-lg" onClick={() => setTapped(true)}>
    <I n="play" s={24} /><span><b>डेमो शुरू करें</b><small>Start the demo · sound on</small></span></button></main></>;
  else if (!ready) body = <div className="main" aria-busy="true" />;
  else if (!s.onboarded) body = <Onboarding s={s} set={set} />;
  else body = <Shell s={s} set={set} />;
  return <div className="nx" lang={lang}><IconSprite /><Toasts lang={lang}>{body}</Toasts></div>;
}

const HOME: Screen = { name: 'today' };
function initialScreen(): Screen {
  if (demoEntry) return { name: 'fitting', demo: DEMO, key: 1 };
  if (['/app', '/app/', '/app/fitting'].includes(location.pathname) && new URLSearchParams(location.search).get('view') === 'voice') return { name: 'fitting', key: 1 };
  const fromAddress = fromUrl(location.pathname, location.search);
  // A refreshed fitting cannot restore its draft from the address; the unsaved-order recovery offers it back instead.
  return fromAddress ?? HOME;
}

function Shell({ s, set }: { s: Settings; set: (p: Partial<Settings>) => void }) {
  const lang = s.lang, t = tr(lang);
  const wide = useMedia('(min-width: 1200px)');
  const tablet = useMedia('(min-width: 600px) and (max-width: 1199px)');
  const orders = useLiveQuery(() => db.orders.toArray(), []);
  const toast = useToast();
  const [screen, setScreen] = useState<Screen>(() => { const sc = initialScreen(); history.replaceState({ naap: sc }, '', toUrl(sc)); return sc; });
  useEffect(() => {
    const on = (e: PopStateEvent) => setScreen((e.state?.naap as Screen | undefined) ?? fromUrl(location.pathname, location.search) ?? HOME);
    addEventListener('popstate', on); return () => removeEventListener('popstate', on);
  }, []);
  const go = useCallback((sc: Screen, replace = false) => {
    // A fitting holds a live draft, so it is never kept in history as something "back" could reopen half-done.
    if (replace) history.replaceState({ naap: sc }, '', toUrl(sc)); else history.pushState({ naap: sc }, '', toUrl(sc));
    setScreen(sc); scrollTo(0, 0);
  }, []);
  const shop: Shop = { shopName: nm(s.shopName || 'Naap', lang), tailorName: s.tailorName ? nm(s.tailorName, lang) : undefined, shopPhone: s.shopPhone, shopAddress: s.shopAddress, upiId: s.upiId, brand: s.brand };
  const fitting = (initial?: Draft, opts: { demo?: string[]; mic?: boolean } = {}) => {
    go({name:'fitting',initial,demo:opts.demo,key:Date.now(),autoStart:opts.mic});
  };
  const openOrder = (o: Order | number) => go({ name: 'order', id: typeof o === 'number' ? o : o.id! });
  const lookup = async (name: string) => {
    const all = await db.customers.toArray();
    const [best, second] = matchNames(name, all);
    if (best && best.score >= 0.8 && (!second || best.score > second.score)) go({ name: 'customer', id: best.item.id! });
    else go({ name: 'customers', query: name });
  };
  const switchLang = (l: Lang) => set({ lang: l });

  const band = sampleShop && <div className="sample-band"><I n="eye" s={18} /><span>{t('नमूना दुकान · आपकी बही अलग रहती है', 'Sample shop · your book stays separate')}</span><a className="band-back" href="/app"><I n="chev-l" s={16} />{t('अपनी बही पर लौटें', 'Back to my book')}</a></div>;
  if (screen.name === 'fitting') return <>{band}<main className="order-workspace">
    <Suspense fallback={<p className="main" role="status">{t('फिटिंग खुल रही है…','Opening fitting…')}</p>}>
    <OrderScreen requestMic={screen.autoStart} micDevice={s.micDevice} onDeviceChange={(micDevice) => set({ micDevice })} preferredEngine={s.voiceEngine ?? 'groq'} onEngineChange={(voiceEngine) => set({ voiceEngine })}
      onSpeechLang={(speechLang) => set({ speechLang })} key={screen.key} lang={lang} studio={s} speechLang={s.speechLang} initial={screen.initial} demo={screen.demo}
      onSaved={(o) => { go({ name: 'order', id: o.id! }, true); toast({ text: t(`${nm(o.customerName, lang)} का ऑर्डर ${'NP-' + String(o.id).padStart(4, '0')} सेव हो गया`, `Saved ${o.customerName}'s order NP-${String(o.id).padStart(4, '0')}`) }); }}
      onBack={() => (history.state?.naap?.name === 'fitting' && history.length > 1 ? history.back() : go(HOME, true))} onLookup={lookup}
      onAsk={(q, hint) => go({ name: 'ask', q, voice: true, hint }, true)} /></Suspense></main></>;
  if (screen.name === 'showroom') return <main className="main wide showroom"><div className="pagehead"><div className="titles"><h1>{shop.shopName}</h1><p>{t('डिज़ाइन देखें', 'Designs')}</p></div>
    <button className="btn btn-secondary" onClick={() => history.back()}>{t('दिखाना बंद करें', 'End view')}</button></div><DesignGallery lang={lang} customerView /></main>;

  if (!orders) return <div className="main" aria-busy="true" />;
  const day = shopDay(orders);
  // Weekly nudge, only once there is something worth losing and never in the sample shop.
  const backupDue = !sampleShop && orders.length >= 3 && (!s.lastBackupAt || Date.now() - s.lastBackupAt > 7 * 864e5);
  const repeat = (d: Draft) => fitting(d);

  let body: ReactNode;
  switch (screen.name) {
    case 'orders': body = <Orders key={screen.filter ?? 'open'} orders={orders} lang={lang} shop={shop} wide={wide} tablet={tablet} initialFilter={screen.filter} onOpen={openOrder} onCustomer={(id) => go({ name: 'customer', id })} onRepeat={repeat} />; break;
    case 'order': body = <div className="main"><OrderDetail key={screen.id} id={screen.id} lang={lang} shop={shop} mode="page" onClose={() => history.back()} onCustomer={(id) => go({ name: 'customer', id })} onRepeat={repeat} onDeleted={() => go({ name: 'orders' }, true)} /></div>; break;
    case 'customers': body = <Customers key={screen.query ?? ''} lang={lang} orders={orders} initialQuery={screen.query} onOpen={(id) => go({ name: 'customer', id })} />; break;
    case 'customer': body = <CustomerPage key={screen.id} id={screen.id} lang={lang} onBack={() => history.back()} onOrder={openOrder} onNewWith={(d) => fitting(d)} />; break;
    case 'money': body = <MoneyScreen orders={orders} lang={lang} shop={shop} onOpen={openOrder} />; break;
    case 'ask': body = <Ask key={screen.q ?? ''} lang={lang} speechLang={s.speechLang} orders={orders} shop={shop} initial={screen.q} speakInitial={screen.voice} hint={screen.hint} onOpen={openOrder} onCustomer={(id) => go({ name: 'customer', id })} onFilter={(f) => go({ name: 'orders', filter: f })} />; break;
    case 'catalogue': body = <div className="main wide"><Catalogue lang={lang} onShow={() => go({ name: 'showroom' })} onChoose={async (d) => { try { fitting(addDesign(emptyDraft(), await designWithPhoto(d))); } catch { toast({ text: t('फ़ोटो सहेज नहीं पाए। फिर कोशिश करें।', 'Could not save the photo. Please try again.') }); } }} /></div>; break;
    case 'settings': body = <SettingsPage s={s} set={set} onRates={() => go({ name: 'rates' })} />; break;
    case 'rates': body = <RateCardPage lang={lang} onBack={() => history.back()} />; break;
    case 'preview': body = <Suspense fallback={<p className="main" role="status">{t('खुल रहा है…', 'Opening preview…')}</p>}><Preview lang={lang} section={screen.section} /></Suspense>; break;
    case 'more': body = <More lang={lang} go={go} onLang={switchLang} />; break;
    default: body = <>{backupDue && <div className="main nudge-wrap"><div className="nudge" role="status"><I n="box" s={20} /><span>{s.lastBackupAt ? t('एक हफ़्ते से बैकअप नहीं बना', 'No backup for a week') : t('अभी तक बैकअप नहीं बना', 'No backup yet')}</span>
        <button className="btn btn-secondary btn-sm" onClick={() => void snapshot(s).then((d) => saveBackup(d, `naap-backup-${localDay(new Date())}.json`)).then((r) => { if (r !== 'cancelled') set({ lastBackupAt: Date.now() }); })}>{t('अभी बनाओ', 'Back up now')}</button></div></div>}
      <Today orders={orders} lang={lang} shop={shop} wide={wide} counter={tablet} onOpen={openOrder} onAsk={() => go({ name: 'ask' })} onFilter={(f) => go({ name: 'orders', filter: f })} onStart={(g) => g ? fitting({ ...emptyDraft(), items: [{ garment: g, measurements: {} }] }) : fitting(undefined, { mic: true })} /></>;
  }

  const at = (names: Screen['name'][]) => (names.includes(screen.name) ? 'page' : undefined);
  const nav: { k: Screen['name']; also?: Screen['name'][]; icon: IconName; hi: string; en: string; ct?: number }[] = [
    { k: 'today', icon: 'today', hi: 'आज', en: 'Today' },
    { k: 'orders', also: ['order'], icon: 'orders', hi: 'ऑर्डर', en: 'Orders', ct: day.open.length },
    { k: 'customers', also: ['customer'], icon: 'person', hi: 'ग्राहक', en: 'Customers' },
    { k: 'money', icon: 'wallet', hi: 'पैसा', en: 'Money' },
    { k: 'ask', icon: 'mic', hi: 'Naap से पूछें', en: 'Ask Naap' },
    { k: 'catalogue', icon: 'hanger', hi: 'कैटलॉग', en: 'Catalogue' },
  ];
  const navBtn = (n: typeof nav[number], cls = '') => <button key={n.k} className={cls} aria-current={at([n.k, ...(n.also ?? [])])} onClick={() => go({ name: n.k } as Screen)}>
    <I n={n.icon} s={20} /><span>{t(n.hi, n.en)}</span>{!!n.ct && <span className="ct">{n.ct}</span>}</button>;
  const fitBtn = (cls: string) => <button className={'fit ' + cls} onClick={() => fitting(undefined, { mic: true })} aria-label={t('नई फिटिंग, बोलकर', 'New fitting, by voice')}>
    <span className="fab"><I n="mic" s={wide ? 20 : 28} /></span><span>{t('फिटिंग', 'Fitting')}</span></button>;
  const langSw = <div className="langsw" role="group" aria-label="भाषा / Language"><button aria-pressed={lang === 'hi'} onClick={() => switchLang('hi')}>हिं</button><button aria-pressed={lang === 'en'} onClick={() => switchLang('en')}>EN</button></div>;

  return <>
    {band}
    <div className="shell">
      <aside className="side" aria-label={t('मुख्य मेन्यू', 'Main menu')}>
        <div className="studio-signature"><Logo size={34} word inverse /></div>
        <div className="shop"><span><span className="nm" style={{ display: 'block' }}>{shop.shopName}</span><span className="sub">{s.tailorName || 'Naap'}</span></span></div>
        <button className="btn btn-primary btn-block" style={{ marginBottom: 12 }} onClick={() => fitting(undefined, { mic: true })}><I n="mic" s={20} />{t('नई फिटिंग', 'New fitting')}</button>
        <nav>{nav.map((n) => navBtn(n))}</nav>
        <div className="grp">{t('झलक', 'Preview')} <b>· {t('नमूना', 'Sample')}</b></div>
        <nav><button aria-current={at(['preview'])} onClick={() => go({ name: 'preview' })}><I n="building" s={20} /><span>{t('बड़ी दुकान / ब्रांच', 'Bigger shops')}</span></button>
          {!sampleShop && <button onClick={() => location.assign('/app?sample&lang='+lang)}><I n="store" s={20} /><span>{t('नमूना दुकान', 'Sample shop')}</span></button>}</nav>
        <div className="foot"><nav><button aria-current={at(['settings', 'rates'])} onClick={() => go({ name: 'settings' })}><I n="sliders" s={20} /><span>{t('सेटिंग', 'Settings')}</span></button></nav></div>
      </aside>
      <header className="topbar">
        <Omni lang={lang} onSubmit={async (q) => { const hit = matchNames(q, await db.customers.toArray())[0]; if (hit && hit.score >= 0.9 && q.trim().split(/\s+/).length <= 2) go({ name: 'customer', id: hit.item.id! }); else go({ name: 'ask', q }); }} />
        <span className="sp" />{langSw}
      </header>
      <nav className="rail" aria-label={t('मुख्य मेन्यू', 'Main menu')}>
        <Logo size={38} inverse />
        {fitBtn('')}
        {nav.slice(0, 4).map((n) => navBtn(n))}
        <button aria-current={at(['more', 'ask', 'catalogue', 'settings', 'rates', 'preview'])} onClick={() => go({ name: 'more' })}><I n="more" s={20} /><span>{t('और', 'More')}</span></button>
      </nav>
      <main className="content">{body}</main>
      <nav className="bnav" aria-label={t('मुख्य मेन्यू', 'Main menu')}>
        {navBtn(nav[0])}{navBtn(nav[1])}{fitBtn('')}{navBtn(nav[2])}
        <button aria-current={at(['more', 'money', 'ask', 'catalogue', 'settings', 'rates', 'preview'])} onClick={() => go({ name: 'more' })}><I n="more" s={20} /><span>{t('और', 'More')}</span></button>
      </nav>
    </div>
  </>;
}

function Omni({ lang, onSubmit }: { lang: Lang; onSubmit: (q: string) => void }) {
  const t = tr(lang);
  const [q, setQ] = useState('');
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const on = (e: KeyboardEvent) => { if (e.key === '/' && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) { e.preventDefault(); ref.current?.focus(); } };
    addEventListener('keydown', on); return () => removeEventListener('keydown', on);
  }, []);
  return <form className="omni" role="search" onSubmit={(e) => { e.preventDefault(); if (q.trim()) { onSubmit(q.trim()); setQ(''); } }}>
    <I n="search" s={18} /><label className="sr" htmlFor="omni">{t('खोजें या पूछें', 'Search or ask')}</label>
    <input id="omni" ref={ref} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('नाम खोजें या पूछें: "आज किसकी डिलीवरी है?"', 'Find a name or ask: "Who is due today?"')} autoComplete="off" />
    <kbd className="t-meta">/</kbd></form>;
}

function More({ lang, go, onLang }: { lang: Lang; go: (s: Screen) => void; onLang: (l: Lang) => void }) {
  const t = tr(lang);
  const item = (icon: IconName, hi: string, en: string, subHi: string, subEn: string, on: () => void) => <button className="row" onClick={on}>
    <span className="glyph"><I n={icon} s={24} /></span><span className="body"><span className="nm">{t(hi, en)}</span><span className="sub">{t(subHi, subEn)}</span></span><I n="chev-r" s={20} /></button>;
  return <div className="main">
    <div className="pagehead"><div className="titles"><h1>{t('और', 'More')}</h1></div></div>
    <div className="rows">
      {item('wallet', 'पैसा', 'Money', 'किसका कितना बाकी, क्या मिला', 'Who owes what, what came in', () => go({ name: 'money' }))}
      {item('mic', 'Naap से पूछें', 'Ask Naap', 'बोलकर पूछें, बोलकर बदलें', 'Ask or change things by voice', () => go({ name: 'ask' }))}
      {item('hanger', 'कैटलॉग', 'Catalogue', 'डिज़ाइन, ग्राहक को दिखाने के लिए', 'Designs to show customers', () => go({ name: 'catalogue' }))}
      {item('rupee', 'रेट कार्ड', 'Rate card', 'सिलाई के दाम, एक दिन में कितने ऑर्डर', 'Stitching prices, orders per day', () => go({ name: 'rates' }))}
      {item('sliders', 'सेटिंग', 'Settings', 'दुकान, UPI, बैकअप, भाषा', 'Shop, UPI, backup, language', () => go({ name: 'settings' }))}
    </div>
    <div className="sec-h"><h2>{t('झलक', 'Preview')}</h2><span className="chip chip-sample">{t('नमूना', 'Sample')}</span></div>
    <div className="rows">
      {item('building', 'बड़ी दुकान / ब्रांच', 'Bigger shops', 'कारीगर, ब्रांच, यूनिफ़ॉर्म ऑर्डर: एक झलक', 'Cutters, branches, uniform orders: a glimpse', () => go({ name: 'preview' }))}
      {!sampleShop && item('store', 'नमूना दुकान देखें', 'Open the sample shop', 'आपकी बही अलग रहती है', 'Your book stays separate', () => location.assign('/app?sample&lang='+lang))}
    </div>
    <div className="sec-h"><h2>{t('भाषा', 'Language')}</h2></div>
    <div className="langsw" role="group" aria-label="भाषा / Language"><button aria-pressed={lang === 'hi'} onClick={() => onLang('hi')}>हिंदी</button><button aria-pressed={lang === 'en'} onClick={() => onLang('en')}>English</button></div>
  </div>;
}
