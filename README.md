# MedBridge AI

**Chosen Vertical:** Healthcare & Emergency Response  
**Live Stack:** Next.js 16 · React 19 · TypeScript (Strict) · Zod · Gemini 3.5 Flash-Lite (`@google/genai`) · Vitest + `vitest-axe`

MedBridge AI is a safety-hardened clinical intake and emergency triage bridge that converts messy, unstructured real-world inputs—live voice dictation, handwritten prescription photos, audio recordings, discharge PDFs, and panicked symptom notes—into structured, deterministically verified, life-saving actions.

---

## 1. Chosen Vertical & Problem Statement

In pre-hospital emergencies, rural clinics, and stressed family handoffs, critical clinical context rarely arrives in structured forms. Caregivers dictate fragmented notes under stress, paste discharge snippets, or photograph crumpled medication strips.

Raw generative AI alone is unsafe for clinical triage because probabilistic models can under-triage subtle life-threatening presentations or overlook cross-reactive drug-class allergies. MedBridge AI solves this by pairing **Gemini multimodal clinical structuring** with a **pure, deterministic TypeScript safety verification engine** that enforces hard clinical guardrails before any result reaches the user.

---

## 2. Approach & Decision Logic

MedBridge AI uses a **two-stage AI + deterministic verification architecture**:

```mermaid
flowchart TD
    A["Messy Multimodal Input<br/>(Voice / Photos / Audio / PDF / Text)"] --> B["Client Canvas Image Compression<br/>(&lt;= 1280px, quality &lt;= 0.8)"]
    B --> C["POST /api/triage"]
    C --> D["Content-Type 415 Guard &amp;<br/>Rate Limiter (15 req / 60s per IP)"]
    D --> E["Streaming 18 MB Body Guard +<br/>Zod Schema &amp; Magic-Byte Validation"]
    E --> F{"SHA-256 LRU + TTL Cache<br/>(50 entries, 5 min)"}
    F -- "HIT" --> K["VerifiedTriageResponse<br/>(X-Cache: HIT, Cache-Control: no-store)"]
    F -- "MISS" --> G["Gemini 3.5 Flash-Lite<br/>(XML-Escaped Prompt, JSON Schema, 52s Timeout)"]
    G --> H["Deterministic Clinical Verification Engine"]
    H --> H1["Critical Red-Flag ESI 1 Override"]
    H --> H2["9-Class Drug Allergy Cross-Check"]
    H --> H3["Low-Confidence Review Flag (&lt; 0.65)"]
    H1 --> I["VerifiedTriageResponseSchema +<br/>108 / 112 Escalation &amp; Disclaimer"]
    H2 --> I
    H3 --> I
    I --> J["Cache &amp; Return<br/>(X-Cache: MISS, Cache-Control: no-store)"]
    J --> L["Actionable Triage Dashboard<br/>(ESI Banner, First-Aid, 108/112 Script, SBAR &amp; JSON)"]
    K --> L
```

### Deterministic Verification Rules (`src/engine/verificationEngine.ts`)

Every AI extraction passes through three pure, auditable safety checks:

1. **Critical Red-Flag Override (`CRITICAL_OVERRIDE`):**
   - Strips negated clinical clauses (e.g., *"denies chest pain"*, *"no known allergies"*) while stopping at commas and pivot words and preserving critical negative vitals (*"no pulse"*, *"no breathing"*, *"not breathing"*, *"cannot breathe"*).
   - Scans `rawInput`, `symptoms`, and `vitalRedFlags` for acute coronary syndrome / cardiac arrest, stroke FAST signs, unresponsiveness, severe hemorrhage, anaphylaxis / airway obstruction, and severe respiratory distress or `SpO2 < 90%`.
   - If detected (or if Gemini already assigned `esiLevel: 1`), the engine ensures `esiLevel` is `1` (`CRITICAL_OVERRIDE` when escalated from a lower tier, preserving `VERIFIED` otherwise), prepends a deterministic Step 1 `IMMEDIATE` 108/112 action if absent, and escalates non-urgent or negated dispatch scripts.
2. **Drug-Class Allergy Cross-Check (`FLAGGED_FOR_REVIEW`):**
   - Cross-references `extractedMedications`, `patientContext.currentMedications`, and affirmative `immediateActions` clauses (ignoring protective *"avoid / do not administer / hold"* clauses while catching mixed recommendations) against `patientContext.knownAllergies` and `extractedAllergies`.
   - Covers **9 deterministic drug classes** (Penicillins, Cephalosporins, NSAIDs, Sulfonamides, Opioids, Fluoroquinolones, Macrolides, ACE Inhibitors, Statins) plus direct unmapped allergen matching.
