<p align="center">
  <img src="public/og-image.png" alt="Naap: बोलिए, नाप लिख जाएगा. Speak the measurements. Naap writes the order." width="760">
</p>

<h1 align="center">Naap</h1>

<p align="center">
  <b>बोलिए, नाप लिख जाएगा · Speak the measurements. Naap writes the order.</b><br>
  A voice-first measurement and order book for tailors, built for the way they actually work: both hands on the tape.
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#how-we-tested-the-voice">How we tested it</a> ·
  <a href="#deploy-on-vercel">Deploy</a> ·
  <a href="#dependencies-cost-and-outage-risk">Dependencies and risk</a>
</p>

> **Demo video:** _add the YouTube link here_ · **Live app:** _add the Vercel link here_ · **Theme:** Livelihoods and small business

---

## The problem

India has about **11 million custom tailors**, up from under 4 million in 2005, and about **71% of them are women** ([Data For India, PLFS](https://www.dataforindia.com/the-rise-of-custom-tailoring/), [Lady tailors](https://www.dataforindia.com/lady-tailors/)). Most of them run a one-room shop or work from home.

A fitting takes 10 to 15 measurements, and the tailor's hands are on the tape the whole time. So numbers are called out to a helper, scribbled into a notebook between measurements, or remembered. Slips get lost, a "पौने चौदह" becomes 14, and a wrong number means a garment that has to be cut again. The apps that exist are forms: type each field, in English, with your hands. That is exactly what a tailor cannot do mid-fitting.

## What Naap does

- **Hands-free fitting.** Tap the garment (ब्लाउज़, कुर्ती, पैंट…) and just keep measuring: "छाती चौंतीस… कमर अट्ठाईस… कंधा साढ़े चौदह". Each value lands on the slip as it is heard.
- **Never talks over her.** While she measures, Naap stays silent. At a natural pause it reads back what it heard: *"छाती 34, कमर 28। लिख दूँ?"* "हाँ / लिख दो" approves, "नहीं, तीस" fixes the last value, and simply moving on to the next measurement counts as a yes. Unconfirmed values show with a dashed border until approved.
- **Naap Check.** A value that jumps from the customer's last visit, falls outside normal sizes, or breaks body proportion is questioned on its own: *"Priya जी की छाती पिछली बार साढ़े 34 थी, अब 38। सही है?"*
- **Speaks the shop's language.** Hindi and Hinglish, साढ़े / सवा / पौने fractions, Bengali numbers, and traditional terms such as पूरी लंबाई, सीट की गोलाई, मुड्ढा, मोहरी, तीरा and बाहें. A repair layer fixes the ways speech recognizers misspell tailor Hindi (साड़े, बतीस, हिपसाढ़े, आज तीन for आस्तीन) without ever touching ordinary conversation.
- **Built for a noisy home or shop.** Children, a TV, a second tailor and a sewing machine are all normal. Background talk never becomes a measurement.
- **A natural voice, free.** Naap answers in a neural voice (no key, no account), with the browser voice as a fallback.
- **The whole order book.** Customers and their measurement history, garments and design notes, a design catalogue, bills with advance and balance, printable receipts, WhatsApp sharing, a delivery calendar with reminders you can import into any calendar app, and a full backup download.
- **Your shop, your look.** Five textile themes (Banarasi, Indigo block print, Bandhani, Kantha, Plain) plus any custom colour, in Hindi or English.
- **Private by default.** Shop data lives on the device (IndexedDB). No accounts, no tracking.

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

| Piece | Where | What it does |
| --- | --- | --- |
| Capture and segmenting | `src/lib/fittingVoice.ts`, `src/lib/utterances.ts`, `public/fitting-audio.js` | 40 ms frames, adaptive noise floor, pause detection, soft cuts in homes that are never quiet |
| Recognition | `server/voice.mjs`, `server/transcribe.py`, `api/voice/transcribe.js` | Groq, local faster-whisper (with spectral noise reduction), or the browser |
| Repair layer | `src/lib/asrFix.ts` | Folds spelling variants to a phonetic skeleton and matches only the tailoring vocabulary |
| Parser | `src/lib/parse.ts`, `src/lib/numbers.ts`, `src/lib/vocab.ts`, `src/lib/dictation.ts` | Fields, Hindi, English and Bengali numbers, fractions, corrections, garments, prices, dates |
| Conversation | `src/lib/conversation.ts` | One tested module for what each phrase does and when Naap speaks |
| Voice | `server/speak.py`, `src/lib/speech.ts`, `api/voice/speak.py` | Neural voice with a disk cache and early fetch; browser voice fallback |
| App | `src/app/*`, `src/lib/db.ts` | Order screen, measurement board, calendar, catalogue, bills, themes |

## How we tested the voice

We did not tune by feel. `eval/` contains a voice test bench that pushes audio through the real segmenter, recognizer, repair layer and conversation logic, and scores the final slip against the truth.

| Test | Result |
| --- | --- |
| 55 tailor phrases (synthetic Hindi voice), local small-Hindi Whisper | **47% → 91%** exact after adding the repair layer |
| Full fitting sessions of 60–75 s with a sewing machine, fan, TV, a customer talking and corrections | noisy blouse **7/8**, noisy kurti **7/8** fields exact; **no wrong value reached the slip** (misses stay blank and Naap asks for them) |
| A real 89 s recording at home: two tailors, a customer, children, Hindi mixed with Bengali, via Groq | पूरी लंबाई **36** ✓, सीट की गोलाई **46** ✓, बटम 18; **no invented values** |
| Approval phrases ("हाँ", "हाँ लिख दो", "ठीक है लिख लो", "बिल्कुल सही"…) | all recognised as approval |
| 44 everyday sentences ("दीदी चाय लोगी", "उसके साथ आई", "साड़ी बहुत सुंदर है") | none changed, none became a measurement |
| Automated tests (`npm test`) | **84 passing** |

Two findings changed the design. First, giving Whisper a hint sentence made it *recite the hint* on noisy audio, inventing measurements, so Naap sends no prompt. Second, a home is never silent, so waiting for silence produced 24-second chunks the recognizer could not read; Naap now cuts at the softest moment every 4–6 seconds.

Synthetic voices are not real people, so the real recording is the honest benchmark. More real fittings are the next step.

## Quick start

### Docker (no keys needed)

```sh
git clone https://github.com/roybishal362/NAAP.git
cd NAAP
docker compose up --build
```

Open **http://localhost:3000**. Without any keys you get the full app, speech recognition through the browser's own service (Chrome or Edge), and Naap's natural voice (needs internet).

Then try:

| Link | What you see |
| --- | --- |
| `/?demo` | A scripted fitting with Naap's voice (tap **Start**; browsers only play sound after a tap) |
| `/?themes=1` | The same sample studio in four textiles |
| `/?preview=banarasi&lang=hi` | A full sample shop: customers, calendar, catalogue, bills |
| `/?preview=indigo&view=voice&lang=hi` | The voice order screen |

### Better recognition (optional)

- **Groq (free plan, recommended):** copy `.env.example` to `.env`, paste a key from [console.groq.com](https://console.groq.com) after `GROQ_API_KEY=`, and restart. Naap then uses Whisper large-v3 automatically.
- **Fully offline:** install Python 3.11 or 3.12, then run once:

  ```sh
  python -m pip install -r server/requirements.txt
  python server/setup_voice.py
  ```

  This downloads the recognition and caption models (about 2.3 GB) into `.voice-model/`, which Docker Compose mounts read-only.

### Local development

```sh
npm ci
npm run dev      # http://localhost:5173, voice API included
npm test         # 84 tests
npm run build && npm start   # production build on http://localhost:3000
```

## Using Naap

| Say | Naap does |
| --- | --- |
| "ब्लाउज़" or tap the garment chip | Opens that garment's measurement list |
| "छाती चौंतीस", "कमर साढ़े अट्ठाईस", "kandha 14" | Writes the value |
| "पीछे गला" … pause … "नौ" | A field and its value in separate breaths |
| "बाजू ग्यारह… नहीं, साढ़े ग्यारह" | Keeps only the corrected value |
| "हाँ" / "लिख दो" / "ठीक है" after a read-back | Approves |
| "नहीं, तीस" after a read-back | Fixes the last value read |
| "नाप दोहराओ" / "repeat that" | Reads the last value again |
| "शुक्रवार डिलीवरी, सिलाई आठ सौ, दो सौ एडवांस" | Delivery date, price and advance |
| "हो गया" | Reads the whole slip back; "हाँ" saves it |

Every value can also be tapped and corrected by hand, and there is a keyboard mode.

## Deploy on Vercel

The repository is ready for Vercel: `vercel.json` builds the Vite app and serves the voice API from `api/` as functions (Groq recognition in Node, Naap's voice in Python).

1. On [vercel.com/new](https://vercel.com/new), import this repository. The settings are read from `vercel.json`.
2. Optional: under **Settings → Environment Variables**, add `GROQ_API_KEY`.
3. Deploy.

On Vercel, recognition uses Groq (if the key is set) or the browser. Local Whisper and live captions need the Docker or self-hosted server.

## Configuration

All settings are optional. See `.env.example`.

| Variable | Default | Purpose |
| --- | --- | --- |
| `GROQ_API_KEY` | empty | Cloud recognition with Whisper large-v3 (free plan) |
| `NAAP_VOICE` | `en-US-EmmaMultilingualNeural` | Naap's voice, e.g. `hi-IN-SwaraNeural`, `hi-IN-MadhurNeural`, `bn-IN-TanishaaNeural` |
| `NAAP_FREE_VOICE` | `1` | `0` always uses the browser voice |
| `NAAP_PYTHON` | `python` | Python used by the local recognizer and voice workers |
| `NAAP_MODEL` | `.voice-model` | An existing faster-whisper model directory |
| `NAAP_THREADS` | up to 4 | CPU threads for local recognition |
| `NAAP_DENOISE` | `1` | `0` turns off spectral noise reduction |
| `PORT` | `3000` | Server port |

## Privacy and security

- **Shop data stays on the device** in the browser's IndexedDB. There are no accounts and no analytics. **Backup** downloads everything as a file.
- **Audio is processed in memory and never stored.** With the local recognizer, audio never leaves the computer. With Groq enabled, each phrase is sent to Groq. Without either, the browser's speech service is used (Chrome sends audio to Google).
- **Naap's spoken sentences** (measurement read-backs, which can include a customer's first name) are sent to Microsoft's neural voice service. Set `NAAP_FREE_VOICE=0` to keep them on the device.
- Keys stay on the server. The voice API rejects requests from other sites, caps audio at 1 MB and text at 400 characters, and validates every input.

## Dependencies, cost and outage risk

| Dependency | Used for | Cost | If it is unavailable |
| --- | --- | --- | --- |
| [Groq](https://console.groq.com/docs/rate-limits) Whisper large-v3 | Cloud recognition | Free plan, rate-limited | Local Whisper if installed, otherwise the browser |
| [faster-whisper](https://github.com/SYSTRAN/faster-whisper) with [Collabora small Hindi](https://huggingface.co/collabora/faster-whisper-small-hindi) | Offline recognition | Free, runs on a CPU | Browser speech service |
| Browser Web Speech API | Fallback recognition | Free | Type the values |
| [Vosk](https://alphacephei.com/vosk/models) small Hindi and Indian English | Live captions (self-hosted) | Free | No live captions; final transcripts unaffected |
| Microsoft Edge neural voices via [edge-tts](https://github.com/rany2/edge-tts) | Naap's voice | Free, unofficial endpoint | Browser voice, automatically |
| Vercel Hobby or Docker | Hosting | Free | Self-host with Docker |

Running a shop on Naap costs nothing today. The paid upgrade path, if ever needed, is per use (for example Groq's paid tier), not per seat.

## Project structure

```
api/            Vercel functions: Groq proxy, natural voice, provider status
eval/           Voice test bench: corpus, synthesis, end-to-end session runner, scoring
public/         Icons, link preview, textile demo images, audio worklet
server/         Express server, recognizer, caption and voice workers (Python), tests
src/app/        Screens: order and voice capture, measurement board, calendar, catalogue, themes
src/lib/        Voice pipeline, repair layer, parser, conversation, storage, billing (with tests)
```

## Roadmap

- More real fittings with working tailors, and a public accuracy log from them
- Bengali interface and a Bengali voice for Naap
- Install as a phone app (the web app already ships an install manifest)
- Optional sync between a shop's devices

## Credits

Recognition models: [Collabora faster-whisper-small-hindi](https://huggingface.co/collabora/faster-whisper-small-hindi) (CC BY 4.0) and OpenAI Whisper via [faster-whisper](https://github.com/SYSTRAN/faster-whisper) (MIT). Captions: [Vosk](https://alphacephei.com/vosk/) (Apache 2.0). Voice: [edge-tts](https://github.com/rany2/edge-tts). Test-bench voices: [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (Apache 2.0). Fonts: Anek Devanagari and Archivo (SIL Open Font License). Tailor statistics: [Data For India](https://www.dataforindia.com/the-rise-of-custom-tailoring/).

Built for the Wispr Flow × Scaler hackathon, "Build for Bharat".
