import { it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

// speak() with a fake network and a fake browser voice: counts which engine said what.
const spoken: string[] = [];
class FakeAudio { onended?: () => void; onerror?: () => void; url: string; constructor(url: string) { this.url = url; } pause() {} play() { setTimeout(() => this.onended?.(), 1); return Promise.resolve(); } }
class FakeUtter { onend?: () => void; onerror?: () => void; lang = ''; voice: unknown; rate = 1; text: string; constructor(text: string) { this.text = text; } }
const g = globalThis as any;
g.window = g; g.Audio = FakeAudio; g.SpeechSynthesisUtterance = FakeUtter;
g.URL.createObjectURL = () => 'blob:x';
g.speechSynthesis = { getVoices: () => [{ name: 'Kalpana', lang: 'hi-IN', localService: true }], cancel() {}, speaking: false,
  speak(u: FakeUtter) { spoken.push('browser:' + u.text); setTimeout(() => u.onend?.(), 1); } };

let failing = new Set<string>();
g.fetch = async (_u: string, o: { body: string }) => {
  const { text } = JSON.parse(o.body);
  if (failing.has(text) || failing.has('*')) return new Response('', { status: 503 });
  spoken.push('server:' + text); return new Response(new Blob(['x']), { status: 200 });
};
const { speak, voiceEngine } = await import('./speech.ts');
beforeEach(() => { spoken.length = 0; failing = new Set(); });

it('speaks every line with the server voice, in Hindi and in English', async () => {
  await speak('कमर कितनी?', 'hi'); await speak('Waist?', 'en');
  assert.deepEqual(spoken, ['server:कमर कितनी?', 'server:Waist?']);
  assert.equal(voiceEngine(), 'server');
});

it('never swaps to the browser voice once the server voice has spoken', async () => {
  failing.add('*');
  await speak('फिर से बोलिए', 'hi');          // the clip keeps failing: silent, not a different voice
  assert.deepEqual(spoken.filter((x) => x.startsWith('browser:')), []);
});

it('keeps the configured voice when a cold clip misses the first response budget', async()=>{
  const fetchClip=g.fetch; let delayed=false;
  g.fetch=async(...args:unknown[])=>{await new Promise(resolve=>setTimeout(resolve,30));return fetchClip(...args);};
  try {
    assert.equal(await speak('A cold fitting question','en',{firstClipMs:2,onDelay:()=>{delayed=true;}}),'played');
    assert.equal(delayed,true);assert.deepEqual(spoken,['server:A cold fitting question']);
  } finally {g.fetch=fetchClip;}
});
it('returns an actionable failure on a cold start with no configured voice',async()=>{
  const fetchClip=g.fetch;
  g.fetch=async()=>new Response(null,{status:501});
  try {
    assert.equal(await speak('First line after starting','hi',{firstClipMs:50}),'unavailable');
    assert.deepEqual(spoken,[]);
  } finally {g.fetch=fetchClip;}
});
