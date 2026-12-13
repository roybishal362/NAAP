<p align="center">
  <img src="public/og-image.png" alt="Naap: बोलिए, नाप लिख जाएगा. Speak the measurements. Naap writes the order." width="820">
</p>

<h1 align="center">Naap</h1>

<p align="center">
  <b>बोलिए, नाप लिख जाएगा</b><br>
  <i>Speak the measurements. Naap writes the order.</i>
</p>

<p align="center">
  <a href="https://youtu.be/u4luupmpEKQ"><img alt="Watch the 3-minute demo" src="https://img.shields.io/badge/demo-3%20min%20video-1A1917?style=for-the-badge"></a>
  <a href="https://naap-eight.vercel.app/"><img alt="Open the live app" src="https://img.shields.io/badge/live%20app-open-F2C230?style=for-the-badge&labelColor=1A1917"></a>
  <img alt="310 tests passing" src="https://img.shields.io/badge/tests-310%20passing-116B34?style=for-the-badge">
  <img alt="Node 22" src="https://img.shields.io/badge/node-22.x-339933?style=for-the-badge">
  <img alt="Runs with Docker, no keys needed" src="https://img.shields.io/badge/docker-no%20keys%20needed-2496ED?style=for-the-badge">
</p>

Naap is a voice-first measurement and order book for tailors. A tailor keeps both hands on the tape and speaks each value. Naap writes it onto the slip, reads it back at the next natural pause, checks it against the customer's last visit, and saves the bill when she says *हो गया* and then *हाँ*.

> **Built for:** the Wispr Flow × Scaler hackathon, *Build for Bharat*, Round 2 · **Theme:** Livelihoods and small business · **Team:** Potato_Slay

