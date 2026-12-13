<p align="center">
  <img src="docs/banner.jpg" alt="Naap: the tailor talks, Naap writes the order" width="860">
</p>

<p align="center">
  <a href="https://naap-eight.vercel.app/"><img alt="Open the live app" src="https://img.shields.io/badge/live%20app-open-A68149?style=for-the-badge&labelColor=232427"></a>
  <a href="https://naap-eight.vercel.app/app?sample"><img alt="Try the sample shop" src="https://img.shields.io/badge/sample%20shop-try%20it-D9BD85?style=for-the-badge&labelColor=232427"></a>
  <img alt="310 tests passing" src="https://img.shields.io/badge/tests-310%20passing-2F6B4F?style=for-the-badge&labelColor=232427">
</p>

# Naap

**The tailor talks. Naap writes the order.**

Naap is a voice-first AI agent for tailors. While the tailor measures, they just speak in Hindi or Hinglish; Naap runs
the whole order from the fitting to the bill: it asks the next question, checks every number, and fills in the slip,
the bill, the advance, the delivery date, the customer book and the WhatsApp updates. Hands stay on the tape.

Built first for home tailors like the boutique the founder's mother runs, and just as useful for a luxury boutique: a
measurement is a measurement.

> Scaler × Wispr Flow hackathon, **Build for Bharat** · Theme: livelihoods and small business

