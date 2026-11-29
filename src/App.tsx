import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Icon } from './app/icons.tsx';
import { Calendar } from './app/Calendar.tsx';
import OrderScreen from './app/OrderScreen.tsx';
import { Brand, Customers, CustomerDetail, Home, Onboarding, Orders, Saved, SettingsScreen } from './app/screens.tsx';
import { Catalogue, DesignGallery } from './app/Catalogue.tsx';
import { addDesign } from './lib/catalogue.ts';
import { emptyDraft } from './lib/draft.ts';
import { populatePreview } from './app/previewData.ts';
import { palette, previewId } from './app/themes.ts';
import { useSettings, type Settings } from './app/settings.ts';
import { t } from './app/i18n.ts';
import type { Draft } from './lib/draft.ts';
import { db, upsertCustomer, type Order } from './lib/db.ts';
import { matchNames } from './lib/translit.ts';

type Screen =
  | { name: 'calendar' } | { name: 'home' } | { name: 'orders' } | { name: 'customers'; query?: string } | { name: 'settings' } | { name: 'catalogue' } | { name: 'showroom' }
  | { name: 'order'; initial?: Draft; demo?: string[]; key: number }
  | { name: 'customer'; id: number } | { name: 'saved'; order: Order; history?: boolean };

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

/** Sample shop so the app opens mid-use; includes Priya's last blouse for the Naap Check demo. */
export async function loadSample() {
  const today = new Date();
  const iso = (n: number) => {
    const d = new Date(today);
    d.setDate(d.getDate() + n);
    return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
  };
  const day = 864e5;
  const sample = [
    { name: 'Priya', phone: '9829041736', items: [{ garment: 'blouse', measurements: { chest: 34.5, waist: 28, shoulder: 14.5, length: 15, sleeve_length: 11, sleeve_round: 12, armhole: 16, neck_front: 7, neck_back: 9 } }], price: 650, advance: 650, delivery: iso(-40), status: 'delivered' as const, ago: 45 },
    { name: 'Sunita Devi', phone: '9826012345', items: [{ garment: 'kurti', measurements: { chest: 38, waist: 34, hip: 40, shoulder: 14.5, length: 42, sleeve_length: 16 } }], price: 650, advance: 200, delivery: iso(0), status: 'stitching' as const, ago: 4 },
    { name: 'Rekha Agarwal', items: [{ garment: 'lehenga', measurements: { waist: 29, hip: 38, length: 41 } }, { garment: 'blouse', measurements: { chest: 35, waist: 30, shoulder: 14, length: 14.5 } }], price: 4200, advance: 1900, delivery: iso(0), status: 'ready' as const, ago: 9 },
    { name: 'Meena', items: [{ garment: 'blouse', measurements: { chest: 34, waist: 30, shoulder: 14, length: 14.5, sleeve_length: 10, armhole: 15, neck_front: 7, neck_back: 9 } }, { garment: 'petticoat', measurements: { waist: 32, length: 39 } }], price: 900, advance: 500, delivery: iso(1), status: 'cutting' as const, ago: 3 },
    { name: 'Fatima Sheikh', items: [{ garment: 'salwar', measurements: { waist: 31, hip: 39, length: 38, bottom: 14 } }, { garment: 'kurti', measurements: { chest: 37, waist: 33, length: 40 } }], price: 1300, advance: 400, delivery: iso(2), status: 'stitching' as const, ago: 2 },
    { name: 'Anita Verma', phone: '9876543210', items: [{ garment: 'petticoat', measurements: { waist: 30, length: 38 } }], price: 250, delivery: iso(-1), status: 'stitching' as const, ago: 6 },
  ];
  await db.transaction('rw', db.customers, db.orders, db.designs, async () => {
    if (!await db.designs.count()) await db.designs.add({ title:'Boat-neck cotton kurti', garment:'kurti', kind:'offering', description:'Boat neckline with a cotton lining · बोट नेक और सूती अस्तर', price:500, materials:[{name:'Cotton lining · सूती अस्तर', quantity:2, unit:'m', rate:75}], updatedAt:Date.now() });
    if (await db.customers.count()) return;
    for (const s of sample) {
      const example = s.name === 'Sunita Devi';
      const c = await upsertCustomer(s.name, s.phone);
      if (example) await db.customers.update(c.id!, { homeName: 'Suni', address: 'Gulab House, Lane 4', preferences: 'Soft cotton · सूती कपड़ा' });
      const at = Date.now() - s.ago * day;
      await db.orders.add({ customerId: c.id!, customerName: c.name, phone: s.phone, address: example ? 'Gulab House, Lane 4' : undefined,
        items: example ? s.items.map((item) => ({ ...item, design: 'Boat neck · बोट नेक' })) : s.items,
        materials: example ? [{ name: 'Cotton lining · सूती अस्तर', quantity: 2, unit: 'm', rate: 75 }] : undefined,
        price: example ? 500 : s.price, advance: s.advance, delivery: s.delivery, status: s.status, createdAt: at, updatedAt: at });
    }
  });
}

