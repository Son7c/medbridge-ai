# MedBridge AI

**Chosen Vertical:** Healthcare & Emergency Response  
**Live Stack:** Next.js 16 · React 19 · TypeScript (Strict) · Zod · Gemini 3.5 Flash-Lite (`@google/genai`) · OpenFDA · Vitest + `vitest-axe` · Playwright + `@axe-core/playwright`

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
    C --> D["Origin 403 + Content-Type 415 Guards &amp;<br/>Rate Limiter (15 req / 60s per IP)"]
    D --> E["Streaming 18 MB Body Guard +<br/>Zod Schema &amp; Magic-Byte Validation"]
    E --> F{"SHA-256 LRU + TTL Cache<br/>(50 entries, 5 min)"}
    F -- "HIT" --> K["VerifiedTriageResponse<br/>(X-Cache: HIT, Cache-Control: no-store)"]
    F -- "MISS" --> G["Gemini 3.5 Flash-Lite<br/>(XML-Escaped Prompt, JSON Schema, 52s Timeout)"]
    G --> H["Deterministic Clinical Verification Engine +<br/>Concurrent OpenFDA Label Checks (3.5s Timeout)"]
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
   - Strips negated clinical clauses (e.g., _"denies chest pain"_, _"no known allergies"_, _"no difficulty breathing"_) while stopping at commas and pivot words and preserving modified critical negative vitals (_"no radial pulse"_, _"no palpable pulse"_, _"no spontaneous breathing"_, _"no heartbeat"_, _"no response"_).
   - Scans `rawInput`, `symptoms`, and `vitalRedFlags` for acute coronary syndrome / cardiac arrest, stroke FAST signs, unresponsiveness, severe hemorrhage, anaphylaxis / airway obstruction, and severe respiratory distress or `SpO2 < 90%`.
   - If detected (or if Gemini already assigned `esiLevel: 1`), the engine ensures `esiLevel` is `1` (`CRITICAL_OVERRIDE` when escalated from a lower tier, preserving `VERIFIED` otherwise), ignores negated emergency instructions (e.g., _"Do not call 108 unless symptoms worsen"_), prepends a deterministic Step 1 `IMMEDIATE` 108/112 action if absent, and escalates non-urgent or negated dispatch scripts.
2. **Drug-Class Allergy Cross-Check (`FLAGGED_FOR_REVIEW`):**
   - Cross-references `extractedMedications`, `patientContext.currentMedications`, and affirmative `immediateActions` clauses (ignoring protective _"avoid / do not administer / hold"_ clauses while catching mixed recommendations) against `patientContext.knownAllergies` and `extractedAllergies`.
   - Covers **9 deterministic drug classes** (Penicillins, Cephalosporins, NSAIDs, Sulfonamides, Opioids, Fluoroquinolones, Macrolides, ACE Inhibitors, Statins) plus direct unmapped allergen matching.
3. **Low-Confidence Guardrail (`FLAGGED_FOR_REVIEW`):**
   - Flags extractions with `confidenceScore < 0.65` for clinician review without downgrading an active `CRITICAL_OVERRIDE`.

### Emergency Severity Index (ESI 1–5) Model

| Level     | Acuity                    | Clinical Criteria                                                                                                                          |
| :-------- | :------------------------ | :----------------------------------------------------------------------------------------------------------------------------------------- |
| **ESI 1** | Resuscitation / Immediate | Immediate life-saving intervention required (cardiac arrest, `SpO2 < 90%`, anaphylaxis, stroke FAST, uncontrolled bleeding, unresponsive). |
| **ESI 2** | Emergent / High Risk      | High-risk presentation, severe pain/distress, or acute mental-status change requiring urgent ED evaluation.                                |
| **ESI 3** | Urgent                    | Stable vitals; multiple diagnostic or therapeutic resources anticipated.                                                                   |
| **ESI 4** | Less Urgent               | Stable complaint likely requiring a single outpatient or urgent-care resource.                                                             |
| **ESI 5** | Non-Urgent                | Low-acuity complaint appropriate for routine primary care or self-monitoring.                                                              |

---

## 3. How the Solution Works

### End-to-End User Flow

1. **Multimodal Intake:** Users enter free-text clinical notes, dictate via live browser speech (`en-IN` / `hi-IN` / `en-US`), load one of three built-in clinical demo cases, or attach up to **3 files** (JPEG, PNG, WebP, WebM, MP3, PDF — attachment-only submissions are supported when users cannot type).
2. **Client Optimization:** Images are resized on an HTML5 `<canvas>` (`<= 1280px` width, `<= 0.8` quality, with automatic oversized PNG-to-JPEG fallback) before upload; drafts persist in `sessionStorage` with undoable form clearing.
3. **Server Extraction & Verification:** `POST /api/triage` applies rate limiting, streaming payload bounds, Zod + magic-byte validation, SHA-256 response caching, XML-isolated Gemini structured extraction (`responseJsonSchema`), and deterministic safety verification.
4. **Life-Saving Action Dashboard:** Renders an acuity-coded ESI banner with hoisted red-flag/allergy alerts, numbered first-aid steps (`IMMEDIATE` / `URGENT` / `STANDARD`), a copyable **108 / 112 emergency dispatch script** with one-tap `tel:` links, an auditable verification trail, and a printable **SBAR / Clinical JSON** hospital handoff brief.

