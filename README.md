# CalmBridge AI

**SparkX National AI Challenge · HealGen (Accessible Healthcare & Diagnostics) · Senior Category S2**

> *"Don't make people adapt to technology. Make technology adapt to how people communicate."*

CalmBridge AI is a personalised communication and well-being companion built for people who find it hard to say what they think, feel, and need. It features **Bridge** (`🌉`), a calm, plain-language companion who helps users (1) find words, (2) settle down with interactive cool-downs, (3) sort out feelings with the Feelings Detective, (4) prepare calmly for real conversations in **Prepare to Speak**, (5) reflect on gentle Insights from their own chats and prepared talks, and (6) share only what they choose with doctors, counsellors, teachers, or parents in their Care Circle.

**Important Boundary Statement:** CalmBridge AI is strictly a **supportive communication tool** — **not** a medical device, **not** speech therapy, **not** a diagnostic system, and **not** a substitute for doctors, counsellors, speech therapists, teachers, or caregivers.

---

## 1. Setup & Configuring a Free Gemini API Key

### Local Setup
1. Install dependencies:
   ```bash
   npm install
   ```
2. Add your Gemini API key in `.env` (or in Google AI Studio **Settings > Secrets**):
   ```bash
   GEMINI_API_KEY="YOUR_FREE_GEMINI_API_KEY"
   ```
3. Start the full-stack server on port `3000`:
   ```bash
   npm run dev
   ```
4. For production build & start:
   ```bash
   npm run build
   npm start
   ```

