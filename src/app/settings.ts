import { useEffect, useState } from 'react';
import type { Studio } from '../lib/billing.ts';
import type { Lang } from '../lib/format.ts';
import { sampleShop, storageKey } from '../lib/workspace.ts';
import { SAMPLE_SHOP } from './sampleData.ts';

export interface Settings extends Studio { upiId?: string; brand?: string; lastBackupAt?: number; voiceEngine?: 'local'|'groq'; micDevice?:string; lang: Lang; speechLang: string; onboarded: boolean }
const KEY = storageKey('naap.settings.v1', 'settings');
const DEFAULTS: Settings = sampleShop
  ? { ...SAMPLE_SHOP.hi, shopPhone:SAMPLE_SHOP.shopPhone, lang:'hi', speechLang:'hi-IN', onboarded:true }
  : { shopName:'', lang:'hi', speechLang:'hi-IN', onboarded:false };

export const SPEECH_LANGS = [
  { code: 'hi-IN', label: 'हिंदी / Hinglish' },
  { code: 'en-IN', label: 'English (India)' },
];

function load(): Settings {
  try {
    // Older versions also stored a textile theme; those keys are simply ignored now.
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
  } catch { return DEFAULTS; }
}

export function useSettings(): [Settings, (p: Partial<Settings>) => void] {
  const [s, setS] = useState<Settings>(load);
  useEffect(() => { localStorage.setItem(KEY, JSON.stringify(s)); }, [s]);
  return [s, (p) => setS((prev) => ({ ...prev, ...p }))];
}