### Modular Architecture

| Layer                      | Modules                                                           | Responsibility                                                                                                                                                                                                                                                                     |
| :------------------------- | :---------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Contracts**              | `src/schemas/triage.ts`                                           | Zod request/response schemas, MIME allowlist, base64 size math, magic-byte signature validation                                                                                                                                                                                    |
| **Safety Engine**          | `src/engine/verificationEngine.ts`                                | Pure deterministic red-flag overrides, negation scoping, 9-class drug allergy checks, confidence guardrails                                                                                                                                                                        |
| **AI & Drug Verification** | `src/services/geminiService.ts`, `src/services/openFdaService.ts` | `server-only` memoized `@google/genai` client (52s timeout, `503` retry + fallback) & concurrent OpenFDA drug-label verification (up to 3 deduplicated drugs, 3.5s timeout, `UNVERIFIED` fallback)                                                                                 |
| **API Routes**             | `src/app/api/triage/route.ts`, `src/app/api/health/route.ts`      | `403` `Origin` guard, `415` JSON `Content-Type` guard, streaming 18 MB body guard, trusted-proxy rate limiting, LRU+TTL cache, `no-store` privacy headers, liveness probe                                                                                                          |
| **Utilities & Hooks**      | `src/lib/*`, `src/hooks/*`, `src/data/*`                          | Rate limiter, SHA-256 cache, PII-redacting structured logger, canvas image compression, attachment processor, API client, voice dictation & draft hooks                                                                                                                            |
| **UI Components**          | `src/components/*`                                                | Focused, WCAG 2.1 AA components (`TriageWorkspace`, `TriageInputPanel`, `PatientNarrativeField`, `PatientContextFields`, `AttachmentDropzone`, `ProcessingStatusCard`, `TriageReadinessCard`, `TriageResultDashboard`, `EsiBanner`, `TriageSafetySections`, `HandoffBriefSection`) |

### Efficiency & Resilience

- **Transient HTTP `503` Recovery:** `analyzeClinicalTriage` in `src/services/geminiService.ts` retries the primary model once after an abortable `500ms` backoff on HTTP `503 UNAVAILABLE` and automatically falls back once to `GEMINI_FALLBACK_MODEL` (default `gemini-3.1-flash-lite`) within the shared 52s request budget (leaving 8s headroom before Next.js `maxDuration = 60`) before surfacing a normalized `502`.
- **Client Image Compression & Incremental Caching:** Canvas resizing (`<= 1280px` longest edge across landscape and tall portrait images, `<= 0.8` quality, true MIME detection, white fill before PNG-to-JPEG fallback) paired with incremental SHA-256 LRU+TTL hashing (`50` entries, `5` min) avoids large string allocations and minimizes duplicate tokens.

- **Concurrent OpenFDA Verification & Graceful Fallback:** `verifyMedicationsWithOpenFda` queries OpenFDA drug labels concurrently for up to 3 deduplicated medications with dosage/punctuation sanitization, a `3500ms` composed `AbortSignal.timeout`, and Zod validation, degrading cleanly to `UNVERIFIED` records if OpenFDA is offline (`LIVE_FDA_VERIFICATION_ENABLED=false` skips external lookups in E2E/offline runs).
- **Engine Throughput Benchmark (`npm run perf:benchmark`):** `500` deterministic `verifyClinicalTriage` iterations execute in `73.6 ms` (`0.1472 ms/run`, `1.21 MB` heap delta).

### Testing & CI

See [`docs/TRACEABILITY.md`](./docs/TRACEABILITY.md) for the complete 6-pillar evaluation traceability matrix.