**Quick links:** [Demo video](https://youtu.be/u4luupmpEKQ) · [Live app](https://naap-eight.vercel.app/) · [Sample shop](https://naap-eight.vercel.app/app?sample) · [Quick start](#quick-start) · [How it works](#how-it-works) · [Testing](#testing-and-results) · [Deploy](#deploy) · [Known limitations](#known-limitations)

---

## Demo

[![Naap demo: the problem, the fix, and a scripted fitting](docs/demo-thumbnail.jpg)](https://youtu.be/u4luupmpEKQ)

A 2:53 film: the problem, how Naap solves it, and a fitting recorded from the real app. The recognition, parsing and replies in the film are the app's own. Only the tailor's voice is played through a virtual microphone. The film was recorded before the order book was redesigned (December 2026); the fitting works the same way, and the screenshots below show the current app.

## The problem

India has about **11 million custom tailors**, up from under 4 million in 2005. About **71% of them are women**, and most work from a one-room shop or from home ([Data For India, PLFS](https://www.dataforindia.com/the-rise-of-custom-tailoring/); [Lady tailors](https://www.dataforindia.com/lady-tailors/)).

A single fitting is 10 to 15 measurements, taken with both hands on the tape. The numbers are shouted to a helper, written on scraps, or remembered. One misheard value, such as *पौने चौदह* written down as 14, and the garment is cut wrong and has to be made again. Most tailoring apps we found are typed forms. At least one (Taive) now accepts a spoken order; Naap is built around the fitting itself: both hands on the tape, the tailor talking, Naap listening, reading back and checking each value.

## What Naap does

**Fitting by voice**
- Tap a garment (ब्लाउज़, कुर्ती, कुर्ता, सलवार, पैंट, लहंगा, शर्ट, कोट, बंद गला, शेरवानी and more) and keep measuring: *"छाती चौंतीस… कमर अट्ठाईस… कंधा साढ़े चौदह"*. Each value lands on the slip as it is heard.
- **Naap never talks over her.** While she measures, it stays silent. At a natural pause it reads back what it heard: *"छाती 34, कमर 28। लिख दूँ?"*
- **Approve or correct by voice.** *"हाँ"* or *"लिख दो"* approves. *"नहीं, तीस"* fixes the last value. Moving on to the next measurement also counts as approval. Values not yet approved keep a dashed border.
- **Whose order?** If she finishes without saying the customer's name, Naap asks *"किसका ऑर्डर है?"* once; a bare *"प्रिया"* or *"Priya ji"* answers it.
- **Never loses a slip.** An unfinished order survives ✕, the back gesture, a reload or a phone call, and is offered back the next time.
- **If the cloud is busy or the network drops,** the fitting carries on with the phone's own speech recognition.
- **A repeat customer starts from her last fit.** The old values appear in blue dashed "chalk" until each one is measured again, or the tailor confirms them all with *सब पहले जैसा ✓*. Nothing old is saved as new without a look.
- **Trial changes are spoken as changes.** *"बाजू दो इंच छोटी"* becomes a proposal from the current value (15 → 13) that the tailor taps to accept. It is never written as "2". Every value also has −½, −¼, +¼, +½ buttons.
- **Naap Check.** A value that jumps from the customer's last visit, falls outside normal sizes, or breaks body proportion is questioned on its own: *"Priya जी की छाती पिछली बार साढ़े 34 थी, अब 38। सही है?"*

**Naap leads the fitting (the multi-agent call)**
- **It asks the next thing.** After each sentence Naap reads back what it wrote and asks what is still missing, in the order a tailor serves a customer: who, phone, address, garment, cloth, each measurement, design, price, advance, date. In our recorded demo, a volunteer who is not a tailor followed Naap through a fitting.
- **Phone numbers are read back digit by digit** (*"9 8 3 0 1, 2 3 4 5 6। सही है?"*). A number with the wrong count is caught: *"नंबर में 8 अंक आए, 10 चाहिए।"*
- **Garments are never invented or kept by mistake.** *"blouse nahi banana"* removes it; *"kurta hata do, salwar banana hai"* turns the kurta into a salwar and keeps the measurements; *"hata do"* is never heard as the number 2.
- **Tailoring words explained on the spot.** *"pleat kya hai?"*, *"mohri kya hota hai?"*: about 20 terms answered in one simple line, then Naap goes back to its question.
- **Each garment has its own price.** *"shirt 480, pant 380"* → shirt ₹480, pant ₹380, total ₹860; one advance is taken against the total, and the bill lists each garment. With no price said, the rate card offers one per garment.

**Built for how tailors speak**
- **Their own words, two at a time.** *chhati, kamar, kandha, puri lambai, adhi lambai*, in Latin or Devanagari and in any spelling, plus the recognizer's usual slips ("west" for waist). A shop adds its own words in **Settings → My words**, and Naap shows the measurement back in that word. The screen names the next two measurements with believable examples; *"40, 17½"* fills both in order.
- Hindi, Hinglish and Bengali numbers; the fractions साढ़े, सवा and पौने; and tailoring terms such as पूरी लंबाई, सीट की गोलाई, मुड्ढा, मोहरी, बाहें and झूल.
- A repair layer corrects the common ways speech recognizers misspell tailoring Hindi (साड़े → साढ़े, हिपसाढ़े → हिप साढ़े, आज तीन → आस्तीन). It changes only tailoring vocabulary, so ordinary conversation is left alone.
- Built for a noisy home or shop: children, a TV, a second tailor and a sewing machine. Background talk is filtered: everyday sentences, and sentences that carry numbers (a date, an age, a price, a time), leave the slip unchanged in our tests. A number said right after a measurement word is written, and stays dashed until it is read back and approved.

**The whole order book**
- **Today:** what is late, what is due, what is ready and waiting, and how much money can come in today. A morning brief, made by a fixed template from the shop's own records, can be read aloud.
- **Orders** as a list, a table or a board, moving through नया → कटिंग → सिलाई → ट्रायल → तैयार → दे दिया. Every change has Undo and is kept in the order's history.
- **Money:** each payment and refund with its method, dues sorted by age, and the day's and week's collections.
- **Fit history:** each customer's measurements per garment over time, with the one that "fitted well" offered first next time.
- **WhatsApp, without measurements:** a "ready" message with the balance and the shop's UPI ID, a trial call, a polite reminder. A separate **customer slip** (measurements, bill, payments, balance) is the customer's own copy.
- **Cutter sheet** to print, with no prices or phone numbers, and the questions still open ("ask before cutting").
- **आज का काम (today's to-do):** worked out from the book with nothing to type: late work, today's deliveries and trials, customers to tell on WhatsApp, money to collect, and tomorrow's cutting. Tap a line to open the order; tick it when done.
- **UPI QR on every order with a balance:** made on the phone from the shop's UPI ID (Settings → UPI ID), with the amount filled in; any UPI app scans it.
- **Reference photos and catalogue designs during the fitting:** the garment opens on its reference photo on phones and tablets, and "कैटलॉग से डिज़ाइन चुनें" sits inside the live fitting.
- A design **catalogue** and showroom, a delivery reminder for the phone's calendar, Hindi and English, and the shop's own colour on bills.

**Naap से पूछें (Ask Naap)**
- *"आज किसकी डिलीवरी है?"*, *"प्रिया का कितना बाकी है?"*, *"प्रिया ने 300 दिए"*, *"रिंकी का ब्लाउज़ तैयार"*: typed or spoken.
- Answers come from rules running on the phone, from the shop's own book. Only a question the rules cannot read goes to a cloud model, and only the question's text is sent, never the book.
- Nothing changes on its own. A payment, a status change or a reminder comes back as a proposal; the tailor taps **हाँ, करो**, and Undo is offered.

**Works with no network**
- After the first visit the app opens offline (a service worker keeps the app's files; the book is already on the phone). Recognition needs the network, so offline the tailor types.
- A weekly reminder to make a backup, saved through the phone's share sheet (a WhatsApp message to yourself, Drive, or Files). The shop's own words ("My words") travel with it.

**Your shop's data stays on your phone**
- Customers, orders and measurements are stored in the browser's IndexedDB, on the device. No accounts, no analytics, no trackers.
- While measuring, speech is sent to a recognition service (Sarvam first, then Groq or Cloudflare, or the browser's own), and Naap's spoken replies are made by a cloud voice. Settings explains this to the tailor in plain Hindi. See [Privacy and security](#privacy-and-security).

**A natural voice, free**
- Naap speaks in a neural voice with no key and no account. It falls back to the browser's voice automatically, and every sentence is cached, so repeated lines play instantly.

## Screenshots

All taken from the sample shop (`/app?sample`), which keeps its own database.

<table>
  <tr>
    <td align="center" valign="top"><img src="docs/screens/1-fitting-check.jpg" width="230" alt="The slip read back before saving, with measurements, delivery and bill"><br><sub><b>Check before saving</b><br>“हो गया” reads the whole slip back</sub></td>
    <td align="center" valign="top"><img src="docs/screens/2-repeat-fit.jpg" width="230" alt="A repeat order: last fit values shown in blue dashed chalk"><br><sub><b>Repeat customer</b><br>Last fit in chalk until re-measured or confirmed</sub></td>
    <td align="center" valign="top"><img src="docs/screens/3-today.jpg" width="230" alt="Today: money to collect, due today, ready, late"><br><sub><b>Today</b><br>Late first, then due, then ready</sub></td>
  </tr>
  <tr>
    <td align="center" valign="top"><img src="docs/screens/4-order.jpg" width="230" alt="An order: status track, money ledger, customer slip"><br><sub><b>The order</b><br>Status with Undo, payments, customer slip</sub></td>
    <td align="center" valign="top"><img src="docs/screens/5-ask.jpg" width="230" alt="Ask Naap: answers from the book, and a payment proposal to tap"><br><sub><b>Naap से पूछें</b><br>Answers from the book; changes only on “हाँ”</sub></td>
    <td align="center" valign="top"><img src="docs/screens/6-fit-history.jpg" width="230" alt="A customer's measurement history per garment"><br><sub><b>Fit history</b><br>Every visit, per garment</sub></td>
  </tr>
</table>

<p align="center">
  <img src="docs/screens/laptop.jpg" width="760" alt="The Naap Today screen on a laptop: the day's work table, morning brief and the week's deliveries"><br>
  <sub>The same book on a laptop: the day's work as a table, the morning brief, and the week's deliveries. Phones get a bottom bar, tablets a side rail.</sub>
</p>

## How it works

### The call: five layers, two of them code

Each sentence said at the counter goes through a LangGraph pipeline (`api/ai/_agents.js`). Models read the words.
Code on the phone decides what is written: no model can put a number on the slip that was not heard.

```mermaid
flowchart LR
  M[Counter mic] --> E[L1 Ears<br/>Sarvam Saaras v4 →<br/>Groq Whisper ×10 accounts →<br/>Cloudflare → browser]
  E --> O[L2 Orchestrator<br/>gpt-oss-120b<br/>splits the sentence by topic]
  O --> C[Customer]
  O --> MS[Measurement]
  O --> D[Design & cloth]
  O --> B[Billing & dates]
  O --> BK[Book: past orders]
  C & MS & D & B & BK --> K[L4 Checker + call plan<br/>CODE on the phone:<br/>numbers grounded in the heard words,<br/>size ranges, day capacity, same-name check]
  K --> R[L5 Reply agent<br/>gpt-oss-20b, then a safety check<br/>in code]
  R --> V[Naap speaks]
  K --> S[(Slip, order book,<br/>call record: IndexedDB)]
```

| Layer | What it does | If it fails |
| --- | --- | --- |
| L1 Ears (`api/voice/_ears.js`) | Sarvam Saaras v4 with 50 tailoring key terms; Groq Whisper on each account next; then Cloudflare; then the browser | The next ear in line; a resting account is skipped until its retry time |
| L2 Orchestrator | Visit type, garments, and which specialist gets which words | The app's own rule reader takes the sentence |
| L3 Specialists (in parallel) | Customer, measurement, design & cloth, billing & dates, book (past orders) | A failed specialist's words are re-read by the app's own reader |
| L4 Checker + plan (`src/agents/checker.ts`, `turn.ts`, `plan.ts`) | Every number must appear in the heard words; ranges and jumps are questioned; a full delivery day is warned; two customers with one name are asked apart by phone digits or area | Code: it does not fail |
| L5 Reply (`api/ai/_agents.js`, `src/agents/pipeline.ts`) | Natural line that reads back every number written | The app's own line, built from the same facts |

**Fast path: no model at all.** About a third of what a tailor says never needs a model, so it is read on the phone in
about 0.1 s and goes through the same checker and call plan (`src/agents/fast.ts`, `src/agents/glossary.ts`):
a sentence of measurements only (*"chhati 36, kamar 32, lambai saadhe chaudah"*), a short answer to the question Naap
just asked (*"500 rupay"* after the price question, *"200 mila"* after the advance question, *"dukan se"*, *"haan"*,
*"nahi"*, *"bas itna hi"*), and *"X kya hai?"*. Anything extra or unclear in the sentence goes to the agents. In the
full scripted calls, 25 of 82 turns took the fast path.

**Naap's line comes from code by default.** The read-back and next question are built from the checked facts, so
Naap answers as soon as the agents finish; the reply model (L5) is optional (`localStorage naap.replyModel = on`).
Naap's fixed questions are voiced when the fitting opens, so they play without waiting for the voice service.

The rate card (Settings → Rate card, or More → Rate card) prices new orders and sets how many orders a day the shop finishes; the delivery and trial pickers show each day's load from it.

### The fitting screen's own engine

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
| Order book | `src/ui/*`, `src/lib/orders.ts`, `src/lib/history.ts`, `src/lib/db.ts`, `src/lib/billing.ts` | Today, orders, money, customers, settings; status timeline, payments, change log, fit history |
| Fitting screen | `src/app/OrderScreen.tsx`, `src/app/MeasurementBoard.tsx` | The slip, chalk states, read-back, catalogue and bill |
| Ask Naap | `src/lib/ask.ts`, `src/ui/Ask.tsx`, `api/ai/chat.js` | Rules on the phone; cloud fallback gets the question text only; proposals with Undo |
| Offline | `public/sw.js` | App files cached; `/api` never cached |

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
| `/` | The Naap website: a live sample fitting (a tailor's spoken line, each number landing on the garment drawing), the shop features and privacy. Every line it shows is run through the real parser by a test |
| `/app` | The app (your own book). The first visit asks for the shop's name and checks the microphone. Each screen has its own address: `/app/orders`, `/app/customers/12`, `/app/money`, `/app/ask`… |
| `/app?sample` | A full sample shop: 12 orders, customers with fit history, payments, a catalogue |
| `/app?demo` | The sample shop plus a scripted fitting with Naap's voice. Tap **▶ डेमो शुरू करें**, because browsers only play sound after a tap. |

The sample shop keeps its own database (`naap.demo`), so it never touches the real book. A purple band on every screen says so. Inside it, **बड़ी दुकान / ब्रांच** is a labelled preview on sample data (branches, a counter change reaching the cutter, a school uniform order split into sizes); it is not a live feature.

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
npm test                     # 310 tests
npm run test:py              # 3 Python tests for the Vercel voice function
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

### Measured on 13 December 2026 (the multi-agent call)

| What was tested | Result |
| --- | --- |
| **Ears, held-out**: 104 clips in two voices the rules were never tuned on (edge-tts Madhur and Swara), shop noise (fan, hum, needle) at 10 dB SNR, scored by the app's own reader | **Sarvam Saaras v4: 99/104 (95%)**. Groq Whisper large-v3: 48/104 (46%). Sarvam p50 about 325 ms. |
| Ears, development set: 55 phrases at 10 dB (the reader was tuned on this set) | Sarvam 51/55, Whisper 15/55 |
| **Reply agent (L5)**: 24 fact sets, Hindi and English, real model | The model's own wording kept **23/24** times (acks) and **22/22** (questions); the one replaced line was a spelling variant. **No line said a number, name or fact that was not written**: the code check replaced the ones that tried (an ack once claimed "phone number written" for a new customer; it is now refused and tested). p95 715 ms. |
| **Book agent**: 16 questions and updates about past orders, plus 2 lines that must NOT go to the book | **15/16**; the miss was a busy-minute failure, which the phone now answers with its own reader |
| Full scripted calls through every agent (A: blouse with small talk, 21 checks; B: blazer and trousers off-script, 31 checks) | A **21/21**, B **30/31** on the night of 12 December. A repeat on 13 December ran into Groq's daily free token limit on accounts 1 and 2 (see limitations) |
| Same-name customers, rate card edits, trial date, day load, call-record deletion date | All unit-tested (`npm test`). The rate card, trial date, day-load picker and call record were also checked on screen in headless Chrome at 390 and 1024 px; the same-name question was checked by unit test only |
| **Full regression, evening of 13 December** (calls A–I: blouse with small talk, blazer and trousers, a demo blazer, book questions, a noisy shop with phone calls in between, corrections and undo, and more), with the fast path on | **148/148 slip checks** after one fix found by this run ("bas itna hi" at the new address question did not close the order). p50 **1.6 s**, p95 2.8 s per turn before voice; 25 of 82 turns on the fast path |
| Live site, 13 December: *"shirt 480, pant 380"* then *"200 advance mila"* | Shirt ₹480, pant ₹380, total ₹860, advance ₹200; no page errors |
| Automated tests (`npm test`) | **310 passing** |

### Earlier results (fitting screen engine)

Naap's voice was tested end to end, not only the parser. The `eval/` folder holds the test bench: synthetic tailor speech goes through the real segmenter, recognizer, repair layer and conversation logic, and the final slip is scored against the truth. The real recording is private and is not in the repository.

| What was tested | Result |
| --- | --- |
| 55 tailoring phrases, synthetic Hindi voice, on-device Whisper | Exact measurements rose from **47% to 91%** after the repair layer. This is a development set: the repair rules were written from these same mishearings, so it is not a held-out score. |
| Full 60–75 s fittings with a sewing machine, fan, TV, a customer talking, and corrections (synthetic) | Noisy blouse **7 of 8** and noisy kurti **7 of 8** fields exact. **No wrong value reached the slip.** Missing values stayed blank and Naap asked for them. |
| One real 89 s recording from a home: two tailors, a customer, children, Hindi mixed with Bengali (via Groq) | Of the three values checked against the tailor's notes, two matched (पूरी लंबाई **36**, सीट की गोलाई **46**) and one was wrong: the bottom was heard as **18**, her note says 49. This is a known weak spot. |
| Approval and finish phrases (*"हाँ"*, *"हाँ लिख दो"*, *"ठीक है लिख लो"*, *"बिल्कुल सही"*, *"होगया"*) | Recognised correctly |
| 44 everyday sentences (*"दीदी चाय लोगी"*, *"साड़ी बहुत सुंदर है"* and others) | None changed, and none became a measurement |
| Shop talk that contains numbers, from an independent review (*"शादी पच्चीस तारीख को है"*, *"मेरी बेटी बीस साल की है"*, *"बाहर तीस डिग्री है"*, 16 sentences) | Before the fix, 11 wrote a measurement. Now **none does**. |
| Independent 160-phrase stress set (Hindi, Hinglish, English, Bengali, noisy spellings, money, dates, chatter, corrections) | **160 of 160 pass.** Includes “सवा सौ” = 125, “14 and three quarters”, “15 दिसंबर”, and centimetres converted to inches (66 cm → 26″, and Naap says it converted). The set was written by an independent reviewer; two expectations were updated once centimetre conversion was added. |
| Cloud recognition busy (Groq answers 429 every time), in Chrome with a mocked API | The app retries for about 2 s, switches to the phone's own recognition, says *"आख़िरी नाप दोबारा बोलिए"*, and the fitting continues |
| Live end-to-end runs (a virtual microphone feeding the real app) | Each run found real bugs. Each was fixed, with a test added. |
| Ask Naap rules: 60 tuning phrases (Hindi, Hinglish, English) | 60 of 60. This is the set the rules were written against. |
| Ask Naap rules: 30 phrasings written separately and not tuned on | **26 of 30 (87%) on the first run.** The four misses had general causes (*आया*, money words, *प्लान*, *'s*), which were fixed; it now scores 30 of 30, so it is no longer a held-out score. |
| Sample book isolation, backup restore, migration from the old book, proposal flow, customer slip and catalogue save (Chrome, scripted) | 11/11, 14/14, 9/9, 7/7 and 14/14 checks pass |
| Offline: first visit online, then reload with the network off | The app, the sample orders and the fonts load; `/api` is never served from cache (10/10 checks) |
| Responsive check: every screen at 360, 390, 820 and 1366 px | No sideways scrolling and no page errors |
| Automated tests at that time (`npm test` + `npm run test:py`) | 215 passing (212 + 3) |
| Docker build from a clean export, with no keys | Starts and serves the app, with the browser's speech service as fallback. The natural voice works. |

**What these numbers do and do not show.** The strongest numbers come from synthetic speech, and the demo video is a scripted fitting with a synthetic tailor voice played into the real app. The one real recording shows the app works on real audio, and it also shows the gaps listed under [Known limitations](#known-limitations). More real fittings are the next step.

## Deploy

### Vercel

The repository is ready for Vercel. `vercel.json` builds the Vite app and serves the voice API from `api/` as serverless functions: Groq recognition in Node, and Naap's natural voice in Python.

1. Import this repository at [vercel.com/new](https://vercel.com/new). Vercel reads the settings from `vercel.json`.
2. Optional: under **Settings → Environment Variables**, add `GROQ_API_KEY`, and `CF_ACCOUNT_ID` + `CF_API_TOKEN` for the backup recognizer.
3. Deploy.

The live example is at https://naap-eight.vercel.app/. On Vercel, local Whisper and live captions are not available. Recognition uses Groq when the key is set; when Groq is busy or over its limit it uses Cloudflare Workers AI (Whisper large-v3 turbo) if configured, within a daily budget; and otherwise the browser's speech service.

### Docker

`docker compose up --build`, as described in [Quick start](#quick-start). Compose reads `.env` when it exists and passes `GROQ_API_KEY` and the optional `CF_*` keys into the container.

## Configuration

All settings are optional. Copy `.env.example` to `.env` to start.

| Variable | Default | Purpose |
| --- | --- | --- |
| `GROQ_API_KEY` | empty | Cloud recognition with Whisper large-v3 (Groq free plan), and the Ask Naap fallback (`openai/gpt-oss-20b`) |
| `GROQ_API_KEY_2` … `GROQ_API_KEY_10` | empty | More Groq accounts for the agents and recognition. Each must be a separate Groq organization, because limits are per organization, not per key |
| `GEMINI_API_KEY` | empty | Last cloud fallback for agents that never see names or phone numbers |
| `CF_ACCOUNT_ID`, `CF_API_TOKEN` | empty | Backup recognizer on Cloudflare Workers AI when Groq is busy (Vercel and self-hosted) |
| `CF_DAILY_MINUTES` | `180` | Audio minutes a day the backup may use (the free allowance is about 214) |
| `NAAP_VOICE` | `en-US-EmmaMultilingualNeural` | Naap's voice, e.g. `hi-IN-SwaraNeural`, `hi-IN-MadhurNeural`, `bn-IN-TanishaaNeural` |
| `NAAP_FREE_VOICE` | `1` | `0` uses the browser's voice only |
| `NAAP_PUBLIC_ORIGIN` | empty | The public address of the deployment, e.g. `https://naap-eight.vercel.app` |
| `NAAP_HOSTS` | empty | Self-hosting: extra host names the server answers to, comma-separated |
| `HOST` | `127.0.0.1` | Address the server listens on (`0.0.0.0` inside Docker) |
| `NAAP_ALLOWED_ORIGINS` | empty | Other sites allowed to use this voice API, comma-separated (e.g. a stage deployment) |
| `SARVAM_API_KEY` | empty | First cloud recognizer: Sarvam Saaras v4 with 50 tailoring key terms (₹0.49 a minute). Without it, recognition starts at Groq Whisper |
| `NAAP_SARVAM_VOICE` | empty | `1` makes the local server speak with Sarvam Bulbul (paid) instead of the free Edge voice. The Sarvam key alone never changes the voice |
| `NAAP_PYTHON` | `python` | Python for the local recognizer and voice workers |
| `NAAP_MODEL` | `.voice-model` | An existing faster-whisper model folder |
| `NAAP_THREADS` | up to 4 | CPU threads for local recognition |
| `NAAP_DENOISE` | `1` | `0` turns off the noise reduction step |
| `PORT` | `3000` | Server port |

## Privacy and security

- **Shop data stays on the device**, in the browser's IndexedDB, and Naap asks the browser to keep it permanently. **Backup** in Settings saves a copy through the phone's share sheet (or downloads it), Today reminds the tailor weekly, and **Restore from backup** checks the file and puts it back.
- **Ask Naap** answers from rules on the phone. Only when the rules cannot read a question is its text (at most 300 characters) sent to Groq; names and amounts in the question go with it, but the book never does. The reply is checked on the phone before anything is shown, and any change waits for the tailor's tap.
- **WhatsApp messages never include measurements**, except the customer slip, which the tailor chooses to send.
- **Recognition:** each phrase goes to Sarvam (India) first, then Groq or Cloudflare when Sarvam is busy, only to be turned into words. With the local recognizer, audio never leaves the computer. Without a cloud key, the browser's speech service is used, and Chrome sends that audio to Google.
- **The call record stays with the order, on the phone.** The call's words, its important points and its audio (Opus, about 180 KB a minute) are kept with the order to settle "we never said that". The screen shows a red "recording" chip with a **Don't keep** button; Settings can turn audio off. Everything is **deleted by itself 30 days after delivery** (audio never stays more than 180 days), can be deleted any time from the order page, and is never put in backups or uploaded.
- **Naap's spoken sentences** include the customer's name, measurements, prices and delivery dates. They are sent to Microsoft's neural voice service to be spoken. On a self-hosted server, `NAAP_FREE_VOICE=0` turns this off and the browser's voice is used instead.
- **Keys stay on the server** and are never sent to the browser. The voice API accepts only Naap's own pages: a fixed list of sites (`NAAP_PUBLIC_ORIGIN`, `NAAP_ALLOWED_ORIGINS`), plus the deployment's own address on Vercel. Requests without an `Origin` header are refused. This stops other websites from using the voice through a visitor's browser. It does not stop a script, so every route is also rate-limited: per address (20 recognitions and 40 spoken sentences a minute), plus an overall cap of 15 recognitions a minute per server instance, kept below Groq's limit. Audio is capped at 1 MB and text at 400 characters, and every input is validated. Voice audio is sent with `Cache-Control: no-store`.
- **Security headers** (`vercel.json`): a strict Content-Security-Policy, `X-Frame-Options: DENY`, `nosniff`, a same-origin referrer policy, a Permissions-Policy that allows only the microphone, and Cross-Origin-Opener and Cross-Origin-Resource policies.
- **Self-hosting:** the server listens on `127.0.0.1` by default and answers only to the host names in `NAAP_HOSTS` (plus localhost), which blocks DNS-rebinding attacks.
- **Backups are untrusted input.** Restore checks every field, refuses a damaged or oversized file, downloads a copy of the current book first, and offers Undo.
- **No accounts, analytics or trackers.** `.env` is excluded from git and from Docker builds, and `.env.example` contains only empty values.

## Dependencies, cost and outage risk

| Dependency | Used for | Cost | If it is unavailable |
| --- | --- | --- | --- |
| [Groq](https://console.groq.com/docs/rate-limits), Whisper large-v3 | Cloud recognition | Free plan, rate-limited | Cloudflare backup if configured, local Whisper if installed, otherwise the browser |
| [Cloudflare Workers AI](https://developers.cloudflare.com/workers-ai/models/whisper-large-v3-turbo/), Whisper large-v3 turbo | Backup recognition | Free daily allowance, then about $0.0005 a minute; capped by `CF_DAILY_MINUTES` | The browser |
| [Sarvam](https://docs.sarvam.ai) Saaras v4 | First cloud recognizer | ₹0.49 a minute, billed per second (₹100 free credit) | Groq Whisper, then Cloudflare, then the browser |
| Groq, `gpt-oss-120b`, `gpt-oss-20b`, `qwen3.8-27b`, up to 10 accounts (each a separate Groq organization) | The call's agents and Ask Naap | Free plan: per model, 8K tokens a minute and 200K a day | The next account or model; then Gemini for agents that never see names; then the app's own rules |
| Groq, `openai/gpt-oss-20b` | Ask Naap, for questions the rules cannot read | Free plan | The rules still answer what they can; otherwise Naap says it did not understand and shows example questions |
| [faster-whisper](https://github.com/SYSTRAN/faster-whisper) with [Collabora's small Hindi model](https://huggingface.co/collabora/faster-whisper-small-hindi) | Offline recognition | Free, runs on a CPU | Browser speech service |
| Browser Web Speech API | Fallback recognition | Free | Type the values |
| [Vosk](https://alphacephei.com/vosk/models), small Hindi and Indian English | Live captions (self-hosted only) | Free | No live captions; final transcripts are unaffected |
| Microsoft Edge neural voices via [edge-tts](https://github.com/rany2/edge-tts) | Naap's voice | Free; unofficial endpoint | Browser voice, automatically |
| Vercel Hobby, or Docker | Hosting | Free | Self-host with Docker |

Everything except Sarvam is on a free plan. Sarvam costs ₹0.49 a minute of speech, so a 3-minute order call is about ₹1.50; without a Sarvam key Naap uses the free recognizers. Paid tiers are charged per use, not per seat.

## How Naap compares (checked 29 Nov – 13 Dec 2026)

| | Naap | Taive | SeamFlow | Juvee | Darzee | TailorMate |
|---|---|---|---|---|---|---|
| Talk instead of type | Whole fitting as a conversation | One-shot order capture | Commands and questions | Paid "AI Voice" credits | Typed | Typed |
| Hindi / Hinglish by voice | Yes | Not listed | Not listed | Tamil, Malayalam screens | Hindi screens, typed | No |
| Leads: asks next, checks every number | Yes | Not shown | Confirmation card | Not shown | No | No |
| Free, no cap on orders | Yes | Free for now | Not shown | 20 orders/month | First 100 users | No |
| Paid price | ₹99/month or ₹799/year | Later | Not shown | From ₹10,190/year | Paid tiers | ₹390–3,550 |

"Not shown" means it is not on the product's public pages. What others have that Naap adds next: automatic WhatsApp
invoices, notebook-photo import, cloth stock by the metre, and staff, GST and branches.

## Plans

| Plan | For | What | Price |
|---|---|---|---|
| Free | Every tailor | Unlimited orders, customers and bills (the book is on the phone and costs us nothing), 60 AI voice fittings a month | ₹0 |
| Ghar | Home-based tailors with no GST, setup verified | Everything in Free, 120 AI voice fittings a month, early features | ₹0 |
| Pro | Boutiques and luxury studios | 300 AI voice fittings a month, staff logins, GST bill, branches, automatic WhatsApp, cloud backup | ₹99/month or ₹799/year |

One AI fitting costs about ₹1–2 today (an estimate, not yet measured in pilots); the target is ₹0.3 through the fast
path, a small tuned model and volume rates. Pro pays for the free tiers.

## Known limitations

- **Groq's free daily token limit** (200K tokens per model per account, refilled continuously) is the ceiling for the agents. A long eval day used most of two accounts. The live deployment now rotates across ten separate Groq accounts (about 2M tokens a day per model) and falls back account by account and then to its own rules, but a real product serving many shops would move to Groq's pay-as-you-go tier rather than many free accounts.

- **Accuracy on real speech is not yet measured at scale.** The strongest numbers come from synthetic speech and one real recording. Accuracy will vary with other speakers, accents and background noise.
- **Bengali and Hindi mixing is the main weak spot.** On the real recording, the bottom measurement was heard as 18, and the tailor's note says 49.
- **The free natural voice uses an unofficial endpoint** and may stop working without notice. Naap then uses the browser's voice.
- **Offline recognition needs a 2.3 GB model download** and runs on the CPU. Live captions are available only on the self-hosted server.
- **Local recognition is not available on Vercel.** The live site uses Groq (key configured) or the browser's speech service.
- **Browser speech recognition depends on the browser.** Chrome and Edge work best.
- **Each device keeps its own data.** Sync between devices is not built yet. Use **Backup** and **Restore from backup** in Settings to move data.
- **Menswear words** (वास्कट, बंद गला, सदरी, इनसीम and others) were added from common usage and have not yet been checked with a working men's tailor.
- **The Cloudflare backup recognizer** is tested against a mocked API; it has not yet been run against a live account.

## Roadmap

- Test with 10 working tailors, and publish an accuracy log from real fittings
- Play Store app; automatic WhatsApp receipts and stage updates (WhatsApp Business API); notebook-photo import; cloth stock
- Marathi, Gujarati, Tamil and Telugu (Sarvam already hears 22 Indian languages)
- Pro tier: staff and karigar logins, job cards, GST bill
- A Bengali interface and a Bengali voice
- Sync between a shop's devices
- Branches and a cutter's view (shown today only as a labelled preview on sample data)

## Project structure

```
api/        Vercel serverless functions: Groq recognition, natural voice, provider status
docs/       Screenshots and the demo thumbnail used in this README
eval/       Voice test bench: corpus, synthesis, end-to-end runner and scoring
public/     Icons, link-preview image, audio worklet, service worker
server/     Express server, recognizer and voice workers (Python), server tests
src/ui/     The book: shell, Today, orders, order page, customers, money, Ask, settings, onboarding, preview
src/app/    The fitting screen, measurement board, catalogue and showroom
src/lib/    Voice pipeline, repair layer, parser, conversation, Ask rules, storage, history and billing (with tests)
```

## Acknowledgements

- **Recognition:** [Collabora faster-whisper-small-hindi](https://huggingface.co/collabora/faster-whisper-small-hindi) (CC BY 4.0), [faster-whisper](https://github.com/SYSTRAN/faster-whisper) (MIT), and the OpenAI Whisper models.
- **Captions:** [Vosk](https://alphacephei.com/vosk/) (Apache 2.0).
- **Voice:** [edge-tts](https://github.com/rany2/edge-tts). Test-bench voices: [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (Apache 2.0).
- **Fonts:** Anek Devanagari and Archivo (SIL Open Font License).
- **Demo music:** “Safar” by ASHUTOSH, licensed under CC BY 3.0, via [BreakingCopyright](https://breakingcopyright.com/song/ashutosh-safar).
- **Tailor statistics:** [Data For India](https://www.dataforindia.com/the-rise-of-custom-tailoring/).
- Thanks to the tailor who shared the real measurement terms and a recorded fitting.
