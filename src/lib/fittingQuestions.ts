import { normalize } from './parse.ts';
import type { Lang } from './format.ts';
import type { Specialist } from './fittingRouter.ts';

const questions = {
  measurement: ['Which measurement and final value should I write?', 'कौन सा नाप और उसकी आखिरी संख्या लिखूँ?'],
  design: ['Which design detail should I give the cutter?', 'कटिंग के लिए कौन सा डिज़ाइन लिखूँ?'],
  billing: ['Which charge is this, and what is the amount for the whole order?', 'यह किस चीज़ का शुल्क है और पूरे ऑर्डर की राशि कितनी है?'],
  garment: ['Which garment group does this instruction belong to?', 'यह निर्देश किस कपड़े के समूह के लिए है?'],
} as const;
export function fitClarification(words:string,lang:Lang) {
  const line=normalize(words);
  if (/^(?:(?:make it|keep it|thoda|थोड़ा|थोडा|थोड़ी|थोडी|a little|slightly|a bit) )*(?:short|shorter|short chahiye|chhota|chhoti|छोटा|छोटी)(?: चाहिए| chahiye| please)?$/u.test(line))
    return lang==='hi'?'बाजू छोटी करनी है या कपड़े की लंबाई? नाप का नाम और आखिरी संख्या बोलें।':'Shorter sleeves or a shorter garment? Say the measurement name and the final value.';
  if (/^(?:(?:keep|make|रखो|रखना) )?(?:u|v|यू|वी)(?: shape| आकार)?$/u.test(line))
    return lang==='hi'?'यह आगे का गला है या पीछे का? जैसे “आगे यू” बोलें।':'Is that the front or back neckline? Say, for example, “front U”.';
}
export type QuestionKind = keyof typeof questions;
export function questionText(kind:QuestionKind, lang:Lang) { return questions[kind][lang==='hi'?1:0]; }
export function questionChoices(roles:Specialist[]): QuestionKind[] {
  return roles.map(role=>role==='measurements'?'measurement':role);
}

/** Only engineering-approved questions for the actual unresolved domains may be spoken. */
export async function selectQuestion(text:string, choices:QuestionKind[], signal:AbortSignal):Promise<QuestionKind|undefined> {
  if (!choices.length || signal.aborted) return;
  if (choices.length===1) return choices[0];
  try {
    const r=await fetch('/api/ai/chat',{method:'POST',headers:{'Content-Type':'application/json'},signal,
      body:JSON.stringify({task:'clarify-fitting',q:text.slice(0,300),choices})});
    if (r.ok) {
      const {choice}=await r.json();
      if (choices.includes(choice)) return choice;
    }
  } catch { /* The same focused questions are available locally. */ }
  return choices[0];
}