export default function App() {
  const [s, set] = useSettings();
  useLayoutEffect(() => {
    const root=document.documentElement;
    root.dataset.textile=s.theme;
    const tokens=palette(s.theme,s.accent);
    for(const [key,value] of Object.entries(tokens)) root.style.setProperty(key,value);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content',tokens['--dye']);
  },[s.theme,s.accent]);
  useEffect(()=>{
    if (!previewId) return;
    const url = new URL(location.href);
    if (url.searchParams.has('lang')) {
      url.searchParams.delete('lang');
      history.replaceState(history.state,'',url);
    }
  },[]);
  return <>
    {previewId && <div className="preview-bar"><a href={'?themes=1&lang='+s.lang}><Icon name="back" size={15}/>{s.lang==='hi' ? 'सभी थीम' : 'All themes'}</a>
      <span>{s.lang==='hi' ? 'नमूना स्टूडियो' : 'Sample studio'}</span><button onClick={()=>set({lang:s.lang==='hi'?'en':'hi'})}>{s.lang==='hi' ? 'English' : 'हिन्दी'}</button></div>}
    <Studio s={s} set={set}/>
  </>;
}

function Studio({ s, set }: { s:Settings; set:(p:Partial<Settings>)=>void }) {
  const demoUrl = !previewId && typeof location !== 'undefined' && new URLSearchParams(location.search).has('demo');
  const orderMic=useRef<{start:()=>void}>(null);
  const [screen, setScreen] = useState<Screen>(()=>{
    const view=new URLSearchParams(location.search).get('view');
    return view==='voice' ? {name:'order',key:0} : {name:view==='calendar'?'calendar':'home'};
  });
  const [demoReady, setDemoReady] = useState(!demoUrl && !previewId);
  // Browsers only let a page speak after a tap, so the demo link waits for one (otherwise Naap's voice is muted).
  const [demoTapped, setDemoTapped] = useState(!demoUrl);
  const [previewError,setPreviewError]=useState(false);
  const lang = s.lang;

  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = lang === 'hi' ? 'नाप · दर्ज़ी की बही' : 'Naap · The tailor’s ledger';
  }, [lang]);

  useEffect(() => {
    if (previewId) {
      populatePreview(s).then(()=>setDemoReady(true)).catch(()=>setPreviewError(true));
      return;
    }
    if (!demoUrl || !demoTapped) return;
    if (!s.onboarded) set({ onboarded: true, shopName: s.shopName || 'Lakshmi Ladies Tailors' });
    loadSample().then(() => { setScreen({ name: 'order', demo: DEMO, key: Date.now() }); setDemoReady(true); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demoTapped]);

  if (previewError) return <main className="workspace"><p>{lang==='hi' ? 'नमूना दुकान खुल नहीं पाई।' : 'The sample studio could not be opened.'}</p>
    <button className="primary" onClick={()=>location.reload()}>{lang==='hi' ? 'फिर कोशिश करें' : 'Try again'}</button></main>;
  if (demoUrl && !demoTapped) return <main className="grid min-h-dvh place-items-center bg-tape p-6 text-ink">
    <button type="button" data-start-demo onClick={()=>setDemoTapped(true)} className="grid gap-2 rounded-lg bg-ink px-8 py-6 text-center text-tape shadow-lg">
      <b className="text-2xl">▶ डेमो शुरू करें</b><span className="text-base">Start the demo · sound on</span>
    </button></main>;
  if (!demoReady) return <div className="min-h-dvh bg-tape" />;
  if (!s.onboarded) return <Onboarding s={s} set={set} />;

  const go = (sc: Screen) => { setScreen(sc); window.scrollTo(0, 0); };
  const newOrder = (initial?: Draft, demo?: string[]) => go({ name: 'order', initial, demo, key: Date.now() });
  const lookup = async (name: string) => {
    const all = await db.customers.toArray();
    const [best, second] = matchNames(name, all);
    if (best && best.score >= 0.8 && (!second || best.score > second.score)) go({ name: 'customer', id: best.item.id! });
    else go({ name: 'customers', query: name });
  };

  let body;
  switch (screen.name) {
    case 'showroom':
      return <main className="workspace showroom"><header className="page-heading catalogue-header"><div><span className="dateline">{t('catalogue',lang)}</span>
        <h1>{s.shopName || 'Naap'}</h1></div><button className="secondary" onClick={() => go({name:'catalogue'})}>{t('endView',lang)}</button></header>
        <DesignGallery lang={lang} customerView /></main>;
    case 'catalogue':
      body = <Catalogue lang={lang} onShow={() => go({name:'showroom'})} onChoose={(d) => newOrder(addDesign(emptyDraft(),d))} />; break;
    case 'order':
      return (
        <main className="order-workspace"><OrderScreen micRef={orderMic} micDevice={s.micDevice} onDeviceChange={micDevice=>set({micDevice})} preferredEngine={s.voiceEngine??'groq'} onEngineChange={voiceEngine=>set({voiceEngine})} onSpeechLang={speechLang=>set({speechLang})} key={screen.key} lang={lang} studio={s} speechLang={s.speechLang} initial={screen.initial} demo={screen.demo}
          onSaved={(o) => go({ name: 'saved', order: o })} onBack={() => go({ name: 'home' })} onLookup={lookup} /></main>
      );
    case 'saved':
      return <Saved history={screen.history} onCustomer={() => go({ name: 'customer', id: screen.order.customerId })} order={screen.order} lang={lang} shopName={s.shopName} onHome={() => go({ name: 'home' })} onNew={() => newOrder()} />;
    case 'customer':
      body = <CustomerDetail onBill={(order) => go({ name: 'saved', order, history: true })} id={screen.id} lang={lang} onBack={() => go({ name: 'customers' })} onNewWith={(d) => newOrder(d)} />; break;
    case 'calendar':
      body = <Calendar lang={lang} onBill={order=>go({name:'saved',order,history:true})} onBack={()=>go({name:'home'})}/>; break;
    case 'orders':
      body = <Orders onCalendar={()=>go({name:'calendar'})} lang={lang} onNew={() => newOrder()} onOpenCustomer={(id) => go({ name: 'customer', id })} />; break;
    case 'customers':
      body = <Customers lang={lang} speechLang={s.speechLang} initialQuery={screen.query} onOpen={(id) => go({ name: 'customer', id })} />; break;
    case 'settings':
      body = <SettingsScreen s={s} set={set} onSample={async () => { await loadSample(); go({ name: 'home' }); }} />; break;
    default:
      body = <Home onVoice={()=>{flushSync(()=>newOrder());orderMic.current?.start();}} onCalendar={()=>go({name:'calendar'})} lang={lang}
        onSampleBill={previewId ? (order)=>go({name:'saved',order,history:true}) : undefined}
        onSampleFitting={previewId ? (order)=>newOrder({customerId:order.customerId,customerName:order.customerName,phone:order.phone,homeName:order.homeName,
          address:order.address,items:structuredClone(order.items),active:0,materials:structuredClone(order.materials),price:order.price,advance:order.advance,delivery:order.delivery}) : undefined}
        onOrders={() => go({ name: 'orders' })} shopName={s.shopName} onNew={() => newOrder()} onDemo={async () => { await loadSample(); newOrder(undefined, DEMO); }} onOpenCustomer={(id) => go({ name: 'customer', id })} />;
  }

  const tabs = [
    { k: 'home', label: t('today', lang), icon: 'home' },
    { k: 'orders', label: t('orders', lang), icon: 'book' },
    { k: 'customers', label: t('customers', lang), icon: 'user' },
    { k: 'catalogue', label: t('catalogue',lang), icon:'hanger' },
    { k: 'settings', label: t('settings', lang), icon: 'sliders' },
  ] as const;

  return <div className="studio-shell">
    <aside className="studio-rail">
      <Brand lang={lang} />
      <nav aria-label={lang === 'hi' ? 'मुख्य मेन्यू' : 'Main navigation'}>{tabs.map((tab) => {
        const active = screen.name === tab.k || (screen.name === 'customer' && tab.k === 'customers');
        return <button key={tab.k} aria-current={active ? 'page' : undefined} onClick={() => go({ name: tab.k })}>
          <Icon name={tab.icon} size={20} /><span>{tab.label}</span></button>;
      })}</nav>
      <button className="rail-shop" onClick={() => go({ name:'settings' })} aria-label={t('tailorProfile',lang)}><Icon name="scissors" size={19} /><span>{s.shopName || t('tailorProfile', lang)}</span></button>
    </aside>
    <main className="workspace" key={screen.name}>{body}</main>
  </div>;
}
