<p align="center">
  <img src="public/og-image.png" alt="Naap: बोलिए, नाप लिख जाएगा. Speak the measurements. Naap writes the order." width="820">
</p>

<h1 align="center">Naap</h1>

<p align="center">
  <b>बोलिए, नाप लिख जाएगा</b><br>
  <i>Speak the measurements. Naap writes the order.</i>
</p>

<p align="center">
  <a href="https://youtu.be/u4luupmpEKQ"><img alt="Watch the 3-minute demo" src="https://img.shields.io/badge/demo-3%20min%20video-792c4b?style=for-the-badge"></a>
  <a href="https://naap-eight.vercel.app/"><img alt="Open the live app" src="https://img.shields.io/badge/live%20app-open-2e7d32?style=for-the-badge"></a>
  <img alt="84 tests passing" src="https://img.shields.io/badge/tests-84%20passing-2e7d32?style=for-the-badge">
  <img alt="Node 22" src="https://img.shields.io/badge/node-22.x-339933?style=for-the-badge">
  <img alt="Runs with Docker, no keys needed" src="https://img.shields.io/badge/docker-no%20keys%20needed-2496ED?style=for-the-badge">
</p>

Naap is a voice-first measurement and order book for tailors. A tailor keeps both hands on the tape and speaks each value. Naap writes it onto the slip, reads it back at the next natural pause, checks it against the customer's last visit, and saves the bill when she says *हो गया* and then *हाँ*.

> **Built for:** the Wispr Flow × Scaler hackathon, *Build for Bharat*, Round 2 · **Theme:** Livelihoods and small business · **Team:** Potato_Slay

