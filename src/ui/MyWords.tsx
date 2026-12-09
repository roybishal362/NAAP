// Settings → "My words": the shop's own names for the measurements. Nobody has to change how they speak or write:
// teach Naap "ghera" for chest, and "ghera 36" is understood and shown as the shop's word.
import { useState } from 'react';
import { FIELDS, type FieldKey } from '../lib/vocab.ts';
import { getMyWords, setMyWords, type MyWords } from '../lib/words.ts';
import type { Lang } from '../lib/format.ts';

const ORDER: FieldKey[] = ['chest', 'waist', 'hip', 'shoulder', 'length', 'half_length', 'sleeve_length', 'sleeve_round', 'armhole', 'neck_front', 'neck_back', 'neck', 'bottom', 'thigh', 'knee', 'calf', 'wrist', 'stomach', 'back_width', 'cuff', 'inseam', 'rise', 'collar', 'upper_chest', 'point'];
const BY = Object.fromEntries(FIELDS.map((f) => [f.key, f]));
const split = (s: string) => [...new Set(s.split(/[,\n،]/).map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean))];

export function MyWordsCard({ lang }: { lang: Lang }) {
  const t = (hi: string, en: string) => (lang === 'hi' ? hi : en);
  const [words, setWords] = useState<MyWords>(getMyWords);
  const save = (key: FieldKey, patch: { also?: string[]; show?: string }) => {
    const prev = words[key] ?? { also: [] };
    const next: MyWords = { ...words };
    const merged = { also: patch.also ?? prev.also, show: { ...prev.show, ...(patch.show !== undefined ? { [lang]: patch.show.trim() || undefined } : {}) } };
    if (!merged.also.length && !merged.show.hi && !merged.show.en) delete next[key]; else next[key] = merged;
    setWords(next); setMyWords(next);
  };
  const count = Object.keys(words).length;
  return <section className="card card-pad stack">
    <h2 className="t-section">{t('मेरे शब्द', 'My words')}{count > 0 && <span className="t-meta"> · {count}</span>}</h2>
    <p className="t-meta">{t('हर दर्ज़ी के अपने शब्द होते हैं। जो आप कहते हैं, वही लिखिए: Naap समझेगा और उसी शब्द में दिखाएगा। बोलने का तरीका बदलने की ज़रूरत नहीं।', 'Every tailor has their own words. Write the ones you use: Naap will understand them and show them back the same way. You never have to change how you speak.')}</p>
    <details>
      <summary className="btn btn-secondary btn-sm" style={{ display: 'inline-flex' }}>{t('शब्द जोड़ें या बदलें', 'Add or change words')}</summary>
      <div className="mywords">
        {ORDER.map((k) => {
          const w = words[k];
          return <div className="mw-row" key={k}>
            <b>{lang === 'hi' ? BY[k].hi : BY[k].en}<small>{lang === 'hi' ? BY[k].en : BY[k].hi}</small></b>
            <label>{t('स्क्रीन पर नाम', 'Show as')}
              <input defaultValue={w?.show?.[lang] ?? ''} placeholder={lang === 'hi' ? BY[k].hi : BY[k].en} maxLength={30}
                onBlur={(e) => save(k, { show: e.target.value })} /></label>
            <label>{t('और मैं कहता/कहती हूँ', 'Other words I say')}
              <input defaultValue={(w?.also ?? []).join(', ')} placeholder={t('जैसे: घेरा, ghera', 'e.g. ghera, dhad')} maxLength={120}
                onBlur={(e) => save(k, { also: split(e.target.value) })} /></label>
          </div>;
        })}
      </div>
    </details>
  </section>;
}
