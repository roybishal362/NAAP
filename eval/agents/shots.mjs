// Screenshots of app screens in headless Chrome (throwaway profile, the sample shop), for visual QA. Local only.
//   node eval/agents/shots.mjs <outDir> <width>x<height> <path|path@clickSelector|path#js> ...
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [out, size, ...pages] = process.argv.slice(2);
const [W, H] = size.split('x').map(Number);
const BASE = process.env.BASE ?? 'http://localhost:4174';
const PORT = 9334;
const profile = mkdtempSync(join(tmpdir(), 'naap-shots-'));
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--mute-audio', `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let target;
for (let i = 0; i < 50 && !target; i++) { await sleep(200); try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find(t => t.type === 'page'); } catch { /* starting */ } }
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise(r => { ws.onopen = r; });
let id = 0; const waiting = new Map(), errors = [];
ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description?.split('\n')[0]); };
const send = (method, params = {}) => new Promise(res => { const n = ++id; waiting.set(n, res); ws.send(JSON.stringify({ id: n, method, params })); });
const js = async e => (await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true })).result?.result?.value;
await send('Page.enable'); await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: W < 700 });
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
let n = 0;
for (const p of pages) {
  const [raw, action] = p.split(/(?=[@#])/);
  const path = raw.includes('{qa}') ? raw.replace('{qa}', await js("localStorage.getItem('qa.order')")) : raw;
  await send('Page.navigate', { url: BASE + path });
  for (let i = 0; i < 40 && (await js('document.readyState')) !== 'complete'; i++) await sleep(250);
  await sleep(1800);
  if (action?.startsWith('@')) { await js(`(() => { const want = ${JSON.stringify(action.slice(1))}; const el = [...document.querySelectorAll('button, summary, a')].find(b => b.innerText.includes(want)); el?.click(); return !!el; })()`); await sleep(900); }
  if (action?.startsWith('#')) { await js(action.slice(1)); await sleep(900); }
  const full = await js('Math.min(document.documentElement.scrollHeight, 4000)');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: full || H, deviceScaleFactor: 1, mobile: W < 700 });
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: W < 700 });
  const file = join(out, `${String(++n).padStart(2, '0')}-${W}.png`);
  writeFileSync(file, Buffer.from(shot.result.data, 'base64'));
  console.log(file, path, action ?? '');
}
console.log('page errors:', errors.length ? errors : 'none');
ws.close(); chrome.kill();
