// Records Naap's fixed lines (greetings, "one moment") as static files, so they play instantly with no voice-service wait.
// Run after changing a line in src/lib/desk.ts:  node eval/make_voice_clips.mjs   (needs: pip install edge-tts)
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { recordedLines, clipUrl } from '../src/lib/desk.ts';

const VOICE = 'hi-IN-SwaraNeural';   // same voice as api/voice/speak.py
fs.mkdirSync('public/voice', { recursive: true });
const manifest = {};
for (const lang of ['hi', 'en']) {
  recordedLines(lang).forEach((text, i) => {
    const file = 'public' + clipUrl(lang, i);
    execFileSync('python', ['-m', 'edge_tts', '--voice', VOICE, '--rate=+0%', '--text', text, '--write-media', file], { stdio: 'inherit', timeout: 60000 });
    manifest[clipUrl(lang, i)] = text;
    console.log(file, fs.statSync(file).size, 'bytes', text);
  });
}
fs.writeFileSync('public/voice/lines.json', JSON.stringify(manifest, null, 1) + '\n');