**Quick links:** [Demo video](https://youtu.be/u4luupmpEKQ) · [Live app](https://naap-eight.vercel.app/) · [Quick start](#quick-start) · [How it works](#how-it-works) · [Testing](#testing-and-results) · [Deploy](#deploy) · [Known limitations](#known-limitations)

---

## Demo

[![Naap demo: the problem, the fix, and a live fitting](docs/demo-thumbnail.jpg)](https://youtu.be/u4luupmpEKQ)

A 2:53 film: the problem, how Naap solves it, and a fitting recorded from the real app. The recognition, parsing and replies in the film are the app's own. Only the tailor's voice is played through a virtual microphone.

## The problem

India has about **11 million custom tailors**, up from under 4 million in 2005. About **71% of them are women**, and most work from a one-room shop or from home ([Data For India, PLFS](https://www.dataforindia.com/the-rise-of-custom-tailoring/); [Lady tailors](https://www.dataforindia.com/lady-tailors/)).

A single fitting is 10 to 15 measurements, taken with both hands on the tape. The numbers are shouted to a helper, written on scraps, or remembered. One misheard value, such as *पौने चौदह* written down as 14, and the garment is cut wrong and has to be made again. The tailoring apps we found are typed forms, and none is voice-first.

## What Naap does

**Fitting by voice**
- Tap a garment (ब्लाउज़, कुर्ती, कुर्ता, सलवार, पैंट, लहंगा and more) and keep measuring: *"छाती चौंतीस… कमर अट्ठाईस… कंधा साढ़े चौदह"*. Each value lands on the slip as it is heard.
- **Naap never talks over her.** While she measures, it stays silent. At a natural pause it reads back what it heard: *"छाती 34, कमर 28। लिख दूँ?"*
- **Approve or correct by voice.** *"हाँ"* or *"लिख दो"* approves. *"नहीं, तीस"* fixes the last value. Moving on to the next measurement also counts as approval. Values not yet approved keep a dashed border.
- **Naap Check.** A value that jumps from the customer's last visit, falls outside normal sizes, or breaks body proportion is questioned on its own: *"Priya जी की छाती पिछली बार साढ़े 34 थी, अब 38। सही है?"*

**Built for how tailors speak**
- Hindi, Hinglish and Bengali numbers; the fractions साढ़े, सवा and पौने; and tailoring terms such as पूरी लंबाई, सीट की गोलाई, मुड्ढा, मोहरी, बाहें and झूल.
- A repair layer corrects the common ways speech recognizers misspell tailoring Hindi (साड़े → साढ़े, हिपसाढ़े → हिप साढ़े, आज तीन → आस्तीन). It changes only tailoring vocabulary, so ordinary conversation is left alone.
- Works in a noisy home or shop: children, a TV, a second tailor and a sewing machine. Background talk never becomes a measurement.

**The whole order book**
- Customers with their measurement history, garments and design notes, a design catalogue, bills with advance and balance, and printable receipts.
- WhatsApp sharing, a delivery calendar you can export to any calendar app, and a full backup download.
- Four textile looks (Banarasi, Indigo block print, Bandhani, Kantha), a plain ledger, or any custom colour. Hindi and English.

**Private by default**
- Shop data is stored in the browser's IndexedDB, on the device. No accounts, no analytics, no trackers.

**A natural voice, free**
- Naap speaks in a neural voice with no key and no account. It falls back to the browser's voice automatically, and every sentence is cached, so repeated lines play instantly.

## Screenshots

<table>
  <tr>
    <td align="center" valign="top"><img src="docs/screens/1-listening.jpg" width="230" alt="Listening: the measurement board fills as values are spoken"><br><sub><b>Hands-free fitting</b><br>Tap a garment and keep measuring</sub></td>
    <td align="center" valign="top"><img src="docs/screens/2-naap-check.jpg" width="230" alt="Naap Check asks about an unusual value"><br><sub><b>Naap Check</b><br>An unusual value is questioned on its own</sub></td>
    <td align="center" valign="top"><img src="docs/screens/3-readback.jpg" width="230" alt="Read-back at a pause, with approve and change buttons"><br><sub><b>Read-back at a pause</b><br>Approve with “हाँ”, or correct it</sub></td>
  </tr>
  <tr>
    <td align="center" valign="top"><img src="docs/screens/4-slip.jpg" width="230" alt="The slip read back before saving"><br><sub><b>Check before saving</b><br>“हो गया” reads the whole slip back</sub></td>
    <td align="center" valign="top"><img src="docs/screens/5-bill.jpg" width="230" alt="A bill with advance and balance"><br><sub><b>Bill and receipt</b><br>Advance, balance and WhatsApp sharing</sub></td>
    <td align="center" valign="top"><img src="docs/screens/6-themes.jpg" width="230" alt="Theme choice with four textiles"><br><sub><b>Your shop's look</b><br>Four textiles, a plain ledger, or any colour</sub></td>
  </tr>
</table>

<p align="center">
  <img src="docs/screens/laptop.jpg" width="760" alt="The Naap home screen on a laptop"><br>
  <sub>The same app on a laptop: the sidebar navigation for orders, customers, catalogue and settings.</sub>
</p>

## How it works

```mermaid
flowchart LR
  A[Mic<br/>16 kHz AudioWorklet] --> B[Segmenter<br/>cuts at pauses, or every 4–6 s<br/>at the softest moment]
  B --> C{Recognizer}
  C -->|GROQ_API_KEY set| C1[Groq Whisper large-v3]
  C -->|models installed| C2[faster-whisper<br/>small Hindi, CPU]
  C -->|neither| C3[Browser speech service]
  C1 & C2 & C3 --> D[Repair layer<br/>phonetic skeletons,<br/>glued words, mishearings]
  D --> E[Phrase parser<br/>fields, numbers, fractions,<br/>corrections, intents]
  E --> F[Conversation<br/>read-back, approval,<br/>Naap Check]
  F --> G[(Slip and order book<br/>IndexedDB, on device)]
  F --> H[Naap's voice<br/>neural TTS, cached,<br/>prefetched]
```

| Stage | Files | What it does |
| --- | --- | --- |
| Capture and segmenting | `src/lib/fittingVoice.ts`, `src/lib/utterances.ts`, `public/fitting-audio.js` | 40 ms frames, an adaptive noise floor, pause detection, and soft cuts every 4–6 s in homes that are never quiet |
| Recognition | `server/voice.mjs`, `server/transcribe.py`, `api/voice/transcribe.js` | Groq, on-device faster-whisper with spectral noise reduction, or the browser |
| Repair layer | `src/lib/asrFix.ts` | Matches misspellings by sound, and only within the tailoring vocabulary |
| Parser | `src/lib/parse.ts`, `src/lib/numbers.ts`, `src/lib/vocab.ts`, `src/lib/dictation.ts` | Fields, Hindi, English and Bengali numbers, fractions, corrections, garments, prices and dates |
| Conversation | `src/lib/conversation.ts` | One tested module decides what each phrase does and when Naap speaks |
| Naap Check | `src/lib/check.ts` | Questions a value that jumps, falls outside normal sizes, or breaks body proportion |
| Voice | `server/speak.py`, `api/voice/speak.py`, `src/lib/speech.ts` | Neural voice with a disk cache, early fetching, and a browser fallback |
| Order book | `src/app/*`, `src/lib/db.ts`, `src/lib/billing.ts` | Screens, measurement board, calendar, catalogue, bills and themes |

## Quick start

### Run with Docker (no keys needed)

You need Docker with Compose v2 (Docker Desktop on Windows or macOS).

```sh
git clone https://github.com/roybishal362/NAAP.git
cd NAAP
docker compose up --build
```

Open **http://localhost:3000** in Chrome or Edge. With no keys set, recognition uses the browser's own speech service, and Naap's natural voice needs internet access. The health check is at `http://localhost:3000/api/health`.

Try these links:

| Link | What you see |
| --- | --- |
| `/?demo` | A scripted fitting with Naap's voice. Tap **▶ डेमो शुरू करें**, because browsers only play sound after a tap. |
| `/?themes=1&lang=hi` | The same sample studio in four textiles |
| `/?preview=banarasi&lang=hi` | A full sample shop: customers, calendar, catalogue and bills |
| `/?preview=indigo&view=voice&lang=hi` | The voice order screen |

Sample studios keep their own database, so they never touch the shop's real records.

### Better recognition (optional)

- **Groq (free plan, recommended).** Copy `.env.example` to `.env`, paste a key from [console.groq.com](https://console.groq.com) after `GROQ_API_KEY=`, and restart. Naap then uses Whisper large-v3 automatically.
- **Fully offline.** Install Python 3.11 or 3.12, then run these two commands once. They download the recognition and caption models (about 2.3 GB) into `.voice-model/`:

  ```sh
  python -m pip install -r server/requirements.txt
  python server/setup_voice.py
  ```

  Docker Compose mounts `.voice-model/` read-only.

### Develop locally

Requires Node.js 22.

```sh
npm ci
npm run dev                  # http://localhost:5173, voice API included
npm test                     # 84 tests
npm run lint                 # 0 errors
npm run build && npm start   # production build on http://localhost:3000
```

## Using Naap

| Say | Naap does |
| --- | --- |
| *"ब्लाउज़"*, or tap a garment chip | Opens that garment's measurement list |
| *"छाती चौंतीस"*, *"कमर साढ़े अट्ठाईस"*, *"kandha 14"* | Writes the value |
| *"पीछे गला"* … pause … *"नौ"* | Joins a field and its value, even when they are said in separate breaths |
| *"बाजू ग्यारह… नहीं, साढ़े ग्यारह"* | Keeps only the corrected value |
| *"हाँ"*, *"लिख दो"*, *"ठीक है"* after a read-back | Approves the values read back |
| *"नहीं, तीस"* after a read-back | Fixes the last value read |
| *"नाप दोहराओ"* or *"repeat that"* | Reads the last value again |
| *"शुक्रवार डिलीवरी, सिलाई आठ सौ, दो सौ एडवांस"* | Sets the delivery date, price and advance |
| *"हो गया"* | Reads the whole slip back. *"हाँ"* saves it. |

Every value can also be tapped and corrected by hand, and a keyboard mode is available.

## Testing and results

Naap's voice was tested end to end, not only the parser. The `eval/` folder holds the test bench: synthetic tailor speech goes through the real segmenter, recognizer, repair layer and conversation logic, and the final slip is scored against the truth. The real recording is private and is not in the repository.

| What was tested | Result |
| --- | --- |
| 55 tailoring phrases, synthetic Hindi voice, on-device Whisper | Exact measurements rose from **47% to 91%** after the repair layer |
| Full 60–75 s fittings with a sewing machine, fan, TV, a customer talking, and corrections (synthetic) | Noisy blouse **7 of 8** and noisy kurti **7 of 8** fields exact. **No wrong value reached the slip.** Missing values stayed blank and Naap asked for them. |
| One real 89 s recording from a home: two tailors, a customer, children, Hindi mixed with Bengali (via Groq) | पूरी लंबाई **36** and सीट की गोलाई **46** matched the tailor's notes. The bottom measurement was heard as **18**, while her note says 49. This is a known weak spot. |
| Approval and finish phrases (*"हाँ"*, *"हाँ लिख दो"*, *"ठीक है लिख लो"*, *"बिल्कुल सही"*, *"होगया"*) | Recognised correctly |
| 44 everyday sentences (*"दीदी चाय लोगी"*, *"साड़ी बहुत सुंदर है"* and others) | None changed, and none became a measurement |
| Live end-to-end runs (a virtual microphone feeding the real app) | Each run found real bugs. Each was fixed, with a test added. |
| Responsive check: 9 screens at 360, 390, 820 and 1366 px | No sideways scrolling, stretched images or unreadable tap targets |
| Automated tests (`npm test`) | **84 passing** |
| Docker build from a clean export, with no keys | Starts and serves the app, with the browser's speech service as fallback. The natural voice works. |

**What these numbers do and do not show.** The strongest numbers come from synthetic speech. The one real recording shows the app works on real audio, and it also shows the gaps listed under [Known limitations](#known-limitations). More real fittings are the next step.

## Deploy

### Vercel

The repository is ready for Vercel. `vercel.json` builds the Vite app and serves the voice API from `api/` as serverless functions: Groq recognition in Node, and Naap's natural voice in Python.

1. Import this repository at [vercel.com/new](https://vercel.com/new). Vercel reads the settings from `vercel.json`.
2. Optional: under **Settings → Environment Variables**, add `GROQ_API_KEY`.
3. Deploy.

The live example is at https://naap-eight.vercel.app/. On Vercel, local Whisper and live captions are not available. Recognition uses Groq when the key is set, and otherwise the browser's speech service.

### Docker

`docker compose up --build`, as described in [Quick start](#quick-start). Compose reads `.env` when it exists and passes `GROQ_API_KEY` into the container.

## Configuration

All settings are optional. Copy `.env.example` to `.env` to start.

| Variable | Default | Purpose |
| --- | --- | --- |
| `GROQ_API_KEY` | empty | Cloud recognition with Whisper large-v3 (Groq free plan) |
| `NAAP_VOICE` | `en-US-EmmaMultilingualNeural` | Naap's voice, e.g. `hi-IN-SwaraNeural`, `hi-IN-MadhurNeural`, `bn-IN-TanishaaNeural` |
| `NAAP_FREE_VOICE` | `1` | `0` uses the browser's voice only |
| `SARVAM_API_KEY` | empty | Optional paid alternative voice. Leave empty. |
| `NAAP_PYTHON` | `python` | Python for the local recognizer and voice workers |
| `NAAP_MODEL` | `.voice-model` | An existing faster-whisper model folder |
| `NAAP_THREADS` | up to 4 | CPU threads for local recognition |
| `NAAP_DENOISE` | `1` | `0` turns off the noise reduction step |
| `PORT` | `3000` | Server port |

## Privacy and security

- **Shop data stays on the device**, in the browser's IndexedDB. **Backup** in Settings downloads a copy.
- **Audio is handled in memory and is not stored.** With the local recognizer, audio never leaves the computer. With Groq enabled, each phrase is sent to Groq. Without either, the browser's speech service is used, and Chrome sends that audio to Google.
- **Naap's spoken sentences** can include a customer's first name. They are sent to Microsoft's neural voice service unless `NAAP_FREE_VOICE=0` is set.
- **Keys stay on the server** and are never sent to the browser. The voice API accepts requests only from its own site, caps audio at 1 MB and text at 400 characters, and validates every input.
- **No accounts, analytics or trackers.** `.env` is excluded from git and from Docker builds, and `.env.example` contains only empty values.

## Dependencies, cost and outage risk

| Dependency | Used for | Cost | If it is unavailable |
| --- | --- | --- | --- |
| [Groq](https://console.groq.com/docs/rate-limits), Whisper large-v3 | Cloud recognition | Free plan, rate-limited | Local Whisper if installed, otherwise the browser |
| [faster-whisper](https://github.com/SYSTRAN/faster-whisper) with [Collabora's small Hindi model](https://huggingface.co/collabora/faster-whisper-small-hindi) | Offline recognition | Free, runs on a CPU | Browser speech service |
| Browser Web Speech API | Fallback recognition | Free | Type the values |
| [Vosk](https://alphacephei.com/vosk/models), small Hindi and Indian English | Live captions (self-hosted only) | Free | No live captions; final transcripts are unaffected |
| Microsoft Edge neural voices via [edge-tts](https://github.com/rany2/edge-tts) | Naap's voice | Free; unofficial endpoint | Browser voice, automatically |
| Vercel Hobby, or Docker | Hosting | Free | Self-host with Docker |

Running a shop on Naap costs nothing today. If a paid tier is ever needed, it is charged per use (for example, Groq's paid tier), not per seat.

## Known limitations

- **Accuracy on real speech is not yet measured at scale.** The strongest numbers come from synthetic speech and one real recording. Accuracy will vary with other speakers, accents and background noise.
- **Bengali and Hindi mixing is the main weak spot.** On the real recording, the bottom measurement was heard as 18, and the tailor's note says 49.
- **The free natural voice uses an unofficial endpoint** and may stop working without notice. Naap then uses the browser's voice.
- **Offline recognition needs a 2.3 GB model download** and runs on the CPU. Live captions are available only on the self-hosted server.
- **Local recognition is not available on Vercel.** The live site uses Groq (key configured) or the browser's speech service.
- **Browser speech recognition depends on the browser.** Chrome and Edge work best.
- **Each device keeps its own data.** Sync between devices is not built yet. Use **Backup** to move data.

## Roadmap

- Test with more working tailors, and publish an accuracy log from real fittings
- A Bengali interface and a Bengali voice
- Sync between a shop's devices
- An installable phone app (the web app manifest is already included)

## Project structure

```
api/        Vercel serverless functions: Groq recognition, natural voice, provider status
docs/       Screenshots and the demo thumbnail used in this README
eval/       Voice test bench: corpus, synthesis, end-to-end runner and scoring
public/     Icons, link-preview image, textile images, audio worklet
server/     Express server, recognizer and voice workers (Python), server tests
src/app/    Screens: order and voice capture, measurement board, calendar, catalogue, themes
src/lib/    Voice pipeline, repair layer, parser, conversation, storage and billing (with tests)
```

## Acknowledgements

- **Recognition:** [Collabora faster-whisper-small-hindi](https://huggingface.co/collabora/faster-whisper-small-hindi) (CC BY 4.0), [faster-whisper](https://github.com/SYSTRAN/faster-whisper) (MIT), and the OpenAI Whisper models.
- **Captions:** [Vosk](https://alphacephei.com/vosk/) (Apache 2.0).
- **Voice:** [edge-tts](https://github.com/rany2/edge-tts). Test-bench voices: [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (Apache 2.0).
- **Fonts:** Anek Devanagari and Archivo (SIL Open Font License).
- **Demo music:** “Safar” by ASHUTOSH, licensed under CC BY 3.0, via [BreakingCopyright](https://breakingcopyright.com/song/ashutosh-safar).
- **Tailor statistics:** [Data For India](https://www.dataforindia.com/the-rise-of-custom-tailoring/).
- Thanks to the tailor who shared the real measurement terms and a recorded fitting.
