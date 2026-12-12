import { recognitionLanguage } from '../api/voice/_languages.js';
import express from 'express';
import { answerChat } from '../api/ai/chat.js';
import { answerAgents } from '../api/ai/agents.js';
import { keysFrom } from '../api/ai/_llm.js';
import { whisperReading } from '../api/voice/transcribe.js';
import { rateLimited } from '../api/voice/_guard.js';
import { cloudflareConfigured, cloudflareWhisper, reserveCloudflare, wavSeconds } from '../api/voice/_cloudflare.js';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { parseEnv } from 'node:util';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const file = name => fileURLToPath(new URL(name,import.meta.url));
const envFile = file('../.env');
const key = process.env.GROQ_API_KEY?.trim() || (existsSync(envFile) && parseEnv(readFileSync(envFile,'utf8')).GROQ_API_KEY?.trim());
// Keys are read when needed, so a key pasted into .env works after a restart without code changes.
function envKey(name) {
  const direct = process.env[name]?.trim();
  if (direct) return direct;
  const path = process.env.NAAP_ENV_FILE || envFile;
  try { return existsSync(path) ? parseEnv(readFileSync(path,'utf8'))[name]?.trim() || '' : ''; } catch { return ''; }
}
const cfEnv = () => ({ CF_ACCOUNT_ID: envKey('CF_ACCOUNT_ID'), CF_API_TOKEN: envKey('CF_API_TOKEN'), CF_DAILY_MINUTES: envKey('CF_DAILY_MINUTES') || undefined });
const hasCaptions = lang => existsSync(file('../.voice-model/captions-'+lang+'/am/final.mdl'));

function speechWorker(script) {
  let worker, startup, pending, idleTimer;
  function releaseLater() {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => { if (!pending) worker?.kill(); }, 10 * 60_000);
    idleTimer.unref();
  }
  function ready() {
    if (startup) return startup;
    const child = spawn(process.env.NAAP_PYTHON || (process.platform === 'win32' ? 'python' : 'python3'), ['-u', script],
      { stdio: ['pipe','pipe','ignore'], windowsHide: true });
    worker = child;
    startup = new Promise((resolve, reject) => {
      const timeout = setTimeout(() => child.kill(), 90_000);
      let running = false;
      function failed() {
        clearTimeout(timeout);
        if (worker !== child) return;
        startup = worker = undefined;
        pending?.reject(new Error('Speech worker stopped'));
        pending = undefined;
        reject(new Error('Local recognizer unavailable'));
      }
      child.on('error', failed);
      child.on('exit', failed);
      child.stdin.on('error', () => child.kill());
      createInterface({ input: child.stdout }).on('line', line => {
        if (worker !== child) return;
        let result;
        try { result = JSON.parse(line); } catch { child.kill(); return; }
        if (!running && result.ready) {
          running = true; clearTimeout(timeout); releaseLater(); resolve(); return;
        }
        if (!pending) return;
        const job = pending;
        pending = undefined;
        if (typeof result.text === 'string') job.resolve(result.text);
        else job.reject(new Error('Audio could not be read'));
        releaseLater();
      });
    });
    return startup;
  }
  async function request(job, limit = 90_000) {
    await ready();
    if (pending) throw Object.assign(new Error('Worker busy'),{status:429});
    return new Promise((resolve,reject) => {
      const timer = setTimeout(() => worker?.kill(),limit);
      pending = {resolve: text=>{clearTimeout(timer);resolve(text);},reject: e=>{clearTimeout(timer);reject(e);}};
      worker.stdin.write(JSON.stringify(job)+'\n');
    });
  }
  const transcribe = (audio,lang) => request({audio:audio.toString('base64'),lang});
  return {ready,transcribe,request};
}