- **Offline-Runnable Vitest Suite & Coverage:** `15` test files covering `110` deterministic tests across schemas, magic-byte validation, clinical verification & negation rules, OpenFDA label verification/fallback, PII-redacting logger, rate limiting, LRU/TTL caching, image compression & attachment processing, mocked Gemini service retry/fallback/error/timeout/abort handling, API routes (`200`, `400`, `403`, `413`, `415`, `429`, `499`, `500`, `502`, `504`), draft storage hooks, and UI workflows (`vitest.config.mts`, `src/test/setup.ts`). V8 coverage measures `97.05%` statements, `90.5%` branches, `97.35%` functions, and `97.79%` lines (`100%` lines/functions/statements and `98.11%` branches in `src/engine/verificationEngine.ts`), enforcing `95% / 90% / 95% / 95%` thresholds via `npm run test:coverage`.
- **StrykerJS Mutation Testing (`stryker.config.mjs`):** `npm run test:mutation` runs StrykerJS (`vitest` runner, `perTest` coverage analysis, `ignoreStatic: true`) against `src/engine/verificationEngine.ts`, achieving a **`97.50%` total mutation score** (`97.99%` covered · `194` killed, `1` timeout, `4` survived, `1` no coverage across `200` tested behavioral mutants; thresholds `high: 90`, `low: 85`, `break: 85`).
- **Playwright E2E & WCAG 2.2 AA Audit (`e2e/triage.spec.ts`):** `6` E2E tests across `desktop-chromium` (`Desktop Chrome`) and `mobile-chromium` (`Pixel 7`) verifying Tab skip-link focus, layout overflow (`0`), `CRITICAL_OVERRIDE` ESI 1 triage flow, `Call 108` / `Call 112` `tel:` links, OpenFDA display, SBAR/JSON toggles, `502`/`503` retry recovery, and `0` `@axe-core/playwright` WCAG 2.2 AA violations.
- **Automated Quality, Architecture & CI Gates (`.github/workflows/ci.yml`):** GitHub Actions runs `npm run verify` (`format:check`, `lint` with `complexity <= 12` & `max-depth <= 3`, `typecheck`, `depcruise` with `0` violations across `61` modules / `141` dependencies, `knip` with `0` issues, `jscpd` at `1.11%` duplicated lines < `3%`, `test:coverage`, `npm audit --audit-level=high` with `0` high/critical findings, `scripts/check-secrets.mjs` across `67` tracked files, and Next.js 16.5.0 build), `npm run perf:benchmark`, `npm run test:e2e`, and `npm run test:mutation` on Node 22.

---

## 4. Security & Accessibility

MedBridge AI implements defense-in-depth security controls and WCAG 2.2 AA accessibility tailored to high-stress clinical intake workflows (full details in [`SECURITY.md`](./SECURITY.md) and [`ACCESSIBILITY.md`](./ACCESSIBILITY.md)):

- **Server-Only Secret Isolation:** `GEMINI_API_KEY` is accessed strictly on the server and never bundled, logged, or leaked in error responses. `.env*` files are gitignored (only `.env.example` is committed).
- **Streaming DoS Cap & Magic-Byte Verification:** `POST /api/triage` incrementally counts UTF-8 bytes via `ReadableStream` and aborts at `18 MB` (`413`). Attachments are capped at 3 files (`<= 4 MB` decoded) across 7 allowed MIME types (`image/jpeg`, `image/png`, `image/webp`, `audio/webm`, `audio/mp3`, `audio/mpeg`, `application/pdf`) with binary header signature checks.
- **Prompt-Injection Isolation:** Untrusted user text and patient context escape `<` and `>` before wrapping inside `<untrusted_patient_narrative>` and `<patient_context>` XML delimiters.
- **Abuse & Privacy Controls:** Memory-bounded sliding-window rate limiter (`15 req / 60s` per IP, `429` + `Retry-After`), `Cache-Control: no-store, private` on all API responses, and zero `dangerouslySetInnerHTML`.
- **Hardened HTTP Headers (`next.config.ts`):** Strict `Content-Security-Policy` (no `unsafe-eval` in production), `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, and `Cross-Origin-Resource-Policy`.

---

## 5. Assumptions & Medical Disclaimer

- **Single-Instance In-Memory State:** The sliding-window rate limiter (`src/lib/rateLimiter.ts`) and bounded SHA-256 cache (`src/lib/cache.ts`) run in Node.js process memory. Multi-instance or serverless production deployments should back both with Redis.
- **Browser Voice Dictation:** Live dictation relies on the Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`). Unsupported browsers automatically surface an accessible notice guiding users to text input or WebM/MP3 audio uploads.
- **Emergency Number Localization:** Emergency call links and dispatch prompts default to India EMS (**108 / 112**) with `en-IN`, `hi-IN` (Hindi — India), and `en-US` dictation options.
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
# 1. Code formatting & ESLint complexity/depth check
npm run format:check && npm run lint

# 2. Strict TypeScript, architecture boundaries, dead code & duplication gates
npm run typecheck && npm run check:architecture && npm run check:unused && npm run check:duplication

# 3. Full offline unit, route, component, hook, and vitest-axe test suite (110 tests)
npm test

# 4. Run full suite with V8 code coverage thresholds (95% stmts/funcs/lines, 90% branches)
npm run test:coverage

# 5. StrykerJS mutation testing on clinical verification engine (97.50% score)
npm run test:mutation

# 6. Security dependency audit + repository secret scan
npm run security:check

# 7. Full verification pipeline & deterministic throughput benchmark
npm run verify && npm run perf:benchmark

# 8. Playwright Desktop + Mobile E2E & WCAG 2.2 AA suite (6 tests)
npm run test:e2e
```
