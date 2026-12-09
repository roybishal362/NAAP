import { VoiceSession, speechSupported, type SessionHandlers } from './speech.ts';
import { Utterances, wave } from './utterances.ts';

function localCapture() {
  return typeof window !== 'undefined' && typeof navigator.mediaDevices?.getUserMedia === 'function' && typeof window.AudioContext === 'function' && typeof window.AudioWorkletNode === 'function';
}
export const fittingSupported = () => localCapture() || speechSupported();
let probe: Promise<boolean> | undefined;
export function warmFittingVoice() {
  if (!localCapture()) return Promise.resolve(false);
  if (!probe) {
    probe = fetch('/api/voice/status',{signal:AbortSignal.timeout(90000)})
      .then(async r => r.ok && (await r.json()).local === true).catch(()=>false);
    void probe.then(() => { setTimeout(()=>{probe=undefined;},30000); });
  }
  return probe;
}
export type VoiceEngine = 'local'|'groq';
export type EngineStatus = VoiceEngine|'browser'|'fallback'|'cloud-busy';
export type VoiceOptions = {groq:boolean;captions:{hi:boolean;en:boolean}};
export const offlineOptions:VoiceOptions = {groq:false,captions:{hi:false,en:false}};
export async function voiceOptions():Promise<VoiceOptions> {
  try {
    const res=await fetch('/api/voice/providers');
    if (res.ok) { const data=await res.json(); if (data.captions) return data; }
  } catch { /* The browser service remains available on static hosts. */ }
  return offlineOptions;
}
const delay = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

