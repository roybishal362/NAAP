import { isTextile, previewId, type Theme } from './themes.ts';
import { useEffect, useState } from 'react';
import type { Studio } from '../lib/billing.ts';
import type { Lang } from '../lib/format.ts';

export interface Settings extends Studio { voiceEngine?: 'local'|'groq'; micDevice?:string; lang: Lang; speechLang: string; onboarded: boolean; theme: Theme; accent?: string; themeChosen?: boolean }
const KEY = previewId ? 'naap.preview.settings.' + previewId : 'naap.settings.v1';
const DEFAULTS: Settings = previewId
  ? { shopName:'Tara Silai Studio', tailorName:'Tara Shah', shopAddress:'12, Gulab Lane', shopPhone:'00000 00001', lang:'en', speechLang:'hi-IN', onboarded:true, theme:previewId }
  : { shopName:'', lang:'hi', speechLang:'hi-IN', onboarded:false, theme:'banarasi' };

export const SPEECH_LANGS = [
  { code: 'hi-IN', label: 'हिंदी / Hinglish' },
  { code: 'en-IN', label: 'English (India)' },
];

function load(): Settings {
  try {
    const saved: Settings = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
    const lang = previewId && new URLSearchParams(location.search).get('lang');
    if (lang==='en' || lang==='hi') saved.lang=lang;
    if (saved.theme !== 'plain' && !isTextile(saved.theme)) saved.theme = DEFAULTS.theme;
    // The plain green was only ever a default; a studio that never chose a look gets the textile one.
    if (!previewId && !saved.themeChosen && saved.theme === 'plain') saved.theme = DEFAULTS.theme;
    return saved;
  } catch { return DEFAULTS; }
}

export function useSettings(): [Settings, (p: Partial<Settings>) => void] {
  const [s, setS] = useState<Settings>(load);
  useEffect(() => { localStorage.setItem(KEY, JSON.stringify(s)); }, [s]);
  return [s, (p) => setS((prev) => ({ ...prev, ...p }))];
}
