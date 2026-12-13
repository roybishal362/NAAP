import { piecePhotos } from '../lib/piecePhotos.ts';
// Settings: the shop (name, phone, address, UPI ID, its own colour), language, backup/restore and where data goes.
import { useRef, useState } from 'react';
import { backupSummary, readBackup, type Backup } from '../lib/backup.ts';
import { db } from '../lib/db.ts';
import { upiLink } from '../lib/orders.ts';
import { SPEECH_LANGS, type Settings } from '../app/settings.ts';
import { sampleShop } from '../lib/workspace.ts';
import { I } from './Icon.tsx';
import { MyWordsCard } from './MyWords.tsx';
import { getMyWords, setMyWords } from '../lib/words.ts';
import { relTime, tr } from './kit.tsx';
import { many } from '../lib/format.ts';
import { localDay } from '../lib/schedule.ts';
import { callAudioOn, setCallAudioOn } from '../lib/callRecorder.ts';

export const BRANDS = ['#792C4B', '#1F3A6E', '#0E5E5A', '#7A4A0E', '#2F5D2A', '#5A2A6E'];
type Snapshot = Backup & { settings: Settings };
let beforeRestore: Snapshot | undefined;   // survives moving between screens, so a restore can be undone later

export async function snapshot(s: Settings): Promise<Snapshot> {
  return db.transaction('r', [db.photos, db.designs, db.customers, db.orders], async () => {
    const orders = await db.orders.toArray();
    const ids = [...new Set(orders.flatMap(o => o.items.flatMap(item => [item.referencePhotoId, ...piecePhotos(item).map(p=>p.id)].filter((id): id is string => !!id))))];
    const found = await db.photos.bulkGet(ids);
    const photos = found.map(p => { if (!p) throw new Error('Missing reference photo'); return p; });
    const words = getMyWords();
    return { settings:s, orders, photos, designs:await db.designs.toArray(), customers:await db.customers.toArray(), ...(Object.keys(words).length && { words }), exportedAt:new Date().toISOString() };
  });
}
/** Saves a backup file: the phone's share sheet (WhatsApp to herself, Drive, Files) when it can, else a download. */
export async function saveBackup(data: object, name: string): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const file = new File([blob], name, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return 'shared'; }
    catch (e) { if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled'; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  return 'downloaded';
}

