import { useEffect, useState } from 'react';
import type { Studio } from '../lib/billing.ts';
import type { Lang } from '../lib/format.ts';
import { sampleShop, storageKey } from '../lib/workspace.ts';
export const SAMPLE_SHOP = {
  hi: { shopName: 'तारा टेलर्स', tailorName: 'तारा देवी', shopAddress: 'दुकान 7, काली मंदिर के सामने, मेन रोड' },
  en: { shopName: 'Tara Tailors', tailorName: 'Tara Devi', shopAddress: 'Shop 7, opposite Kali Mandir, Main Road' },
  shopPhone: '98••• ••417',
};

export interface Settings extends Studio { upiId?: string; brand?: string; lastBackupAt?: number; voiceEngine?: 'local'|'groq'; micDevice?:string; lang: Lang; speechLang: string; speakingPreferenceVersion?: 1; onboarded: boolean }
const KEY = storageKey('naap.settings.v1', 'settings');
const sampleLang = typeof location !== 'undefined' && new URLSearchParams(location.search).get('lang') === 'en' ? 'en' : 'hi';
const DEFAULTS: Settings = sampleShop
  ? { ...SAMPLE_SHOP[sampleLang], shopPhone:SAMPLE_SHOP.shopPhone, lang:sampleLang, speechLang:'auto', onboarded:true }
  : { shopName:'', lang:'hi', speechLang:'auto', onboarded:false };

export { speechLocales as SPEECH_LANGS } from '../../api/voice/_languages.js';

export function readSettings(): Settings {
  try {
    // Older versions also stored a textile theme; those keys are simply ignored now.
    const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
    const settings = { ...DEFAULTS, ...saved };
    // Older onboarding stored the screen choice as the microphone language.
    if (!saved.speakingPreferenceVersion && saved.speechLang === saved.lang+'-IN') settings.speechLang='auto';
    return { ...settings, speakingPreferenceVersion:1 };
  } catch { return { ...DEFAULTS, speakingPreferenceVersion:1 }; }
}

export function useSettings(): [Settings, (p: Partial<Settings>) => void] {
  const [s, setS] = useState<Settings>(readSettings);
  useEffect(() => { localStorage.setItem(KEY, JSON.stringify(s)); }, [s]);
  return [s, (p) => setS((prev) => ({ ...prev, ...p }))];
}
