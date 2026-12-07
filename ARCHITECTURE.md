# CalmBridge AI — Technical Architecture & Safety Specification

**SparkX National AI Challenge 2026–27 · Senior Category S2 (HealGen: Accessible Healthcare & Diagnostics)**  
**Tagline:** *Bridging Communication Through Personalised Intelligence.*  
**Core Philosophy:** *"Don't make people adapt to technology. Make technology adapt to how people communicate."*

---

## 1. System Architecture

CalmBridge AI follows a local-first, privacy-preserving browser architecture paired with a lightweight Express proxy so the Gemini API key stays strictly server-side:

1. **Client UI (`React 19 + TypeScript + Tailwind v4`)**:
   - **Home / Companion (`src/pages/Chat.tsx`)**: Calm chat-only starting screen with Bridge, adaptive quick-access chips (*including "I need help expressing myself"*), inline Cool-Downs, inline Feelings Detective, and SSE streaming replies.
   - **Prepare to Speak (`src/pages/PrepareToSpeak.tsx` + `src/backend/prepEngine.ts`)**: Respectful 8-part preparation toolkit for real upcoming conversations (appointments, school/work, asking for help, explaining something difficult) with zero gamification, scores, levels, or badges.
   - **Daily Check-in (`src/pages/DailyCheckin.tsx`)**: Visual feeling picker, 5 profile-adapted communication activities, and optional 1–10 numeric scales (`stressLevel`, `wellbeingLevel`, `communicationComfort`, `energyLevel`, `hadCommunicationDifficulty`).
   - **Insights & My Progress (`src/pages/Insights.tsx`)**: Local-first + verified AI insights extraction (`insightsEngine.ts`), strictly excluding crisis chats, plus real data-driven Weekly/Monthly trend comparison (`trendsEngine.ts`) and SVG charting (`WellbeingTrendChart.tsx`).
   - **Care Circle & Professional View Demo (`src/pages/CareCircle.tsx`, `src/pages/ProfessionalViewDemo.tsx`)**: Consent-first packet builder, explicit Professional Dashboard authorisation/revocation controls, simulated local clinician passcode gate, and a structured Patient Overview with private chat transcripts excluded by default.
2. **Client Storage (`src/backend/database.ts`)**:
   - 16 IndexedDB collections (with automatic `localStorage` fallback): `profile`, `checkins`, `activities`, `conversations`, `goals`, `summaries`, `cards`, `emotionEntries`, `speechPrep`, `values`, `careCircle`, `sharedPackets`, `kbDocuments`, `counsellorNotes`, `insights`, `cooldowns`.
   - Separate stores ensure raw chat conversations remain isolated from Care Circle Share Packets and structured check-in summaries.
3. **Express API Proxy (`server.ts`)**:
   - `/api/ai/status` — reports whether `GEMINI_API_KEY` is configured (never exposes the key).
   - `/api/ai/stream` — Server-Sent Events (SSE) endpoint streaming `@google/genai` responses with `thinkingLevel: ThinkingLevel.MINIMAL`.
   - `/api/ai/generate` — bounded JSON generation for thought grouping, structured insights, and reflection drafts.

---

## 2. AI Workflow & Personalisation Pipeline

1. **Pre-Flight Local Safety Check (`src/backend/safety.ts`)**:
   - Evaluates input in <1 ms before any network request.
   - Self-harm / crisis keywords immediately bypass Gemini and Insights extraction, presenting verified crisis numbers (`112` Emergency, `14416` / `1800-891-4416` Tele-MANAS) and `"Ask for help"`.
   - Symptoms/medicines keep strict non-diagnostic framing (converted to questions for a qualified clinician).
2. **Hybrid In-Browser RAG (`src/backend/ragEngine.ts`)**:
   - Chunks 10 sample educational guides (`"Demonstration material"`, explicitly *not* clinically validated) plus user-uploaded `.txt`, `.md`, and `.pdf` (lazy-loaded `pdfjs-dist`).
   - Builds an in-memory **TF-IDF + 64-dimensional L2-normalized dense concept/char-trigram vector index** once at startup.
   - Scores queries with hybrid cosine similarity (`0.72 * TF-IDF + 0.28 * Dense Vector`), returning `NO_MATCHING_GUIDANCE_NOTICE` if nothing clears `MIN_RELEVANCE_THRESHOLD (0.14)`.
3. **Personalisation & Post-Processing (`src/backend/personalisation.ts`)**:
   - Injects user preferences (`shortSentences`, `simpleWords`, `stepByStep`, `extraTime`, `responseLength`, `interactionStyle`), approved Values, and `"Remember this"` context into compact prompts (`maxOutputTokens`: 250 / 400 / 600).
   - Deterministic post-processing splits long clauses, enforces sentence caps, and adds a `"how my profile shaped this reply"` explanation on every turn.
4. **Output Safety Filter**:
   - `validateAiOutput()` blocks diagnostic claims (`"you have autism/depression..."`) or medication directives (`"take X mg"`), replacing unsafe outputs with supportive, non-diagnostic language.

---

## 3. Data-Driven Analytics & Pattern Attention Rules (`src/backend/trendsEngine.ts`)

- **Weekly Comparison Formula**:
  $$\text{Percent Change} = \text{round}\left(\frac{\text{Current 7-day Avg} - \text{Previous 7-day Avg}}{\text{Previous 7-day Avg}} \times 100\right)$$
- **Insufficient Data Guard**: If either 7-day window contains fewer than 2 numeric entries, displays `"Not enough data for comparison"`. No numbers are invented or randomized.
- **Rule-Based Attention Flag**: Compares stress increase (`>= threshold%`) or communication comfort drop (`<= -threshold%`), configurable in Profile & Insights (`10% / 15% / 20% / 30%`). When triggered, suggests reviewing with a healthcare professional—requiring explicit user review before adding to any Care Circle packet.

---

## 4. Implementation Honesty Matrix

| Capability | Current Prototype Status | Notes & Future Production Path |
| --- | --- | --- |
| **Gemini Streaming Chat, Thought Grouping & Scripts** | **Fully Implemented** | Runs via `/api/ai/stream` & `/api/ai/generate` with `AbortController`, 8s timeout retry, and automatic offline Demo fallback. |
| **IndexedDB Local Persistence & Export/Delete** | **Fully Implemented** | Persists all 16 stores in the browser with one-click export and full local deletion. No multi-device cloud sync yet. |
| **Hybrid RAG (TF-IDF + Dense Vectors + Lazy PDF.js)** | **Fully Implemented (In-Browser)** | Runs in TypeScript memory without an external vector DB; future versions can add remote ChromaDB/pgvector for shared clinic libraries. |
| **Weekly Trend Math, SVG Chart & Rule Attention Flags** | **Fully Implemented** | Deterministic calculations on real stored check-ins; verified via SparkX 14-day dataset (`+20%` stress, `+15%` comfort, `6/7 days`). |
| **Care Circle Consent & `mailto:` / `.txt` Sharing** | **Fully Implemented (Local)** | Never auto-sends emails or messages; opens user's local mail app or downloads `.txt`. |
| **Professional View & Passcode Gate** | **Simulated for Demonstration** | Demonstrates role separation and access revocation locally (`code: 2026`), without server-side authentication or cryptographic encryption. |
| **Encrypted Clinician Inbox & Hospital Sync** | **Future Development** | Requires authenticated backend user/clinician accounts, end-to-end encryption, and HIPAA/DPDP-compliant infrastructure. |