export class FittingVoice {
  private lang: string;
  private h: SessionHandlers;
  private active = false;
  private failed = false;
  private paused = false;
  private abort = new AbortController();
  private browser?: VoiceSession;
  private available = Promise.resolve(false);
  private engine:VoiceEngine;
  private onEngine:(engine:EngineStatus)=>void;
  private deviceId?: string;
  private showLevel: (level:number)=>void;
  private levelFrames = 0;
  private captions = false;
  private captionBusy = false;
  private phrase = 0;
  private captionPhrase = -1;
  private lastCaption = 0;
  private stream?: MediaStream;
  private context?: AudioContext;
  private node?: AudioWorkletNode;
  private source?: MediaStreamAudioSourceNode;
  private boundary?: () => void;
  private draining?: Promise<void>;
  private queue: Promise<void> = Promise.resolve();
  private count = 0;
  private previousClip?: { frames: Float32Array[]; end: number };
  clearAudioContext() { this.previousClip = undefined; }
  private lastSound = Date.now();
  private browserHearing = false;
  private cloudDown = false;
  private switchedLocal = false;
  private segments = new Utterances(frames => this.enqueue(frames));
  private engineChoice: Promise<VoiceEngine>;
  /** engine may be a promise: the mic must open inside the tap, before the server has said whether Groq is on. */
  constructor(lang: string, handlers: SessionHandlers, engine:VoiceEngine|Promise<VoiceEngine>='local', onEngine:(engine:EngineStatus)=>void=()=>{}, deviceId?:string, showLevel:(level:number)=>void=()=>{}) {
    this.lang = lang; this.h = handlers; this.onEngine=onEngine; this.deviceId=deviceId; this.showLevel=showLevel;
    this.engineChoice = Promise.resolve(engine).catch(() => 'local' as VoiceEngine);
    this.engine = typeof engine === 'string' ? engine : 'local';
  }
  get isActive() { return this.active; }
  get hasFailed() { return this.failed; }
  // Browser recognition owns its acoustic processing. Raw capture can listen during playback on devices with AEC.
  get canInterrupt() { return !this.browser && this.stream?.getAudioTracks()[0]?.getSettings().echoCancellation === true; }
  get quiet() { return this.active && !this.paused && !this.count && !this.browserHearing && !this.segments.hearing && Date.now()-this.lastSound >= 660; }
  setHandlers(h: Partial<SessionHandlers>) { this.h = {...this.h,...h}; }
  async start() {
    this.active = true;
    this.h.onState('starting');
    this.available = warmFittingVoice();
    void voiceOptions().then(v=>{ this.captions=v.captions[this.lang.startsWith('hi')?'hi':'en']; });
    if (!localCapture()) { this.startBrowser(); return; }
    const capturing = this.capture();
    this.engine = await this.engineChoice;
    this.onEngine(this.engine);
    await capturing;
    if (this.engine==='local' && !await this.available && this.active) {
      this.releaseCapture();
      this.startBrowser();
    }
  }
  private startBrowser() {
      this.onEngine('browser');
      this.browser = new VoiceSession(this.lang,{
        onFinal: t => { this.lastSound = Date.now(); this.h.onFinal(t); },
        onInterim: t => { if (t) this.lastSound = Date.now(); this.h.onInterim(t); },
        onState: (s, detail) => {
          if (this.browserHearing || s === 'hearing') this.lastSound = Date.now();
          this.browserHearing = s === 'hearing';
          if (['unsupported','denied','error'].includes(s)) { this.active = false; this.failed = true; }
          this.h.onState(s, detail);
        },
      });
      this.browser.start();
  }
  private async capture() {
    try {
      // Resume within the mic tap. Mobile browsers can suspend a context first opened after a permission prompt.
      const ctx = this.context = new AudioContext({sampleRate:16000});
      const audioReady = Promise.all([ctx.audioWorklet.addModule('/fitting-audio.js'),ctx.resume()]);
      void audioReady.catch(()=>{});
      const stream = await navigator.mediaDevices.getUserMedia({audio:{deviceId:this.deviceId ? {ideal:this.deviceId} : undefined,channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
      if (!this.active) { stream.getTracks().forEach(t => t.stop()); return; }
      this.stream = stream;
      await audioReady;
      if (!this.active) return;
      const node = this.node = new AudioWorkletNode(ctx,'fitting-audio');
      node.port.onmessage = ({data}) => {
        if (data === 'flushed') { this.boundary?.(); return; }
        if (!this.active || this.paused || !(data instanceof Float32Array)) return;
        if (++this.levelFrames % 3 === 0) {
          let sum=0; for (const sample of data) sum+=sample*sample;
          const db=20*Math.log10(Math.max(.0001,Math.sqrt(sum/data.length)));
          this.showLevel(Math.max(0,Math.min(1,(db+60)/55)));
        }
        const before = this.segments.hearing;
        this.segments.push(data);
        if (this.segments.hearing) {
          if (this.segments.lastFrameVoiced) this.lastSound = Date.now();
          if (this.captions && !this.captionBusy && this.segments.frameCount>=17 && this.lastSound-this.lastCaption>=850)
            void this.caption();
        }
        if (before !== this.segments.hearing) this.state();
      };
      this.source = ctx.createMediaStreamSource(stream);
      this.source.connect(node); node.connect(ctx.destination);
      stream.getAudioTracks()[0].onended = () => this.fail('error');
      this.state();
    } catch (e) {
      if (!this.active) return;
      if (e instanceof DOMException && e.name === 'NotAllowedError') this.fail('denied');
      else if ((this.engine==='groq' || await this.available) && this.active) this.fail('error');
    }
  }
  private state() {
    if (this.active && !this.paused)
      this.h.onState(this.segments.hearing ? 'hearing' : this.count ? 'processing' : 'listening');
  }
  private async caption() {
    this.captionBusy=true; this.lastCaption=Date.now();
    const phrase=this.phrase;
    try {
      const res=await fetch('/api/voice/caption?lang='+this.lang.slice(0,2),{method:'POST',headers:{'Content-Type':'audio/wav'},
        body:wave(this.segments.recentFrames(),16000),signal:this.abort.signal});
      if (res.status===422 || res.status===503) this.captions=false;
      if (!res.ok) return;
      const {text}=await res.json();
      if (text && this.active && !this.paused && phrase===this.phrase) {
        this.captionPhrase=phrase;
        this.h.onInterim(text);
      }
    } catch { /* Final recognition is independent of live captions. */ }
    finally { this.captionBusy=false; }
  }
  private enqueue(frames: Float32Array[]) {
    const phrase=this.phrase++;
    const rate = this.context!.sampleRate;
    const body = wave(frames, rate);
    const end = performance.now(), start = end - (body.byteLength - 44) / (2 * rate) * 1000;
    const prior = this.previousClip;
    this.previousClip = frames.length <= 85 ? {frames,end} : undefined;
    const pair = prior && start-prior.end < 2400 && frames.length+prior.frames.length <= 150 ? prior : undefined;
    const rehear = pair || this.captions ? async (signal: AbortSignal, clip: 'single'|'paired' = 'paired') => {
      const combined = clip === 'paired';
      if (combined && !pair) return;
      const endpoint = combined && this.engine === 'groq' ? 'transcribe' : this.captions ? 'caption' : undefined;
      if (!endpoint || this.cloudDown || !this.active) return;
      const response = await fetch('/api/voice/'+endpoint+'?lang='+this.lang.slice(0,2)+'&engine='+this.engine, {
        method:'POST', headers:{'Content-Type':'audio/wav'}, body:combined && pair ? wave([...pair.frames,...frames],rate) : body,
        signal:AbortSignal.any([signal,this.abort.signal])
      });
      if (response.ok) return (await response.json()).text as string | undefined;
    } : undefined;
    this.count++; this.state();
    this.queue = this.queue.then(async () => {
      if (!this.cloudDown && !this.switchedLocal) this.engine = await this.engineChoice;
      if (!this.active || this.cloudDown || this.engine==='local' && !await this.available) return;
      for (let attempt = 0; ; attempt++) {
        let r: Response;
        try { r = await fetch('/api/voice/transcribe?lang='+this.lang.slice(0,2)+'&engine='+this.engine,{
          method:'POST',headers:{'Content-Type':'audio/wav'},body,signal:this.abort.signal,
        }); } catch (e) {
          if (!this.active || this.abort.signal.aborted) throw e;
          if (attempt < 2) { await delay(600*(attempt+1)); continue; }
          // The network dropped for a few seconds: carry on with the browser instead of ending the fitting.
          if (this.engine === 'groq' && this.switchToBrowser()) return;
          throw e;
        }
        if (!r.ok && this.engine==='groq') {
          // A busy cloud (429) or a hiccup (5xx): wait briefly, at most about 3 s in all, never a long stall.
          if ((r.status === 429 || r.status >= 500) && attempt < 2) {
            const wait = Number(r.headers.get('retry-after'));
            await delay(Math.min(1500, wait > 0 ? wait * 1000 : 700)); continue;
          }
          if (await this.available) { this.engine='local'; this.switchedLocal=true; this.onEngine('fallback'); continue; }
          // No recognizer on this server (Vercel): carry on with the browser's own speech service.
          if (this.switchToBrowser()) return;
          throw new Error('Cloud recognition unavailable');
        }
        if (r.status >= 500 && attempt < 2) { await delay(700); continue; }
        if (r.status === 429 && attempt < 40) { await delay(500); continue; }
        if (!r.ok) throw new Error('Transcription failed');
        const {text,uncertain} = await r.json();
        if (this.active && typeof text==='string') {
          this.h.onFinal(text, uncertain === true, rehear);
          if (this.captionPhrase===phrase) this.h.onInterim('');
        }
        break;
      }
    }).catch(() => { if (this.active) this.fail('error'); }).finally(() => { this.count--; this.state(); });
  }
  /** The cloud recognizer gave up mid-fitting: keep listening through the browser instead of stopping. */
  private switchToBrowser() {
    if (!this.active || this.browser) return Boolean(this.browser);
    if (!speechSupported()) return false;
    this.cloudDown = true;
    this.releaseCapture();
    this.h.onInterim('');
    this.startBrowser();
    this.onEngine('cloud-busy');
    return true;
  }
  private fail(state: 'denied'|'error') { this.failed = true; this.stop(); this.h.onState(state); }
  /** Hold capture, transcribe the final partial phrase, then let review use the updated draft. */
  async drain() {
    if (this.draining) return this.draining;
    this.draining = this.finishCapture();
    try { await this.draining; } finally { this.draining = undefined; }
  }
  private async finishCapture() {
    if (this.browser) { this.paused = true; await this.browser.drain(); return; }
    if (this.node && !this.paused) {
      this.source?.disconnect();
      await new Promise<void>(resolve => { this.boundary = resolve; this.node!.port.postMessage('flush'); setTimeout(resolve,180); });
      this.boundary = undefined;
      this.segments.flush();
    }
    this.pause();
    await this.queue;
  }
  pause() { this.phrase++; this.h.onInterim(''); this.paused = true; this.browser?.pause(); this.source?.disconnect(); this.h.onState('paused'); }
  resume() {
    if (!this.active || !this.paused) return;
    this.paused = false;
    if (this.browser) this.browser.resume();
    else { if (this.node) this.source?.connect(this.node); this.state(); }
  }
  stop() {
    this.clearAudioContext();
    this.active = false; this.abort.abort(); this.browser?.stop();
    this.releaseCapture();
    this.h.onInterim(''); this.h.onState('idle');
  }
  private releaseCapture() {
    this.showLevel(0);
    this.source?.disconnect(); this.node?.disconnect(); this.node?.port.close(); this.boundary?.();
    this.stream?.getTracks().forEach(t => t.stop());
    if (this.context && this.context.state !== 'closed') void this.context.close().catch(()=>{});
    this.node = undefined; this.source = undefined; this.stream = undefined; this.context = undefined;
  }
}
