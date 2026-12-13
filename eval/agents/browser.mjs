// Browser end-to-end: the REAL app (built, served by `vite preview` with the same /api/ai/agents middleware) in a
// headless Chrome with a throwaway profile, driven over the DevTools protocol (no extra packages). Types call A's
// sentences into the order screen's input (the same handler a spoken sentence reaches) and prints, per turn, Naap's
// line, the agent trace chips and the slip, plus every /api/ai/agents status and any page error. Local only.
//   node eval/agents/browser.mjs [url]       (default http://localhost:4174/app/fitting)
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const URL_ = process.argv[2] ?? 'http://localhost:4174/app/fitting';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9333;
const LINES = (process.env.LINES ?? [
  'namaste, aaj Seema ji ka blouse banana hai',
  '98301 23456',
  'kapda unka apna hai, silk ka',
  'lambai chaudah, chhati chhattis, kamar battis',
  'aap baithiye didi, chai lenge?',
  'front neck pan gola chahiye, princess cut',
  'kandha saadhe chaudah, mudda solah',
  'baju dus, baju gola gyarah',
  'aage gala saat, peeche gala aath',
  'peeche dori, baju kohni tak, cup nahi lagana',
  'haan theek hai',
  '200 advance diya hai',
  'Friday tak de dena',
  'haan pakka',
].join('\n')).split('\n');

const profile = mkdtempSync(join(tmpdir(), 'naap-chrome-'));
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--no-first-run',
  '--no-default-browser-check', '--disable-gpu', '--mute-audio', '--window-size=1280,900', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let target;
for (let i = 0; i < 50 && !target; i++) {
  await sleep(200);
  try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find(t => t.type === 'page'); } catch { /* not up yet */ }
}
if (!target) { console.log('Chrome did not start'); chrome.kill(); process.exit(1); }

const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0;
const waiting = new Map();
const agentCalls = [], errors = [];
ws.onmessage = ev => {
  const m = JSON.parse(ev.data);
  if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); return; }
  if (m.method === 'Network.responseReceived' && m.params.response.url.includes('/api/ai/')) agentCalls.push(`${m.params.response.status} ${new URL(m.params.response.url).pathname}`);
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description?.split('\n')[0] ?? m.params.exceptionDetails.text);
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map(a => a.value ?? a.description ?? '').join(' ').slice(0, 200));
};
const send = (method, params = {}) => new Promise(res => { const n = ++id; waiting.set(n, res); ws.send(JSON.stringify({ id: n, method, params })); });
const js = async expr => (await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result?.result?.value;

await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
// A set-up shop (as on Bishal's tablet): skip first-run onboarding by seeding the same settings it would save.
await send('Page.navigate', { url: new URL('/app', URL_).href });
for (let i = 0; i < 40 && (await js('document.readyState')) !== 'complete'; i++) await sleep(250);
await js(`localStorage.setItem('naap.settings.v1', JSON.stringify({ shopName: 'Test Tailors', lang: 'hi', speechLang: 'auto', onboarded: true })); true`);
await send('Page.navigate', { url: URL_ });
for (let i = 0; i < 60 && !(await js(`!!document.getElementById('cmd-in')`)); i++) await sleep(250);
if (!(await js(`!!document.getElementById('cmd-in')`))) { console.log('order screen did not load:', (await js('document.body.innerText'))?.slice(0, 300)); }

const state = () => js(`(() => {
  const t = s => (document.querySelector(s)?.innerText ?? '').replace(/\\s+/g, ' ').trim();
  return { naap: t('.call-naap span'), trace: t('.agent-trace summary') || t('.agent-trace'), slip: t('.live-slip').slice(0, 400) };
})()`);
const typeLine = text => js(`(() => {
  const el = document.getElementById('cmd-in');
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ${JSON.stringify(text)});
  el.dispatchEvent(new Event('input', { bubbles: true }));
  return new Promise(r => setTimeout(() => { el.form.requestSubmit(); r(true); }, 50));
})()`);

for (const line of LINES) {
  const before = await state();
  const calls0 = agentCalls.length, t0 = Date.now();
  await typeLine(line);
  let after = before;
  for (let i = 0; i < 48; i++) { // up to 12 s for agents + reply
    await sleep(250);
    after = await state();
    if (after.naap !== before.naap || after.trace !== before.trace) { await sleep(600); after = await state(); break; }
  }
  console.log(`\n🧵 "${line}"  (${Date.now() - t0} ms on screen)`);
  console.log(`   Naap : ${after.naap}`);
  console.log(`   trace: ${after.trace}`);
  console.log(`   api  : ${agentCalls.slice(calls0).join(', ') || '—'}`);
  console.log(`   slip : ${after.slip}`);
  await sleep(Number(process.env.PAUSE_MS ?? 3000));
}
if (process.env.AFTER_JS) { console.log('\nafter:', JSON.stringify(await js(process.env.AFTER_JS))); }
if (process.env.SHOT) { const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true }); (await import('node:fs')).writeFileSync(process.env.SHOT, Buffer.from(shot.result.data, 'base64')); }
console.log(`\npage errors: ${errors.length ? errors.slice(0, 8).join(' | ') : 'none'}`);
ws.close(); chrome.kill();
