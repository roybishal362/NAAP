// Browser speech: hands-free listening session + spoken replies. Works with no API keys (Chrome / Edge / Android Chrome).

/* eslint-disable @typescript-eslint/no-explicit-any */
type SR = any;
const SRClass: any = typeof window !== 'undefined' ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition : undefined;

export const speechSupported = () => Boolean(SRClass);
export const ttsSupported = () => typeof window !== 'undefined' && 'speechSynthesis' in window;

export type ListenState = 'idle' | 'starting' | 'processing' | 'listening' | 'hearing' | 'paused' | 'denied' | 'unsupported' | 'error';

export type Rehear = (signal: AbortSignal, clip?: 'single'|'paired') => Promise<string | undefined>;
export interface SessionHandlers {
  onInterim: (text: string) => void;
  onFinal: (text: string, uncertain?: boolean, rehear?: Rehear) => void;
  onState: (s: ListenState, detail?: string) => void;
}

/**
 * A listening session that keeps going until stop() — Chrome ends recognition after a short silence,
 * so we restart it automatically. That lets a tailor speak measurement after measurement with both hands on the tape.
 */
export class VoiceSession {
  private rec: SR | null = null;
  private active = false;
  private paused = false;
  private lang: string;
  private h: SessionHandlers;
  private drained?: () => void;

  constructor(lang: string, h: SessionHandlers) { this.lang = lang; this.h = h; }

  start() {
    if (!SRClass) { this.h.onState('unsupported'); return; }
    this.active = true; this.paused = false;
    this.spin();
  }

  private spin() {
    if (!this.active || this.paused) return;
    const rec: SR = new SRClass();
    rec.lang = this.lang;
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    const current = () => this.active && this.rec === rec;
    rec.onstart = () => { if (current()) this.h.onState('listening'); };
    rec.onspeechstart = () => { if (current()) this.h.onState('hearing'); };
    rec.onspeechend = () => { if (current() && !this.paused) this.h.onState('listening'); };
    rec.onresult = (e: any) => {
      if (!current()) return;
      // A final result that lands after pause() is still her words from before Naap spoke (capture had stopped):
      // keep it. Only the live interim text is hidden while paused.
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) { const t = r[0].transcript.trim(); if (t) this.h.onFinal(t); }
        else interim += r[0].transcript;
      }
      if (!this.paused) this.h.onInterim(interim.trim());
    };
    rec.onerror = (e: any) => {
      if (!current()) return;
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { this.active = false; this.h.onState('denied'); }
      else if (e.error === 'no-speech' || e.error === 'aborted') { /* restart in onend */ }
      else { this.active = false; this.h.onState('error', e.error); }
    };
    rec.onend = () => {
      if (this.rec !== rec) return;
      this.rec = null; this.drained?.();
      this.h.onInterim('');
      if (this.active && !this.paused) setTimeout(() => { if (!this.rec) this.spin(); }, 250);
      // stop(), denial, and errors already publish their final state.
    };
    this.rec = rec;
    try { rec.start(); } catch { this.active = false; this.h.onState('error'); }
  }

  async drain() {
    if (!this.rec || !this.active || this.paused) return;
    this.paused = true;
    await new Promise<void>(resolve => {
      this.drained = resolve;
      try { this.rec.stop(); } catch { resolve(); }
      setTimeout(resolve, 1800);
    });
    this.drained = undefined;
  }
  /** Stop listening while the app is speaking, so it doesn't hear itself. */
  pause() { this.paused = true; try { this.rec?.stop(); } catch { /* ignore */ } this.h.onState('paused'); }
  resume() { if (!this.active) return; this.paused = false; this.spin(); }
  stop() { this.active = false; this.paused = false; try { this.rec?.stop(); } catch { /* ignore */ } this.h.onState('idle'); }
  setLang(lang: string) { this.lang = lang; }
  setHandlers(h: Partial<SessionHandlers>) { this.h = { ...this.h, ...h }; }
  get isActive() { return this.active; }
}

let voicesReady: Promise<SpeechSynthesisVoice[]> | null = null;
function voices(): Promise<SpeechSynthesisVoice[]> {
  if (!ttsSupported()) return Promise.resolve([]);
  if (!voicesReady) voicesReady = new Promise((res) => {
    const v = speechSynthesis.getVoices();
    if (v.length) return res(v);
    speechSynthesis.onvoiceschanged = () => res(speechSynthesis.getVoices());
    setTimeout(() => res(speechSynthesis.getVoices()), 1500);
  });
  return voicesReady;
}

/* ------------------------------------------------------------------ Naap's voice
   ONE voice, the same in Hindi and English, from the first word to the last.
   - Server voice (/api/voice/speak): the same neural speaker for both languages, cached per sentence.
   - The browser's own voice is used ONLY when the server voice has never worked in this session
     (no server voice set up, or offline from the start). Then it is the only voice, for every line.
   - Once the server voice has spoken, Naap never swaps to another voice halfway: a clip that fails is
     retried once, and if it still fails that line stays silent (it is on screen anyway). */
let speechGeneration = 0;
let serverVoice: boolean | undefined;          // undefined = not tried yet, false = this server has no voice
let heardServerVoice = false;                  // the server voice has played at least once: the voice is locked
let currentAudio: HTMLAudioElement | null = null;
let finishAudio: (() => void) | undefined;
const clips = new Map<string, Promise<string | null>>();   // sentence → object URL
const clipKey = (text: string, lang: string) => lang + '|' + text;

