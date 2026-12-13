// Sarvam Saaras v4 speech-to-text (docs.sarvam.ai, checked 13 Dec 2026): built for Indian languages and code-mixed
// speech, writes numbers as digits, and takes up to 50 "keyterms" to bias recognition toward a domain's words.
// ₹0.49 a minute of audio, billed per second. Audio is sent in memory and never stored by Naap.

/** The tailoring words a shop says all day (≤ 50 terms, ≤ 64 characters each). */
export const TAILOR_KEYTERMS = [
  'छाती', 'कमर', 'कंधा', 'बाजू', 'लंबाई', 'मुड्ढा', 'गला', 'आगे का गला', 'पीछे का गला', 'मोहरी', 'हिप', 'सीट', 'जांघ',
  'घुटना', 'कलाई', 'बाजू गोलाई', 'साढ़े', 'सवा', 'पौने', 'इंच', 'ब्लाउज़', 'कुर्ती', 'सलवार', 'पैंट', 'ब्लेज़र', 'कोट',
  'शर्ट', 'लहंगा', 'पेटीकोट', 'प्रिंसेस कट', 'पान गला', 'डोरी', 'लटकन', 'कप', 'लेस', 'अस्तर', 'प्लीट', 'एडवांस',
  'डिलीवरी', 'ट्रायल', 'तारीख', 'सिलाई', 'नाप', 'चेस्ट', 'वेस्ट', 'शोल्डर', 'स्लीव', 'इनसीम', 'फिटिंग', 'रेशम',
];

/** One short WAV phrase → { text } (throws with .status on failure). mode: transcribe | codemix. */
export async function sarvamTranscribe(audio, { key, lang = 'hi', mode = 'transcribe', timeout = 12000 } = {}) {
  const form = new FormData();
  form.set('file', new Blob([audio], { type: 'audio/wav' }), 'phrase.wav');
  form.set('model', 'saaras:v4');
  form.set('mode', mode);
  form.set('language_code', lang === 'en' ? 'en-IN' : lang === 'auto' ? 'unknown' : 'hi-IN');
  form.set('keyterms', JSON.stringify(TAILOR_KEYTERMS));
  const r = await fetch('https://api.sarvam.ai/speech-to-text', {
    method: 'POST', headers: { 'api-subscription-key': key }, body: form, signal: AbortSignal.timeout(timeout),
  });
  if (!r.ok) throw Object.assign(new Error('sarvam ' + r.status), { status: r.status, retryAfter: r.headers.get('retry-after') });
  const j = await r.json();
  if (typeof j.transcript !== 'string') throw Object.assign(new Error('sarvam: no transcript'), { status: 502 });
  return { text: j.transcript, engine: 'sarvam', language: j.language_code ?? undefined };
}