3. **Low-Confidence Guardrail (`FLAGGED_FOR_REVIEW`):**
   - Flags extractions with `confidenceScore < 0.65` for clinician review without downgrading an active `CRITICAL_OVERRIDE`.

### Emergency Severity Index (ESI 1–5) Model

| Level | Acuity | Clinical Criteria |
| :--- | :--- | :--- |
| **ESI 1** | Resuscitation / Immediate | Immediate life-saving intervention required (cardiac arrest, `SpO2 < 90%`, anaphylaxis, stroke FAST, uncontrolled bleeding, unresponsive). |
| **ESI 2** | Emergent / High Risk | High-risk presentation, severe pain/distress, or acute mental-status change requiring urgent ED evaluation. |
| **ESI 3** | Urgent | Stable vitals; multiple diagnostic or therapeutic resources anticipated. |
| **ESI 4** | Less Urgent | Stable complaint likely requiring a single outpatient or urgent-care resource. |
| **ESI 5** | Non-Urgent | Low-acuity complaint appropriate for routine primary care or self-monitoring. |

---

## 3. How the Solution Works

### End-to-End User Flow
1. **Multimodal Intake:** Users enter free-text clinical notes, dictate via live browser speech (`en-IN` / `en-US`), load one of three built-in clinical demo cases, or attach up to **3 files** (JPEG, PNG, WebP, WebM, MP3, PDF — attachment-only submissions are supported when users cannot type).
2. **Client Optimization:** Images are resized on an HTML5 `<canvas>` (`<= 1280px` width, `<= 0.8` quality, with automatic oversized PNG-to-JPEG fallback) before upload; drafts persist in `sessionStorage` with undoable form clearing.
3. **Server Extraction & Verification:** `POST /api/triage` applies rate limiting, streaming payload bounds, Zod + magic-byte validation, SHA-256 response caching, XML-isolated Gemini structured extraction (`responseJsonSchema`), and deterministic safety verification.
4. **Life-Saving Action Dashboard:** Renders an acuity-coded ESI banner with hoisted red-flag/allergy alerts, numbered first-aid steps (`IMMEDIATE` / `URGENT` / `STANDARD`), a copyable **108 / 112 emergency dispatch script** with one-tap `tel:` links, an auditable verification trail, and a printable **SBAR / Clinical JSON** hospital handoff brief.

### Modular Architecture

| Layer | Modules | Responsibility |
| :--- | :--- | :--- |
| **Contracts** | `src/schemas/triage.ts` | Zod request/response schemas, MIME allowlist, base64 size math, magic-byte signature validation |
| **Safety Engine** | `src/engine/verificationEngine.ts` | Pure deterministic red-flag overrides, negation scoping, 9-class drug allergy checks, confidence guardrails |
| **AI Service** | `src/services/geminiService.ts` | `server-only` memoized `@google/genai` client, hoisted JSON schema, XML escaping, `503` retry + `gemini-3.1-flash-lite` fallback, 52s timeout + client abort propagation |
| **API Routes** | `src/app/api/triage/route.ts`, `src/app/api/health/route.ts` | `415` JSON `Content-Type` guard, streaming 18 MB body guard, trusted-proxy rate limiting, LRU+TTL cache, `no-store` privacy headers, liveness probe |
| **Utilities & Hooks** | `src/lib/*`, `src/hooks/*`, `src/data/*` | Rate limiter, SHA-256 cache, canvas image compression, attachment processor, API client, voice dictation & draft hooks |
| **UI Components** | `src/components/*` | Focused, WCAG 2.1 AA components (`TriageWorkspace`, `TriageInputPanel`, `PatientNarrativeField`, `PatientContextFields`, `AttachmentDropzone`, `ProcessingStatusCard`, `TriageReadinessCard`, `TriageResultDashboard`, `EsiBanner`, `TriageSafetySections`, `HandoffBriefSection`) |

### Efficiency & Resilience
- **Transient HTTP `503` Recovery:** `analyzeClinicalTriage` in `src/services/geminiService.ts` retries the primary model once after an abortable `500ms` backoff on HTTP `503 UNAVAILABLE` and automatically falls back once to `GEMINI_FALLBACK_MODEL` (default `gemini-3.1-flash-lite`) within the shared 52s request budget (leaving 8s headroom before Next.js `maxDuration = 60`) before surfacing a normalized `502`.
- **Client Image Compression & Incremental Caching:** Canvas resizing (`<= 1280px` longest edge across landscape and tall portrait images, `<= 0.8` quality, true MIME detection, white fill before PNG-to-JPEG fallback) paired with incremental SHA-256 LRU+TTL hashing (`50` entries, `5` min) avoids large string allocations and minimizes duplicate tokens.