const local = speechWorker(file('./transcribe.py'));
const captions = speechWorker(file('./captions.py'));
// The free voice runs several sentences at once, each tagged with an id (see speak.py).
function voiceProcess(script) {
  let child, starting, seq = 0, idle;
  const jobs = new Map();
  function start() {
    if (starting) return starting;
    const proc = spawn(process.env.NAAP_PYTHON || (process.platform === 'win32' ? 'python' : 'python3'), ['-X', 'utf8', '-u', script],
      { stdio: ['pipe','pipe','ignore'], windowsHide: true });
    child = proc;
    starting = new Promise((resolve, reject) => {
      const timeout = setTimeout(() => proc.kill(), 30_000);
      const failed = () => {
        clearTimeout(timeout);
        if (child !== proc) return;
        child = starting = undefined;
        for (const job of jobs.values()) { clearTimeout(job.timer); job.reject(Object.assign(new Error('Voice stopped'),{status:503})); }
        jobs.clear();
        reject(new Error('Voice unavailable'));
      };
      proc.on('error', failed);
      proc.on('exit', failed);
      proc.stdin.on('error', () => proc.kill());
      createInterface({ input: proc.stdout }).on('line', line => {
        let message;
        try { message = JSON.parse(line); } catch { return; }
        if (message.ready) { clearTimeout(timeout); resolve(); return; }
        const job = jobs.get(message.id);
        if (!job) return;
        jobs.delete(message.id);
        clearTimeout(job.timer);
        if (typeof message.audio === 'string') job.resolve(Buffer.from(message.audio, 'base64'));
        else { console.warn('Naap voice failed:', String(message.kind || 'unknown')); job.reject(Object.assign(new Error('Voice unavailable'),{status:503})); }
      });
    });
    starting.catch(() => {});
    return starting;
  }
  async function say(text, voice, rate) {
    await start();
    clearTimeout(idle);
    idle = setTimeout(() => { if (!jobs.size) child?.kill(); }, 10 * 60_000);
    idle.unref();
    const id = ++seq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { jobs.delete(id); reject(Object.assign(new Error('Voice timeout'),{status:503})); }, 25_000);
      jobs.set(id, { resolve, reject, timer });
      child.stdin.write(JSON.stringify({ id, text, voice, rate }) + '\n');
    });
  }
  return { say, start };
}
const voiceWorker = voiceProcess(file('./speak.py'));
function voiceWarm() { if (process.env.NAAP_FREE_VOICE !== '0') voiceWorker.start().catch(() => {}); }
export function voiceMiddleware() {
  const app = express();
  app.disable('x-powered-by');
  app.use(voiceApi);
  return app;
}
export function aiMiddleware() { const app = express(); app.disable('x-powered-by'); app.use(aiApi); return app; }
export const voiceApi = express.Router();
/** Ask-Naap fallback for the self-hosted server and `vite preview`, behind the same Host/Origin checks as voice. */
export const aiApi = express.Router();
// A page on another site can point its own name at 127.0.0.1 (DNS rebinding) so that Origin and Host match.
// Only names this server is really reached by are accepted: localhost, the loopback addresses, and NAAP_HOSTS.
const HOSTS = new Set(['localhost','127.0.0.1','[::1]',...(process.env.NAAP_HOSTS ?? '').split(',').map(h => h.trim().toLowerCase()).filter(Boolean)]);
function localOnly(req,res,next) {
  const hostName = (req.get('host') ?? '').toLowerCase().replace(/:\d+$/, '');
  if (!HOSTS.has(hostName)) return res.sendStatus(403);
  const origin = req.get('origin');
  if (origin && !URL.canParse(origin)) return res.sendStatus(403);
  if (origin && new URL(origin).host !== req.get('host')) return res.sendStatus(403);
  // A browser always sends Origin on a POST; a POST without one is a script using the shop's key.
  if (req.method === 'POST' && !origin) return res.sendStatus(403);
  res.set('Cache-Control','no-store'); next();
}
voiceApi.use(localOnly);
aiApi.use(localOnly);
// The shared limiter in api/voice/_guard.js: 12 questions a minute per address, as on Vercel.
aiApi.post('/chat', (req,res) => rateLimited(req, 12) ? res.status(429).json({error:'Too many requests'}) : answerChat(req, res, key || undefined));
// The agent pipeline (api/ai/agents.js): every account's key from .env, read per request so a pasted key works at once.
aiApi.post('/agents', (req,res) => rateLimited(req, 90, Date.now(), 'agents:') ? res.status(429).json({error:'Too many requests'}) : answerAgents(req, res, keysFrom(envKey)));
voiceApi.get('/providers', (_req,res) => res.json({groq:Boolean(key) || cloudflareConfigured(cfEnv()),voice:true,incrementalCaptions:true,captions:{hi:hasCaptions('hi'),en:hasCaptions('en')}}));
voiceApi.get('/status', async (_req,res) => {
  voiceWarm();   // start the free voice too, so Naap's first sentence is not slowed by start-up
  try { await local.ready(); res.json({local:true}); } catch { res.json({local:false}); }
});
const acceptWav = express.raw({type:'audio/wav',limit:'1mb'});
voiceApi.post(['/caption','/transcribe'], acceptWav, async (req,res) => {
  const audio = req.body;
  if (!Buffer.isBuffer(audio) || audio.length < 44 || audio.toString('ascii',0,4) !== 'RIFF'
    || audio.toString('ascii',8,12) !== 'WAVE') return res.sendStatus(400);
  const lang = recognitionLanguage(req.query.lang);
  try {
    if (req.path === '/caption') {
      if (!hasCaptions(lang) || audio.length > 192044) return res.sendStatus(422);
      if (req.query.stream !== undefined) {
        const {stream,seq}=req.query;
        if (typeof stream!=='string' || !/^[a-zA-Z0-9-]{12,72}$/.test(stream) || typeof seq!=='string' || !/^\d{1,2}$/.test(seq)) return res.sendStatus(400);
        return res.json({text:await captions.request({audio:audio.toString('base64'),lang,stream,seq:Number(seq)},5000)});
      }
      return res.json({text:await captions.transcribe(audio,lang)});
    }
    if (req.query.engine === 'groq') {
      // Groq first; when it is missing, busy or failing, Cloudflare Workers AI within its daily budget; else 429 so the
      // browser's own recognition takes over (same order as the Vercel function).
      const env = cfEnv();
      if (!key && !cloudflareConfigured(env)) return res.status(503).json({error:'Groq is not configured'});
      let wait = null;
      if (key) {
        try {
          const form = new FormData();
          form.set('file',new Blob([audio],{type:'audio/wav'}),'phrase.wav');
          form.set('model','whisper-large-v3'); if (lang !== 'auto') form.set('language',lang);
          form.set('temperature','0'); form.set('response_format','verbose_json');
          // No prompt: on noisy audio Whisper recites prompt text as if it were heard (tested on a real fitting).
          const remote = await fetch('https://api.groq.com/openai/v1/audio/transcriptions',{
            method:'POST',headers:{Authorization:'Bearer '+key},body:form,signal:AbortSignal.timeout(20000)
          });
          if (remote.ok) {
            const result = await remote.json();
            if (typeof result.text === 'string') return res.json(whisperReading(result));
          } else if (remote.status === 429) wait = remote.headers.get('retry-after');
        } catch { /* fall through to the backup */ }
      }
      if (cloudflareConfigured(env) && reserveCloudflare(wavSeconds(audio), env)) {
        try { return res.json({text:await cloudflareWhisper(audio,lang,env),engine:'cloudflare'}); } catch { /* fall through */ }
      }
      res.set('Retry-After', wait || '20');
      return res.status(429).json({error:'Cloud recognition unavailable'});
    }
    res.json({text:await local.transcribe(audio,lang)});
  } catch (e) { res.status(e.status===429?429:503).json({error:'Recognition unavailable'}); }
});

