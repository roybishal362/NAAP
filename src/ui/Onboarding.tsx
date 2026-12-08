// First open: language, the shop's name (required: it heads every bill and message), an optional mic check, the privacy promise.
import { useState } from 'react';
import type { Settings } from '../app/settings.ts';
import { I } from './Icon.tsx';
import { tr } from './kit.tsx';

type Mic = 'idle' | 'asking' | 'ok' | 'denied' | 'none';

export function Onboarding({ s, set }: { s: Settings; set: (p: Partial<Settings>) => void }) {
  const lang = s.lang, t = tr(lang);
  const [name, setName] = useState(s.shopName);
  const [tailor, setTailor] = useState(s.tailorName ?? '');
  const [mic, setMic] = useState<Mic>('idle');
  const [tried, setTried] = useState(false);
  const checkMic = async () => {
    if (!navigator.mediaDevices?.getUserMedia) { setMic('none'); return; }
    setMic('asking');
    try { const st = await navigator.mediaDevices.getUserMedia({ audio: true }); st.getTracks().forEach((x) => x.stop()); setMic('ok'); }
    catch (e) { setMic(e instanceof DOMException && e.name === 'NotFoundError' ? 'none' : 'denied'); }
  };
  const ok = name.trim().length > 0;
  return <main className="onb">
    <div className="onb-cover">
      <span className="mark onb-mark"><b>न</b></span>
      <h1>{t('नाप', 'Naap')}</h1>
      <p>{t('बोलकर नाप लिखें। ऑर्डर, पैसा और डिलीवरी, सब एक बही में।', 'Speak the measurements. Orders, money and deliveries in one book.')}</p>
      <div className="onb-tape" aria-hidden="true" />
    </div>
    <form className="onb-body stack" onSubmit={(e) => { e.preventDefault(); setTried(true); if (ok) set({ shopName: name.trim(), tailorName: tailor.trim() || undefined, onboarded: true }); }}>
      <fieldset className="field"><legend>भाषा · Language</legend>
        <div className="onb-lang"><button type="button" aria-pressed={lang === 'hi'} onClick={() => set({ lang: 'hi', speechLang: 'hi-IN' })}><b>हिंदी</b><small>Hindi / Hinglish</small></button>
          <button type="button" aria-pressed={lang === 'en'} onClick={() => set({ lang: 'en', speechLang: 'en-IN' })}><b>English</b><small>अंग्रेज़ी</small></button></div></fieldset>
      <label className="field">{t('दुकान का नाम', 'Shop name')}
        <input value={name} required autoComplete="organization" maxLength={120} placeholder={t('जैसे, लक्ष्मी टेलर्स', 'e.g. Lakshmi Tailors')} onChange={(e) => setName(e.target.value)} aria-invalid={tried && !ok} />
        <small className={tried && !ok ? 'late-t' : ''}>{tried && !ok ? t('दुकान का नाम ज़रूरी है: यह हर बिल और संदेश पर आता है।', 'The shop name is needed: it heads every bill and message.') : t('हर बिल और ग्राहक के संदेश पर यही नाम आएगा।', 'This name heads every bill and customer message.')}</small></label>
      <label className="field">{t('आपका नाम', 'Your name')} <input value={tailor} autoComplete="name" maxLength={80} onChange={(e) => setTailor(e.target.value)} /><small>{t('ज़रूरी नहीं', 'Optional')}</small></label>
      <div className="card card-pad stack onb-mic">
        <div className="hstack"><I n="mic" s={24} /><b>{t('माइक जाँचें', 'Check the microphone')}</b><span className="spacer" />
          {mic === 'ok' ? <span className="chip chip-ok"><I n="check" s={16} />{t('ठीक है', 'Works')}</span>
            : <button type="button" className="btn btn-secondary btn-sm" onClick={() => void checkMic()} disabled={mic === 'asking'}>{mic === 'asking' ? t('पूछ रहे हैं…', 'Asking…') : t('जाँचें', 'Check')}</button>}</div>
        {mic === 'denied' && <p className="due-t">{t('माइक की इजाज़त नहीं मिली। ब्राउज़र में पते के पास ताले पर दबाएँ → माइक्रोफ़ोन → इजाज़त दें। तब तक टाइप करके भी सब होता है।', 'Microphone not allowed. Tap the lock next to the address → Microphone → Allow. Typing works meanwhile.')}</p>}
        {mic === 'none' && <p className="due-t">{t('इस डिवाइस पर माइक नहीं मिला। टाइप करके सब हो सकता है।', 'No microphone found on this device. Everything works by typing.')}</p>}
      </div>
      <p className="t-meta onb-privacy"><I n="lock" s={16} /> {t('आपकी बही सिर्फ़ इसी फ़ोन में रहती है। फिटिंग में आवाज़ पहचान के लिए Groq को जाती है और वहाँ रखी नहीं जाती। पूरी जानकारी सेटिंग में।', 'Your book stays only on this phone. During a fitting your voice goes to Groq for recognition and is not kept. Details in Settings.')}</p>
      <button className="btn btn-primary btn-lg btn-block" type="submit">{t('बही खोलें', 'Open my book')}<I n="arrow-r" s={20} /></button>
      <div className="hstack onb-links"><a className="btn btn-quiet" href="/?sample"><I n="store" s={20} />{t('पहले नमूना दुकान देखें', 'See a sample shop first')}</a>
        <a className="btn btn-quiet" href="/?demo"><I n="play" s={20} />{t('1 मिनट का डेमो', '1-minute demo')}</a></div>
    </form>
  </main>;
}