export function SettingsPage({ s, set, onRates }: { s: Settings; set: (p: Partial<Settings>) => void; onRates?: () => void }) {
  const lang = s.lang, t = tr(lang);
  const input = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string }>();
  const [before, setBeforeState] = useState<Snapshot | undefined>(() => beforeRestore);
  const setBefore = (b: Snapshot | undefined) => { beforeRestore = b; setBeforeState(b); };
  const upiOk = !s.upiId || Boolean(upiLink(s.upiId, 'x', 1, 'x'));
  const today = localDay(new Date());
  const [keepAudio, setKeepAudio] = useState(callAudioOn);

  const backup = async () => {
    const r = await saveBackup(await snapshot(s), `naap-backup-${today}.json`);
    if (r !== 'cancelled') { set({ lastBackupAt: Date.now() }); setMsg({ ok: true, text: t('बैकअप बन गया। इसे फ़ोन के बाहर भी रखें (WhatsApp पर खुद को, या Drive में)।', 'Backup made. Keep a copy off this phone too (WhatsApp it to yourself, or Drive).') }); }
  };
  const replaceAll = async (b: Backup) => {
    await db.transaction('rw', [db.photos, db.customers, db.orders, db.designs, db.clips, db.calls], async () => {
      await Promise.all([db.customers.clear(), db.orders.clear(), db.designs.clear(), db.photos.clear(), db.clips.clear(), db.calls.clear()]);
      if (b.photos?.length) await db.photos.bulkAdd(b.photos);
      await db.customers.bulkAdd(b.customers); await db.orders.bulkAdd(b.orders); await db.designs.bulkAdd(b.designs);
    });
    if (b.settings) { const { theme: _theme, accent: _accent, ...rest } = b.settings; set(rest); }
    if (b.words) setMyWords(b.words);   // an older backup without words leaves this phone's words as they are
  };
  const restore = async (file: File) => {
    try {
      const b = readBackup(await file.text());
      const n = backupSummary(b);
      const who = n.names.length ? t(` (जैसे ${n.names.join(', ')})`, ` (for example ${n.names.join(', ')})`) : '';
      const when = n.exportedAt ? t(`${n.exportedAt} का `, `from ${n.exportedAt} `) : '';
      if (!confirm(t(`${when}इस बैकअप में ${n.customers} ग्राहक${who}, ${n.orders} ऑर्डर और ${n.designs} डिज़ाइन हैं। इस फ़ोन का अभी का डेटा पहले सेव होगा, फिर बदलेगा। आगे बढ़ें?`,
        `This backup ${when}has ${many(n.customers, 'customer')}${who}, ${many(n.orders, 'order')} and ${many(n.designs, 'design')}. The data now on this phone is saved first, then replaced. Continue?`))) return;
      const current = await snapshot(s);
      if (await saveBackup(current, `naap-before-restore-${today}.json`) === 'cancelled') return;
      await replaceAll(b);
      setBefore(current);
      setMsg({ ok: true, text: t(`वापस आ गया: ${n.customers} ग्राहक, ${n.orders} ऑर्डर। पहले का डेटा भी सेव हो गया है।`, `Restored ${many(n.customers, 'customer')} and ${many(n.orders, 'order')}. The previous data was saved too.`) });
    } catch (e) {
      const big = e instanceof Error && e.message === 'too-big';
      setMsg({ ok: false, text: big ? t('फ़ाइल बहुत बड़ी है। कुछ नहीं बदला।', 'The file is too large. Nothing was changed.') : t('यह फ़ाइल Naap का सही बैकअप नहीं है। कुछ नहीं बदला।', 'This file is not a valid Naap backup. Nothing was changed.') });
    }
  };
  const undoRestore = async () => {
    if (!before) return;
    await replaceAll(readBackup(JSON.stringify(before)));
    setBefore(undefined);
    setMsg({ ok: true, text: t('पहले वाला डेटा वापस आ गया।', 'The previous data is back.') });
  };
  const field = (key: 'shopName' | 'tailorName' | 'shopPhone' | 'shopAddress', hi: string, en: string, type = 'text', auto?: string) =>
    <label className="field" key={key}>{t(hi, en)}<input value={s[key] ?? ''} type={type} autoComplete={auto} maxLength={key === 'shopAddress' ? 300 : 120} onChange={(e) => set({ [key]: e.target.value })} /></label>;
  /** Sample shop only: removes what visitors added and seeds it fresh. The real book ('naap') is never touched. */
  const restartSample = async () => {
    if (!sampleShop || db.name !== 'naap.demo') return;
    if (!confirm(t('नमूना दुकान फिर से शुरू करें? यहाँ जोड़े गए ऑर्डर हट जाएँगे। आपकी अपनी बही पर कोई असर नहीं होगा।', 'Start the sample shop again? Orders added here are removed. Your own book is not touched.'))) return;
    await db.delete();
    for (const k of ['naap.demo.unsavedDraft', 'naap.demo.words']) localStorage.removeItem(k);
    location.assign('/app?sample&lang=' + s.lang);
  };
  const days = s.lastBackupAt ? Math.floor((Date.now() - s.lastBackupAt) / 864e5) : undefined;

  return <div className="main">
    <div className="pagehead"><div className="titles"><h1>{t('सेटिंग', 'Settings')}</h1><p>{t('सब कुछ इसी फ़ोन पर सेव होता है', 'Everything is saved on this phone')}</p></div></div>
    {sampleShop && <div className="card card-pad chip-sample stack" style={{ marginBottom: 16 }}><p>{t('यह नमूना दुकान है। यहाँ जोड़े गए ऑर्डर इसी फ़ोन पर रहते हैं, जब तक आप इसे फिर से शुरू न करें।', 'This is the sample shop. Orders you add here stay on this phone until you start it again.')}</p><button className="btn btn-secondary" onClick={() => void restartSample()}><I n="undo" s={20} />{t('नमूना दुकान फिर से शुरू करें', 'Start the sample shop again')}</button></div>}
    <div className="grid2">
      <section className="card card-pad stack">
        <h2 className="t-section">{t('दुकान', 'Shop')}</h2>
        {field('shopName', 'दुकान का नाम', 'Shop name', 'text', 'organization')}
        {field('tailorName', 'आपका नाम', 'Your name', 'text', 'name')}
        {field('shopPhone', 'दुकान का फ़ोन', 'Shop phone', 'tel', 'tel')}
        {field('shopAddress', 'पता', 'Address', 'text', 'street-address')}
        <label className="field">{t('UPI ID (पैसे लेने के लिए)', 'UPI ID (to get paid)')}
          <input value={s.upiId ?? ''} inputMode="email" autoCapitalize="none" spellCheck={false} placeholder="name@okbank" maxLength={120} onChange={(e) => set({ upiId: e.target.value.trim() || undefined })} aria-invalid={!upiOk} />
          <small>{upiOk ? t('ग्राहक के संदेश और बिल में दिखेगा। यह छिपाने वाली चीज़ नहीं है।', 'Shown on customer messages and bills. It is not a secret.') : t('यह UPI ID जैसा नहीं दिखता (जैसे name@okbank)।', 'That does not look like a UPI ID (like name@okbank).')}</small></label>
        {onRates && <button type="button" className="btn btn-secondary" onClick={onRates}><I n="rupee" s={20} />{t('रेट कार्ड: सिलाई के दाम बदलें', 'Rate card: change stitching prices')}</button>}
        <fieldset className="field"><legend>{t('दुकान का रंग (बिल और ग्राहक की स्क्रीन पर)', 'Shop colour (on bills and the customer screen)')}</legend>
          <div className="swatches">{BRANDS.map((c) => <button key={c} type="button" aria-pressed={(s.brand ?? BRANDS[0]) === c} aria-label={c} style={{ background: c }} onClick={() => set({ brand: c })}>{(s.brand ?? BRANDS[0]) === c && <I n="check" s={20} />}</button>)}</div></fieldset>
      </section>
      <div className="stack">
        <section className="card card-pad stack">
          <h2 className="t-section">{t('भाषा', 'Language')}</h2>
          <div className="langsw" role="group" aria-label={t('स्क्रीन की भाषा', 'Screen language')}><button aria-pressed={lang === 'hi'} onClick={() => set({ lang: 'hi' })}>हिंदी</button><button aria-pressed={lang === 'en'} onClick={() => set({ lang: 'en' })}>English</button></div>
          <fieldset className="field"><legend>{t('बोलने की भाषा', 'Speaking language')}</legend>
            <div className="seg">{SPEECH_LANGS.map((l) => <button key={l.code} type="button" aria-pressed={s.speechLang === l.code} onClick={() => set({ speechLang: l.code })}>{l.label}</button>)}</div></fieldset>
        </section>
        <MyWordsCard lang={lang} />
        <section className="card card-pad stack">
          <h2 className="t-section">{t('बैकअप', 'Backup')}</h2>
          <p className="t-meta">{t('बातचीत और फिटिंग की आवाज़ केवल इसी डिवाइस पर रहती है, बैकअप में नहीं जाती। बैकअप वापस लाने पर मौजूदा रिकॉर्डिंग हट जाती हैं।','Call and fitting audio stay on this device and are not in backups. Restoring a backup removes existing recordings.')}</p>
      <p className={'t-meta' + (days === undefined || days >= 7 ? ' due-t' : '')}>{days === undefined ? t('अभी तक कोई बैकअप नहीं बना। फ़ोन खोया तो बही भी जाएगी।', 'No backup yet. If the phone is lost, the book goes with it.') : t(`आखिरी बैकअप ${relTime(s.lastBackupAt!, 'hi')}`, `Last backup ${relTime(s.lastBackupAt!, 'en')}`)}</p>
          <button className="btn btn-primary" onClick={() => void backup()}><I n="box" s={20} />{t('बैकअप बनाओ (WhatsApp / Drive)', 'Make a backup (WhatsApp / Drive)')}</button>
          <button className="btn btn-secondary" onClick={() => input.current?.click()}><I n="history" s={20} />{t('बैकअप से वापस लाओ', 'Restore from a backup')}</button>
          <input ref={input} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void restore(f); }} />
          {before && <button className="btn btn-secondary" onClick={() => void undoRestore()}><I n="undo" s={20} />{t('बदलाव वापस लो (पहले वाला डेटा)', 'Undo restore (bring back the previous data)')}</button>}
          {msg && <p role="status" className={msg.ok ? 'ok-t' : 'late-t'}>{msg.text}</p>}
        </section>
        <section className="card card-pad stack">
          <h2 className="t-section"><I n="lock" s={20} /> {t('आपका डेटा कहाँ जाता है', 'Where your data goes')}</h2>
          <label className="check"><input type="checkbox" checked={keepAudio} onChange={e => { setCallAudioOn(e.target.checked); setKeepAudio(e.target.checked); }} />
            {t('बातचीत की आवाज़ ऑर्डर के साथ रखें। सिर्फ़ इसी फ़ोन पर, डिलीवरी के 30 दिन बाद अपने-आप हटेगी।', 'Keep the call audio with the order. On this phone only, deleted by itself 30 days after delivery.')}</label>
          <ul className="privacy">
            <li>{t('ग्राहक, ऑर्डर, नाप और पैसे सिर्फ़ इसी फ़ोन में रहते हैं। Naap के सर्वर पर कुछ नहीं रखा जाता, और दूसरे फ़ोन पर अपने-आप नहीं जाता।', 'Customers, orders, measurements and money stay only on this phone. Nothing is kept on Naap’s servers, and nothing syncs to another phone by itself.')}</li>
            <li>{t('ऑनलाइन पहचान पहले Sarvam (भारत) पर होती है, वह व्यस्त हो तो Groq या Cloudflare पर। वे आवाज़ सिर्फ़ शब्द बनाने के लिए लेते हैं। ब्राउज़र अपनी आवाज़ सेवा इस्तेमाल कर सकता है। टाइप करने पर आवाज़ नहीं भेजी जाती।', 'Cloud recognition uses Sarvam (India) first, then Groq or Cloudflare when it is busy. They take the audio only to turn it into words. Browser recognition can use your browser’s speech service. Typed entry sends no microphone audio.')}</li>
            <li>{t('क्लाउड वॉइस में अस्पष्ट नाप के शब्द Groq से भी जाँचे जा सकते हैं। सुझाया नाप आपकी पुष्टि के बाद लिखा जाता है।','With cloud voice, an unclear measurement phrase can also go to Groq for a second reading. You confirm the suggestion before it enters the order.')}</li>
            <li>{t('"Naap से पूछें" ज़्यादातर सवाल फ़ोन पर ही समझता है। न समझे तो सिर्फ़ सवाल के शब्द Groq को जाते हैं; आपकी बही नहीं।', '"Ask Naap" understands most questions on the phone. If it cannot, only the words of the question go to Groq, never your book.')}</li>
            <li>{t('Naap जो बोलकर सुनाता है, वह Microsoft की आवाज़ सेवा से बनता है।', 'What Naap says aloud is made by Microsoft’s voice service.')}</li>
            <li>{t('बातचीत के शब्द, उसकी ज़रूरी बातें और आवाज़ ऑर्डर के साथ रहते हैं, ताकि "हमने ऐसा नहीं कहा था" का फ़ैसला हो सके। डिलीवरी के 30 दिन बाद ये अपने-आप हट जाते हैं; ऑर्डर के पेज से कभी भी हटा सकते हैं।', 'The call’s words, its important points and its audio stay with the order, to settle "we never said that". They are deleted by themselves 30 days after delivery; you can delete them any time from the order page.')}</li>
            <li>{t('आवाज़ के बिना भी सब कुछ टाइप करके हो सकता है।', 'Everything also works by typing, without voice.')}</li>
          </ul>
        </section>
        {!sampleShop && <a className="btn btn-secondary" href="/app?sample"><I n="store" s={20} />{t('नमूना दुकान देखें (आपकी बही अलग रहती है)', 'Open the sample shop (your book stays separate)')}</a>}
      </div>
    </div>
  </div>;
}