/* ------------------------------------------------------------------ Naap's voice
   Natural speech, free by default: Microsoft Edge neural voices through edge-tts (no key, no account).
   If SARVAM_API_KEY is ever set, Sarvam Bulbul is used instead. Only fixed interface prompts are cached on disk,
   so repeated lines ("लिख दूँ?") play instantly and are fetched only once.
   When neither works this answers 503 and the app uses the browser's own voice. */
export const FREE_VOICES = {
  'en-US-EmmaMultilingualNeural': 'Emma', 'en-US-AvaMultilingualNeural': 'Ava', 'hi-IN-SwaraNeural': 'Swara',
  'hi-IN-MadhurNeural': 'Madhur', 'en-US-AndrewMultilingualNeural': 'Andrew', 'en-US-BrianMultilingualNeural': 'Brian',
  'bn-IN-TanishaaNeural': 'Tanishaa', 'bn-IN-BashkarNeural': 'Bashkar', 'en-IN-NeerjaNeural': 'Neerja', 'en-IN-PrabhatNeural': 'Prabhat',
};
// One speaker for Hindi and English: Swara (chosen 12 Dec 2026), a native Hindi voice that also reads English.
const ONE_VOICE = 'hi-IN-SwaraNeural';
const DEFAULT_VOICE = { hi: ONE_VOICE, en: ONE_VOICE, bn: 'bn-IN-TanishaaNeural' };
const RATES = new Set(['-10%', '+0%', '+5%', '+10%', '+15%']);
const LANG = { hi:'hi-IN', en:'en-IN', bn:'bn-IN' };
const fixedVoicePrompts=new Set(['Saved','सेव हो गया','Add these details?','लिख दूँ?','Whose order is this?','किसका ऑर्डर है?',
  'Which one should I change?','कौन सा नाप बदलूँ?','Okay, tell me what to change','ठीक है, बताइए क्या बदलना है']);