**Links:** [Live app](https://naap-eight.vercel.app/) · [Sample shop](https://naap-eight.vercel.app/app?sample) ·
[How the AI works](#how-the-ai-works) · [Tested, not claimed](#tested-not-claimed) · [How Naap compares](#how-naap-compares) · [Plans](#plans) · [Run it](#run-it)

---

## What Naap does

### A fitting run by voice, with Naap leading
- **Naap asks the next thing.** After every sentence it reads back what it wrote and asks what is still missing, in the
  order a tailor serves a customer: who → phone → garment → cloth → each measurement → design → price → advance → date → address.
- **Speak naturally.** *"chhati 36, kamar 32, lambai saadhe chaudah"*, in Latin or Devanagari script, with साढ़े, सवा and पौने, and
  tailoring words like मुड्ढा, मोहरी, पूरी लंबाई. A shop can add its own words (Settings → My words).
- **Nothing is written that wasn't said.** Every number is checked in code against the heard words and normal size
  ranges before it reaches the slip. *"nahi, 38"* fixes the last value.
- **Garments are never invented.** *"blouse nahi banana"* removes it; *"kurta hata do, salwar banana hai"* swaps it and keeps the
  measurements; *"hata do"* is never heard as the number 2.
- **Phone numbers are read back digit by digit** and a wrong digit count is caught (*"नंबर में 8 अंक आए, 10 चाहिए"*).
- **Tailoring words explained on the spot:** *"pleat kya hai?"* gets a one-line answer, then the fitting carries on.
- **Each garment has its own price:** *"shirt 480, pant 380"* → ₹480 + ₹380 = ₹860, one advance against the total. With no
  price said, Naap offers one from the shop's rate card.
- **A full delivery day is flagged** and the next free day is offered, using the shop's daily capacity.
- **A returning customer starts from their last fit**, and two customers with the same name are told apart.

### The whole order book
- **आज का काम (today's to-do), worked out from the book:** late work, today's deliveries and trials, customers to tell on
  WhatsApp, money to collect, tomorrow's cutting. Tap a line to open the order, tick it when done.
- **Orders** move through नया → कटिंग → सिलाई → ट्रायल → तैयार → दे दिया, with Undo and history.
- **Money:** payments, dues by age, and a **UPI QR** on every order with a balance, with the amount filled in.
- **WhatsApp messages** (ready, trial, reminder) and a customer slip; a **cutter sheet** with no prices or phone numbers.
- **Catalogue and reference photos** open inside the live fitting, on phones and tablets too.
- **Ask Naap:** *"आज किसकी डिलीवरी है?"*, *"प्रिया का कितना बाकी है?"*, typed or spoken.
- **Works offline.** The app opens without a network and the book lives on the phone.

### Screens

<p align="center">
  <img src="docs/screens/today-laptop.jpg" alt="Today: the day's to-do worked out from the book" width="49%">
  <img src="docs/screens/fitting.jpg" alt="A new fitting: measurements and the slip filling in" width="49%">
</p>
<p align="center">
  <img src="docs/screens/orders.jpg" alt="Orders with progress, delivery dates and balances" width="49%">
  <img src="docs/screens/money.jpg" alt="Money: dues by age and the day's collections" width="49%">
</p>
<p align="center"><img src="docs/screens/today-phone.jpg" alt="Today's to-do on a phone" width="260"></p>

---

## How the AI works

<p align="center"><img src="docs/architecture.jpg" alt="One sentence through five layers" width="900"></p>

Each sentence goes through a LangGraph pipeline (`api/ai/_agents.js`). **Models read the words; code on the phone decides
what is written.**

```mermaid
flowchart LR
  M[Mic] --> E[1 Ears<br/>Sarvam Saaras v4]
  E --> F{Fast path?<br/>code on the phone}
  F -- "measurements only,<br/>short answer to Naap's question,<br/>'X kya hai?'" --> K
  F -- everything else --> O[2 Orchestrator<br/>gpt-oss-120b]
  O --> C[Customer]
  O --> MS[Measurement]
  O --> D[Design & cloth]
  O --> B[Billing & dates]
  O --> BK[Order book]
  C & MS & D & B & BK --> K[4 Checker + call plan<br/>TypeScript on the phone]
  K --> R[5 Naap speaks:<br/>read-back + next question]
  K --> S[(Slip, book, call record<br/>IndexedDB on the phone)]
```

| Layer | What it does | Where |
|---|---|---|
| 1 Ears | Speech → text with Sarvam Saaras v4 (22 Indian languages, 50 tailoring key terms) | `api/voice/_ears.js`, `_sarvam.js` |
| Fast path | Measurement lists, short answers to the question Naap just asked (*"500 rupay"*, *"200 mila"*, *"dukan se"*, *"haan"*, *"bas itna hi"*) and *"X kya hai?"* are read on the phone in about 0.1 s, with no model | `src/agents/fast.ts`, `glossary.ts` |
| 2 Orchestrator | gpt-oss-120b on Groq splits a mixed sentence and routes each part | `api/ai/_agents.js` |
| 3 Five specialists | Customer, measurement, design & cloth, billing & dates, order book; in parallel, each with a short prompt and a strict JSON schema | `api/ai/_agents.js` |
| 4 Checker + call plan | Every number must appear in the heard words and be in range; dropped or swapped garments; phone digit count; day capacity; same-name customers. Then it picks the next missing item, which is why Naap leads | `src/agents/checker.ts`, `turn.ts`, `plan.ts` |
| 5 Reply | Naap's line is built from the checked facts by code (instant); a reply model can reword it (`localStorage naap.replyModel = on`). Common questions are voiced when the fitting opens | `src/agents/pipeline.ts`, `src/lib/speech.ts` |

**Why a squad of agents instead of one prompt:** the specialists run in parallel (faster), each prompt is short (cheaper
and more accurate), and when one fails only that part falls back.

### If anything fails, the fitting carries on

<p align="center"><img src="docs/fallbacks.jpg" alt="Fallback chains and test results" width="900"></p>

| If this fails | Then |
|---|---|
| Speech service | Sarvam → Groq Whisper large-v3 → Cloudflare Whisper → the phone's own recogniser |
| A model is slow or at its limit | gpt-oss-120b → qwen3 27b → Gemini Flash-Lite (never sent names or phone numbers) → the phone's own rules engine |
| Three failures in a row | The agents pause for 60 s and the phone's rules engine takes every sentence |
| No internet | The app opens offline; the book is on the phone |
| The AI proposes a value nobody said | The checker refuses it; Naap reads back what it wrote |

---

## Tested, not claimed

| What | Result (13 Dec 2026) |
|---|---|
| **9 full scripted calls through the real agents** (blouse with small talk, blazer and trousers off-script, a demo blazer, book questions, a noisy shop with phone calls in between, corrections and undo, and more) | **148/148 slip checks**. One bug found by this run (*"bas itna hi"* at the new address question didn't close the order) was fixed and the affected calls re-run |
| Speed per turn, before voice | median **1.6 s**, p95 2.8 s; **25 of 82 turns** took the fast path (≈0.1 s) |
| Ears on 104 held-out clips with fan, machine and hum noise at 10 dB | Sarvam Saaras v4 **95%** vs Groq Whisper large-v3 46%. Honest limit: mostly synthetic voices |
| Live site: *"shirt 480, pant 380"* then *"200 advance mila"* | Shirt ₹480, pant ₹380, total ₹860, advance ₹200; no page errors |
| Automated tests (`npm test`) | **310 passing** |

Not yet measured: accuracy with many real tailors' voices. Pilots with 10 working tailors are the next step.

---

## How Naap compares

Checked on each product's own site or app store, 29 Nov – 13 Dec 2026. "Not shown" means it is not on their public pages.

| | **Naap** | Taive | SeamFlow | Juvee | Darzee | TailorMate |
|---|---|---|---|---|---|---|
| Talk instead of type | **The whole fitting, as a conversation** | One-shot order capture | Commands | Paid add-on | Typed | Typed |
| Hindi / Hinglish by voice | **Yes** | Not listed | Not listed | Tamil, Malayalam screens | Hindi screens, typed | No |
| Leads: asks next, checks numbers | **Yes** | Not shown | Confirm card | Not shown | No | No |
| Free, no cap on orders | **Yes** | Free for now | Not shown | 20 orders/month | First 100 users | No |
| Paid price | **₹99/month · ₹799/year** | Later | Not shown | From ₹10,190/year | Paid tiers | ₹390–3,550 |

What others have that Naap adds next: automatic WhatsApp invoices (month 2), notebook-photo import (month 2), cloth
stock by the metre (month 3), staff, GST and branches (Pro, months 4–6).

## Plans

| Plan | For | Includes | Price |
|---|---|---|---|
| **Free** | Every tailor | Unlimited orders, customers and bills; 60 AI voice fittings a month | ₹0 |
| **Ghar** | Home-based tailors with no GST, setup verified | Everything in Free, 120 AI voice fittings a month, early features | ₹0 |
| **Pro** | Boutiques and luxury studios | 300 AI voice fittings a month, staff logins, GST bill, branches, automatic WhatsApp, cloud backup | ₹99/month or ₹799/year |

The order book runs on the phone, so it costs us nothing. Only AI fittings cost money: about ₹1–2 each today (an
estimate), with a target of ₹0.3 through the fast path, a small tuned model and volume rates. Pro pays for the free tiers,
and the verified home tailors are our design partners.

---

## Privacy

- No account, no analytics. Customers, orders and measurements are stored in IndexedDB on the tailor's own device.
- Speech goes out only to become text. The fallback model never receives names or phone numbers.
- The call record stays on the phone and is deleted 30 days after delivery.

## Run it

```bash
npm install
cp .env.example .env     # add your keys (see below)
npm run dev              # the app
npm test                 # 310 tests
npm run build            # type-check and build
```

| Setting | What for |
|---|---|
| `SARVAM_API_KEY` | Ears (Sarvam Saaras v4) |
| `GROQ_API_KEY` (and optional `GROQ_API_KEY_2` …) | The agents and the backup ears |
| `GEMINI_API_KEY` | The last model fallback |
| `CF_ACCOUNT_ID`, `CF_API_TOKEN` | Cloudflare Whisper backup ears (optional) |

Deploy: `vercel deploy --prod` with the same settings in the Vercel project.

## Project structure

```text
api/ai/      The agent pipeline: orchestrator, 5 specialists, model fallbacks
api/voice/   Ears (Sarvam, Groq, Cloudflare) and Naap's voice
src/agents/  Fast path, glossary, checker, call plan, turn logic (with tests)
src/lib/     Number reader (Hindi/Hinglish), parser, prices, to-do, billing, storage (with tests)
src/app/     The fitting screen, slip, measurement board, catalogue
src/ui/      Today, orders, money, settings, UPI QR
eval/agents/ The scripted full-call tests and browser checks
```

## Roadmap

- **Month 1–3:** 10 pilot tailors and an accuracy log from real fittings · Play Store app · automatic WhatsApp updates · notebook-photo import · cloth stock
- **Month 3–6:** Marathi, Gujarati, Tamil, Telugu · Pro tier with staff and karigar logins, job cards, GST bill, branches
- **Month 6–12:** boutique chains, uniform and production units, an API for made-to-measure brands