/** Which voice is speaking right now: lets the UI and the tests assert there is only one. */
const serverVoiceOff = () => serverVoice === false;
export const voiceEngine = (): 'server' | 'browser' => (heardServerVoice || serverVoice === true ? 'server' : 'browser');

function fetchClip(text: string, lang: 'hi' | 'en'): Promise<string | null> {
  const k = clipKey(text, lang);
  const known = clips.get(k);
  if (known) return known;
  const p = fetch('/api/voice/speak', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text, lang }), signal: AbortSignal.timeout(8000 + text.length * 60) })
    .then(async (r) => {
      // 501/404: this server has no natural voice, so stop asking. Anything else is a passing failure.
      if (r.status === 501 || r.status === 404) { serverVoice = false; return null; }
      if (!r.ok) return null;
      serverVoice = true;
      return URL.createObjectURL(await r.blob());
    })
    .catch(() => null);
  clips.set(k, p);
  void p.then((url) => { if (!url) clips.delete(k); });
  return p;
}

/** Fetch lines ahead of time so Naap answers without a pause. Harmless when no natural voice is set up. */
export function prepareSpeech(lines: string[], lang: 'hi' | 'en') {
  if (serverVoice === false || typeof fetch === 'undefined') return;
  for (const line of lines) for (const part of sentences(line)) void fetchClip(part, lang);
}

/** Long read-backs are spoken sentence by sentence: all parts download at once and the first plays within
 * a couple of seconds, instead of waiting for one long clip. Short lines stay whole. */
export function sentences(text: string): string[] {
  // The garment opening is reusable. Its audio can start while the changing measurements are synthesized.
  const garmentEnd = text.indexOf(' · ');
  if (garmentEnd > 0 && garmentEnd <= 30 && !/[.!?।,:]/u.test(text.slice(0,garmentEnd))) {
    return [text.slice(0,garmentEnd), ...sentences(text.slice(garmentEnd+3))];
  }
  if (text.length <= 90) return [text];
  const parts = text.split(/(?<=[।.?!])\s+/u).map((p) => p.trim()).filter(Boolean);
  return parts.length > 1 ? parts : [text];
}

/** Stop whatever Naap is saying (the tailor started talking, or the screen closed). */
export function stopSpeaking() {
  speechGeneration++;
  if (currentAudio) { currentAudio.pause(); finishAudio?.(); }
  if (ttsSupported()) speechSynthesis.cancel();
}

function rankVoice(v: SpeechSynthesisVoice) {
  const n = v.name.toLowerCase();
  if (/natural|neural|online/.test(n)) return 3;
  if (/google/.test(n)) return 2;
  if (/kalpana|hemant|desktop/.test(n)) return 0;
  return 1;
}

function playClip(url: string, generation: number): Promise<boolean> {
  return new Promise((res) => {
    if (generation !== speechGeneration) return res(true);
    const audio = new Audio(url);
    currentAudio = audio;
    const done = (ok: boolean) => { if (currentAudio === audio) { currentAudio = null; finishAudio = undefined; } res(ok); };
    finishAudio = () => done(true);
    audio.onended = () => done(true);
    audio.onerror = () => done(false);
    audio.play().catch(() => done(false));   // autoplay blocked: fall back to the browser voice
  });
}

/** Speak and resolve when finished. */
export async function speak(text: string, lang: 'hi' | 'en'): Promise<void> {
  const generation = ++speechGeneration;
  if (currentAudio) { currentAudio.pause(); finishAudio?.(); }
  if (ttsSupported()) speechSynthesis.cancel();
  if (serverVoice !== false && typeof fetch !== 'undefined') {
    const parts = sentences(text);
    const urls = parts.map((part) => fetchClip(part, lang));   // all parts download together
    let spoken = 0;
    for (let i = 0; i < parts.length; i++) {
      let url = await urls[i];
      if (generation !== speechGeneration) return;
      if (!url && !serverVoiceOff()) url = await fetchClip(parts[i], lang);   // one quick retry (the free service blinks)
      if (generation !== speechGeneration) return;
      if (url && await playClip(url, generation)) { heardServerVoice = true; spoken++; continue; }
      if (heardServerVoice) { spoken++; continue; }          // locked to one voice: skip this line, never switch voices
      break;                                                  // the server voice has never worked: browser voice for everything
    }
    if (generation !== speechGeneration || spoken === parts.length) return;
    text = parts.slice(spoken).join(' ');
  }
  if (heardServerVoice || !ttsSupported()) return;
  const vs = speechSynthesis.getVoices().length ? speechSynthesis.getVoices() : await voices();
  if (generation !== speechGeneration) return;
  const want = lang === 'hi' ? 'hi-IN' : 'en-IN';
  const candidates = vs.filter((v) => v.lang === want || v.lang.replace('_', '-').startsWith(lang));
  const voice = candidates.sort((a, b) => rankVoice(b) - rankVoice(a))[0];
  return new Promise((res) => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = voice?.lang ?? want;
    if (voice) u.voice = voice;
    u.rate = 1;
    // Some speech services omit the end event after a cancellation or device change.
    const limit = setTimeout(() => { if (generation === speechGeneration && speechSynthesis.speaking) speechSynthesis.cancel(); res(); }, Math.max(10000, text.length * 190));
    const finish = () => { clearTimeout(limit); res(); };
    u.onend = finish;
    u.onerror = finish;
    speechSynthesis.speak(u);
  });
}