### How to Get a Free Gemini API Key
1. Open [Google AI Studio](https://aistudio.google.com/) and sign in with your Google account.
2. Click **Get API key** and create a key in a free-tier project.
3. Paste it into `.env` locally or **Settings > Secrets** in Google AI Studio Build. Never hard-code the key in browser code.
4. The active Gemini models (`chatModel` and `insightsModel`) are kept in one config constant inside `src/backend/aiConfig.ts` (`gemini-3.1-flash-lite`).

> **Automatic Demonstration Mode:** If no API key is configured or a live request fails after a quick retry, CalmBridge AI switches cleanly to **Demo mode** (`"Demo mode - rule-based replies, no AI model was used"`). Feelings Detective, Interactive Cool-Downs, **Prepare to Speak** (thought grouping, cue cards, backup phrases, and scripts), Insights (local extraction), Communication Cards, Daily Check-in, Values, Summaries, and Care Circle all continue working offline using real local rules and RAG retrieval.

---

## 2. Project Architecture

```text
server.ts                          # Express proxy (/api/ai/stream SSE, /api/ai/generate, /api/ai/status) + Vite/static
src/
  backend/
    aiConfig.ts                    # Single model constants (gemini-3.1-flash-lite), token caps (250/400/600), helpline numbers
    types.ts                       # Shared TypeScript types for all 16 IndexedDB collections
    database.ts                    # IndexedDB wrapper (+ localStorage fallback): profile, checkins, activities,
                                   #   conversations, goals, summaries, cards, emotionEntries, speechPrep,
                                   #   values, careCircle, sharedPackets, kbDocuments, counsellorNotes, insights, cooldowns
    personalisation.ts             # Profile + Values rule engine, rolling summary builder, overwhelm & prep cues, script enforcement
    ragEngine.ts                   # Pre-built hybrid TF-IDF + 64-dim dense concept-vector retrieval + lazy-loaded pdf.js
    safety.ts                      # Crisis detection, clinical boundary notes, and AI output validator
    insightsEngine.ts              # Local-first + verified AI background insights extractor (crisis chats strictly excluded)
    perfLogger.ts                  # Dev-only hidden latency logger (safetyMs, ragMs, ttftMs, totalMs)
    prepEngine.ts                  # Prepare to Speak engine (thought grouping, streaming scripts, cue cards, backup phrases, reflections)
    trendsEngine.ts                # Data-driven weekly/monthly check-in averages, exact % comparison & configurable attention flags
    demoDataset.ts                 # Reproducible, resettable 14-day SparkX synthetic demo dataset (+20% stress, +15% comfort, 6/7 days)
    voiceTools.ts                  # Neutral speechSynthesis playback, SpeechRecognition/MediaRecorder capability checks, optional WPM helper
    sharing.ts                     # User-controlled Share Packet builder (includes Approved Insights & opted-in Preps), mailto:, .txt export
    aiEngine.ts                    # AIProvider interface (GeminiServerProvider SSE + RuleBasedDemoProvider + in-memory cache)
  knowledge_base/sample_resources/ # 10 sample educational communication guides ("Demonstration material")
  components/
    Sidebar.tsx                    # Connected-bridge SVG brand mark + navigation + AI/Demo badge
    WellbeingTrendChart.tsx        # Accessible SVG 7-day / 30-day trend chart driven strictly by stored check-ins
    CoolDownWidget.tsx             # 5 interactive <2 min cool-downs (zero model calls) + "How do you feel now?" outcome saver
    InlineFeelingsDetective.tsx    # 7-step Feelings Detective launched directly inside Chat from "I'm not sure how I feel"
    AskForHelpModal.tsx            # Prepares editable "I'm finding things hard right now" message to trusted contact
    ConfirmModal.tsx               # Accessible confirmation dialog
  pages/
    Chat.tsx                       # Calm, chat-only Home: greeting, 4 adaptive chips, check-in status, streaming chat & inline tools
    Insights.tsx                   # Reflection & Patterns page (5 insight categories, Prepared Conversations, Ready-to-share, My progress)
    FeelingsDetective.tsx          # Dedicated Feelings Detective page + editable Case File + real count "Clues over time"
    PrepareToSpeak.tsx             # Calm, adult-friendly 8-part preparation toolkit for real upcoming conversations
    Values.tsx                     # 12-value card sort (pick up to 5) -> usable sentences + personalisation wiring
    DailyCheckin.tsx               # Large visual check-in + 5 profile-adapted activities
    Cards.tsx                      # 6 preset cards + large view + Play aloud TTS + personalised card generator
    Summary.tsx                    # Editable summary + Approved Insights & opted-in Preps selector + .txt / Print PDF
    CareCircle.tsx                 # Consent screen, trusted contacts, Share Packet Builder, packet log
    ProfessionalViewDemo.tsx       # Clearly labelled DEMO counsellor preview + reply note loop back to user app
    Profile.tsx                    # Preferences, Knowledge Base uploads (TXT/MD/PDF), synthetic demo profile, Delete all my data
```

---

## 3. Prepare to Speak (`src/pages/PrepareToSpeak.tsx` & `src/backend/prepEngine.ts`)

Prepare to Speak replaces game-like speaking drills with a respectful, adult-friendly toolkit for real upcoming conversations — with **zero points, scores, ratings, badges, levels, streaks, or mascots**:

1. **Start screen ("What do you want to prepare for?")**: Large options (`Appointment (doctor or counsellor)`, `School or work conversation`, `Asking for help`, `Explaining something difficult`, `Something else`), plus *"Who is this with?"* and *"How you prefer to communicate"* (pre-filled from Profile).
2. **Organise my thoughts**: Type or dictate scattered thoughts in any order. Bridge groups *only what you wrote* (+ Profile/Values/Goals + RAG guidance) into at most **3 reorderable/editable key points** and **1 "most important thing to say first"** — never inventing facts or diagnoses.
3. **Choose how to communicate**: Four equal, neutral ways with no option framed as "better": **Say it**, **Read it** (large distraction-free reading view), **Show it** (Save or open as a Communication Card), and **Send it first** (draft a short pre-meeting note with copy, `.txt` download, or `mailto:` — nothing leaves the device unless you press Send).
4. **My script & cue card**: Streaming profile-adapted script (`shortSentences`, `simpleWords`, `stepByStep`, sentence cap), 3-bullet one-glance **Cue Card**, and 2–3 ready-to-use **Openers** — all editable, copyable, downloadable, and saveable as Communication Cards.
5. **If it gets hard**: Instant (zero model call) backup phrases (*"I need a moment."*, *"Can you say that again more slowly?"*, *"I lost my words — can I read this?"*, *"Can we pause for a minute?"*) plus editable **"They might ask..."** suggestions clearly marked as possibilities, not facts.
6. **Optional private rehearsal** (collapsed by default): Listen to your script via browser `speechSynthesis` at your chosen speed (`0.75×`, `1.0×`, `1.2×`) or privately record & listen back via `MediaRecorder` (kept only in memory and discarded when leaving unless you tap **Keep**, with optional `SpeechRecognition` transcript and neutral WPM only when **"Show my pace"** is toggled on).
7. **After the event ("How did it go?")**: Log `It went as planned`, `Partly`, or `I couldn't say it all` with an optional note. Bridge drafts editable *"Next time I would like to..."* and *"What helped"* lines that feed **Insights** and **Conversations I prepared for** — and appear in **Summary** / **Care Circle** *only* if you tick opt-in sharing.
8. **Saved preparations (`speechPrep`)**: Reopen, edit, duplicate, and delete saved plans across page reloads.

---

## 4. How Speed Was Optimised & Real Before/After Benchmarks

1. **Real SSE Streaming (`/api/ai/stream`)**: Replies and Prepare to Speak scripts stream chunk-by-chunk using `generateContentStream`, showing a calm typing indicator immediately (<100 ms).
2. **Fast Model & Minimal Thinking**: Configured `gemini-3.1-flash-lite` in `src/backend/aiConfig.ts` with `thinkingLevel: ThinkingLevel.MINIMAL`.
3. **Compact Prompts & Bounded Output**: Sends only the last 6 messages + rolling summary (`buildRollingSummary`), top 3 RAG passages trimmed to 60 words each (`trimPassageWords`), and a compact rule list (`250` short, `400` medium, `600` detailed tokens).
4. **Pre-Built RAG Index & Lazy `pdf.js`**: Sample Knowledge Base TF-IDF index builds once at startup; `pdfjs-dist` dynamically loads only when uploading a `.pdf`.
5. **Zero-Model Instant Actions**: Preset Communication Cards, all 5 interactive Cool-Downs, Backup Phrases, Cue Card views, simple Daily Check-ins, suggestion chips, and intent starters run in pure TypeScript with zero API latency.
6. **Non-Blocking Background Insights**: Chat and preparation insights run without blocking replies.
7. **Cancellation, Timeout & Clean Fallback**: Sending a new message, clicking Stop, or navigating away aborts the active `AbortController`; 8-second timeout + single retry fall back cleanly to labelled Demo mode.
8. **In-Memory Request Cache**: Identical turns matching task, normalised input, and profile/values version return immediately from memory.

---

## 5. Calm Home, Cool-Downs, Insights & Core Systems

- **Calm, Chat-Only Home (`src/pages/Chat.tsx`)**: Greeting using the user's name, 4 adaptive suggestion chips (including *"I need help expressing myself"* and *"Prepare for a conversation"*), check-in status line, small AI/Demo mode badge, inline **Feelings Detective**, inline **Cool-Downs**, and a tappable **"Prepare for this"** chip whenever a user mentions an upcoming appointment or difficult talk.
- **5 Interactive Cool-Downs (`src/components/CoolDownWidget.tsx`)**: Zero model calls, Stop button on every exercise, Text-only toggle on breathing, and *"How do you feel now?"* saved to `cooldowns`.
- **Insights, Weekly Trends & Attention Check (`src/pages/Insights.tsx`, `src/backend/trendsEngine.ts`)**: Extracts `What you talked about`, `How you described feeling`, `What you needed`, `What helped`, `Things you wanted to say`, **Conversations I prepared for**, factual `Patterns over time`, and real **7-day vs previous 7-day check-in comparisons + SVG chart + configurable attention threshold** (`10–30%`). Strictly excludes crisis chats.
- **Privacy-First Care Circle & Simulated Professional View (`src/pages/CareCircle.tsx`, `src/pages/ProfessionalViewDemo.tsx`)**: User-controlled consent & revocation (`Authorise / Revoke Professional Access`), simulated local clinician access gate (`2026`), private chat transcripts excluded by default, and a reproducible 14-day **SparkX Synthetic Demo Dataset** (`src/backend/demoDataset.ts`).
- **Safety (`src/backend/safety.ts`)**: Everyday stress phrases allow normal support; crisis/self-harm thoughts skip AI and insights, display `112` Emergency and `14416` / `1800-891-4416` Tele-MANAS (**verify local numbers**), and offer **Ask for help**; symptom or medicine notes stay strictly as the user's own questions for their clinician.

See [`ARCHITECTURE.md`](./ARCHITECTURE.md) for the full technical architecture, AI workflow, hybrid vector RAG specification, weekly trend formulas, and an honest **Implemented vs. Simulated vs. Future Work** matrix.

---

## 6. Known Limitations & Future Work

- **Local-only storage**: Data lives in the user's browser (`IndexedDB` / `localStorage`) and does not sync across devices.
- **In-browser hybrid RAG**: Combines TF-IDF with 64-dim concept/n-gram embeddings in memory without an external vector database like ChromaDB.
- **Simulated clinician auth gate**: `Professional View (Demo)` uses a client-side demo passcode (`2026`) and local consent toggle rather than server-side encrypted clinician authentication.
- **PDF & Speech browser limits**: Scanned image-only PDFs without embedded text require OCR; live `SpeechRecognition` and `MediaRecorder` availability depends on browser permissions and platform support (always optional — typing, reading, cards, and copy/download work everywhere).
- **Future Work**: Encrypted authenticated sync for clinics/schools, live clinician inbox replacing `Professional View (Demo)`, and clinician-authored content for the `Professionally reviewed` Knowledge Base tier.

---

## 7. Verification & Test Results

Verified via `npx tsx scripts/run_tests.ts`, `npm run build` (`vite build`), and `npm run lint` (`tsc --noEmit`):

- **T1–T10, T12–T15 (Core App)**: Profile persistence, Daily Check-in, Live Gemini streaming, deterministic profile style switching, RAG retrieval & zero-source fallback, 7-section Summary, reload persistence, Demo mode, Feelings Detective, Values Compass, Care Circle Share Packet, and Safety boundaries.
- **S1–S5 (Speed & Streaming)**: Live SSE streaming, in-memory cache hit, `AbortController` cancellation, zero-model instant actions, and isolated no-key Demo server fallback.
- **H1 & I1–I7 (Cool-Downs & Insights)**: Everyday overwhelm detection, cool-down outcomes, all 5 insight categories with verbatim quotes, `>= 3` pattern threshold, strict crisis-chat exclusion, Ready-to-share flow, and `"Clear all insights"`.
- **P1–P10 (Prepare to Speak)**: Thought grouping (`<= 3` points), streaming adapted scripts, 3-bullet Cue Cards, instant backup phrases, four equal routes, `mailto:` drafts without auto-sending, optional voice helpers & keep/discard logic, zero scores/badges/games, `speechPrep` persistence, after-event reflections, and Demo mode.
- **M1–M6 (Structured Indicators, Trends, Consent & Hybrid RAG)**: Optional 1–10 check-in scales, exact `+20%` stress / `+15%` comfort math & configurable attention flags, reproducible/resettable SparkX 14-day synthetic dataset, professional access revocation & chat-transcript exclusion, hybrid vector paraphrase retrieval, and optional self-reported confidence.

*(Honest testing scope: Playwright/Chromium was unavailable in this sandbox, so integration tests were executed via the Node TypeScript suite against the live Express/Gemini server and an isolated no-key Demo server rather than automated browser mic/DOM clicks.)*

---

## 8. 5-Minute Competition Judge Demo Script

1. **0:00 – 0:45 | Calm Chat-Only Home (`Home`)**: Show Bridge's warm greeting using the user's name, tiny `"Checked in today"` indicator, 4 adaptive chips (*including "Prepare for a conversation"*), and non-medical disclaimer.
2. **0:45 – 1:40 | Streaming Assistant & Real RAG (`Home`)**: Ask *"How can I prepare before an appointment?"*, watch live streaming begin immediately, inspect **How my profile shaped this reply** and **Guidance found** (`CB-DEMO-04`), and click **"Prepare for this"** on Bridge's reply.
3. **1:40 – 3:05 | Prepare to Speak (`Prepare to Speak`)**: Choose **Appointment (doctor or counsellor)**, paste messy clinic notes (showing Bridge keeps symptoms/medicines strictly as the user's own questions), generate at most 3 editable key points + streamed profile-adapted script, view the 3-bullet **Cue Card** (`Show it`), preview the **"Send it first"** `mailto:` note (nothing sent automatically), and review instant backup phrases (*"I lost my words — can I read this?"*).
4. **3:05 – 3:55 | Cool-Down & Feelings Detective (`Home`)**: Tap **"Help me calm down"** for a <2 min breathing reset, or tap **"I'm not sure how I feel"** for Feelings Detective.
5. **3:55 – 5:00 | Insights & Opt-In Sharing (`Prepare to Speak` -> `Insights` -> `Care Circle`)**: Log **"How did it go?"** on the preparation, open **Insights** to see `"Conversations I prepared for"` and `"Why am I seeing this?"` verbatim quotes, then toggle **Share in Summary & Care Circle** and preview the packet in **Care Circle** (*"Nothing leaves this device until you press Send"*).