const cacheDir = process.env.NAAP_VOICE_CACHE || file('../.voice-cache');
const inflight = new Map();
const speakJson = express.json({limit:'8kb'});

export function voiceFor(lang, requested) {
  if (requested && Object.hasOwn(FREE_VOICES, requested)) return requested;
  const configured = process.env.NAAP_VOICE?.trim();
  return configured && Object.hasOwn(FREE_VOICES, configured) ? configured : DEFAULT_VOICE[lang] ?? DEFAULT_VOICE.hi;
}

async function edgeVoice(text, voice, rate) {
  // The free service occasionally refuses a connection; one quick retry covers that.
  const audio = await voiceWorker.say(text, voice, rate)
    .catch(() => new Promise(r => setTimeout(r, 300)).then(() => voiceWorker.say(text, voice, rate)));
  if (!audio.length) throw Object.assign(new Error('empty audio'),{status:502});
  return audio;
}

async function sarvamVoice(text, lang, apiKey) {
  const remote = await fetch('https://api.sarvam.ai/text-to-speech', {
    method:'POST', signal:AbortSignal.timeout(15000),
    headers:{'api-subscription-key':apiKey,'content-type':'application/json'},
    body:JSON.stringify({ text, language_code:LANG[lang] ?? 'hi-IN', model:'bulbul:v4-flash',
      speaker:process.env.NAAP_SARVAM_VOICE?.trim() || 'ritu_hi_customer_warm',
      pace:1.0, speech_sample_rate:24000, output_audio_codec:'mp3', enable_preprocessing:true }),
  });
  if (!remote.ok) throw Object.assign(new Error('tts ' + remote.status),{status:remote.status});
  const body = await remote.json();
  const audio = Array.isArray(body.audios) && typeof body.audios[0] === 'string' ? Buffer.from(body.audios.join(''), 'base64') : null;
  if (!audio?.length) throw Object.assign(new Error('empty audio'),{status:502});
  return audio;
}

voiceApi.get('/voices', (_req,res) => res.json({voices:Object.entries(FREE_VOICES).map(([id,name]) => ({id,name})), default:DEFAULT_VOICE}));

voiceApi.post('/speak', speakJson, async (req,res) => {
  // oxlint-disable-next-line no-control-regex -- strips control characters on purpose
  const text = typeof req.body?.text === 'string' ? req.body.text.replace(/[\u0000-\u001f]+/g,' ').trim() : '';
  const lang = ['hi','en','bn'].includes(req.body?.lang) ? req.body.lang : 'hi';
  if (!text || text.length > 400) return res.sendStatus(400);
  const apiKey = envKey('SARVAM_API_KEY');
  // NAAP_FREE_VOICE=0 turns the free Edge voice off (offline installs, tests); the app then uses the browser voice.
  // 501 means “no natural voice on this server” (the app stops asking); 503 is a passing failure (it asks again next time).
  if (!apiKey && process.env.NAAP_FREE_VOICE === '0') return res.status(501).json({error:'Natural voice is off'});
  const voice = voiceFor(lang, typeof req.body?.voice === 'string' ? req.body.voice : undefined);
  const rate = RATES.has(req.body?.rate) ? req.body.rate : '+0%';
  const id = createHash('sha256').update([apiKey ? 'sarvam' : 'edge', apiKey ? 'bulbul:v4-flash' : voice, rate, lang, text].join('|')).digest('hex').slice(0,40);
  const path = cacheDir + '/' + id + '.mp3';
  res.set('Cache-Control','no-store');
  const cacheable=fixedVoicePrompts.has(text);
  try { if (cacheable && statSync(path).size > 0) return res.type('audio/mpeg').send(readFileSync(path)); } catch { /* not cached yet */ }
  try {
    if (!inflight.has(id)) inflight.set(id, (apiKey ? sarvamVoice(text, lang, apiKey) : edgeVoice(text, voice, rate)).finally(() => inflight.delete(id)));
    const audio = await inflight.get(id);
    if (cacheable) try { mkdirSync(cacheDir,{recursive:true}); writeFileSync(path + '.tmp', audio); renameSync(path + '.tmp', path); } catch { /* cache is optional */ }
    res.type('audio/mpeg').send(audio);
  } catch (e) {
    res.status(e.status === 429 ? 429 : 503).json({error:'Natural voice unavailable'});
  }
});