### Testing
- **Offline-Runnable Vitest Suite & Coverage:** 12 test files covering 87 deterministic tests across schemas, magic-byte validation, clinical verification & negation rules, rate limiting, LRU/TTL caching, image compression & attachment processing, mocked Gemini service retry/fallback/error/timeout/abort handling, API routes (`200`, `400`, `413`, `415`, `429`, `499`, `500`, `502`, `504`), and UI workflows (`vitest.config.ts`, `src/test/setup.ts`). V8 coverage measures `93.28%` statements, `84.49%` branches, `94.52%` functions, and `94.14%` lines (enforcing `85% / 80% / 85% / 85%` thresholds via `npm run test:coverage`).
- **Automated Accessibility Verification:** `vitest-axe` runs WCAG 2.1 AA audits across initial intake, `VERIFIED`, `FLAGGED_FOR_REVIEW`, and `CRITICAL_OVERRIDE` dashboards, as well as the full `HomePage`.

---

## 4. Security & Accessibility

MedBridge AI implements defense-in-depth security controls and WCAG 2.1 AA accessibility tailored to high-stress clinical intake workflows (full details in [`SECURITY.md`](./SECURITY.md) and [`ACCESSIBILITY.md`](./ACCESSIBILITY.md)):

- **Server-Only Secret Isolation:** `GEMINI_API_KEY` is accessed strictly on the server and never bundled, logged, or leaked in error responses. `.env*` files are gitignored (only `.env.example` is committed).
- **Streaming DoS Cap & Magic-Byte Verification:** `POST /api/triage` incrementally counts UTF-8 bytes via `ReadableStream` and aborts at `18 MB` (`413`). Attachments are capped at 3 files (`<= 4 MB` decoded) across 7 allowed MIME types (`image/jpeg`, `image/png`, `image/webp`, `audio/webm`, `audio/mp3`, `audio/mpeg`, `application/pdf`) with binary header signature checks.
- **Prompt-Injection Isolation:** Untrusted user text and patient context escape `<` and `>` before wrapping inside `<untrusted_patient_narrative>` and `<patient_context>` XML delimiters.
- **Abuse & Privacy Controls:** Memory-bounded sliding-window rate limiter (`15 req / 60s` per IP, `429` + `Retry-After`), `Cache-Control: no-store, private` on all API responses, and zero `dangerouslySetInnerHTML`.
- **Hardened HTTP Headers (`next.config.ts`):** Strict `Content-Security-Policy` (no `unsafe-eval` in production), `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, and `Cross-Origin-Resource-Policy`.

---

## 5. Assumptions & Medical Disclaimer

- **Single-Instance In-Memory State:** The sliding-window rate limiter (`src/lib/rateLimiter.ts`) and bounded SHA-256 cache (`src/lib/cache.ts`) run in Node.js process memory. Multi-instance or serverless production deployments should back both with Redis.
- **Browser Voice Dictation:** Live dictation relies on the Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`). Unsupported browsers automatically surface an accessible notice guiding users to text input or WebM/MP3 audio uploads.
- **Emergency Number Localization:** Emergency call links and dispatch prompts default to India EMS (**108 / 112**) with `en-IN` / `en-US` dictation options.
- **Clinical Disclaimer:** MedBridge AI is a **non-diagnostic clinical structuring and decision-support prototype**. It does not diagnose medical conditions, prescribe treatments, or replace licensed clinicians. In any life-threatening emergency, call **108 / 112** (or your local emergency number) immediately.

---

## 6. Local Setup & Verification

### Prerequisites
- Node.js 22+ and npm
- A Gemini API key for live `/api/triage` inference (all tests run fully offline with mocks)

### Quick Start

```bash
git clone https://github.com/Son7c/medbridge-ai.git
cd medbridge-ai
npm install
cp .env.example .env.local
```

Configure `.env.local`:

```env
GEMINI_API_KEY=your_actual_gemini_api_key
GEMINI_MODEL=gemini-3.5-flash-lite
GEMINI_FALLBACK_MODEL=gemini-3.1-flash-lite
```

Run the development server:

```bash
npm run dev
```

Open `http://localhost:3000`, select any of the three 1-click sample clinical scenarios (or enter/upload your own), or check liveness at `GET /api/health`.

### Verification Commands

```bash
# 1. Strict TypeScript check (0 errors)
npm run typecheck

# 2. ESLint check (0 errors, 0 warnings)
npm run lint

# 3. Full offline unit, route, component, and vitest-axe accessibility test suite (87 tests)
npm test

# 4. Run full suite with V8 code coverage thresholds (85% stmts/funcs/lines, 80% branches)
npm run test:coverage

# 5. Production Next.js build
npm run build
```