# MedBridge AI

**Chosen Vertical:** Healthcare & Emergency Response (Hack2skill PromptWars)

MedBridge AI is a safety-hardened clinical intake and emergency triage application built with Next.js 16, React 19, TypeScript, Zod, and the Gemini 3.5 Flash-Lite (`gemini-3.5-flash-lite`) multimodal model (`@google/genai`). It serves as a universal bridge between messy, unstructured real-world human inputs—live voice dictation, photographs of handwritten prescriptions or pill bottles, audio recordings, discharge PDFs, and chaotic symptom narratives—and structured, deterministically verified, life-saving clinical actions.

---

## 1. Project Overview & Problem Statement

In pre-hospital emergencies, rural triage desks, and stressed family handoffs, critical clinical context rarely arrives in clean forms. Caregivers paste fragmented notes, speak into a microphone under stress, or snap photos of crumpled prescription strips. Raw generative AI alone is insufficient for clinical safety because probabilistic models can under-triage subtle life-threatening presentations or overlook cross-reactive drug-class allergies.

MedBridge AI solves this with a two-stage pipeline:
1. **Multimodal Clinical Structuring (AI):** Gemini 3.5 Flash-Lite extracts symptoms, medications, allergies, vital red flags, Emergency Severity Index (ESI 1–5) scoring, first-aid steps, a 108/112 emergency dispatch script, and an SBAR hospital handoff summary under strict JSON Schema enforcement.
2. **Deterministic Clinical Verification Engine (Code):** A pure, auditable TypeScript verification layer inspects every AI extraction against deterministic drug-class allergy mappings, life-threatening red-flag rules, and confidence thresholds before any result reaches the user.

---

## 2. Approach, Architecture & Logic

### End-to-End Pipeline

```mermaid
flowchart TD
    A["Unstructured Multimodal Input (Voice / Image / Audio / PDF / Text)"] --> B["Client Image Compression (Canvas <= 1280px, quality <= 0.8)"]
    B --> C["POST /api/triage"]
    C --> D["Sliding-Window Rate Limiter (15 req / 60s per IP)"]
    D --> E["Zod TriageRequestSchema Validation (MIME Allowlist + 4 MB Cap)"]
    E --> F{"SHA-256 Bounded TTL Cache (50 entries, 5 min)"}
    F -- "HIT" --> J["VerifiedTriageResponse (X-Cache: HIT)"]
    F -- "MISS" --> G["Gemini 3.5 Flash-Lite Structured Multimodal Extraction (60s AbortController)"]
    G --> H["Deterministic Clinical Verification Engine"]
    H --> H1["Drug-Class Allergy Cross-Check"]
    H --> H2["Critical Red-Flag ESI Level 1 Override"]
    H --> H3["Low-Confidence Guardrail (< 0.65)"]
    H1 --> I["VerifiedTriageResponseSchema Validation + 108/112 Disclaimer"]
    H2 --> I
    H3 --> I
    I --> K["Cache Result & Return (X-Cache: MISS)"]
    K --> L["Actionable Dashboard (ESI Banner, First-Aid Steps, 108/112 Script, SBAR & JSON)"]
    J --> L
```

### Why the Deterministic Verification Engine Exists

Generative models must never act as the sole safety authority in healthcare workflows. The deterministic engine (`src/engine/verificationEngine.ts`) enforces invariant clinical guardrails between Gemini and the UI:

- **Critical Red-Flag Override (`CRITICAL_OVERRIDE`):** Scans `rawInput`, `symptoms`, and `vitalRedFlags` after stripping negated clinical clauses (such as *"denies chest pain"* or *"no facial droop"*, while preserving critical negative-vital findings like *"no pulse"*, *"not breathing"*, or *"cannot breathe"*) for life-threatening patterns including acute coronary syndrome, stroke FAST signs, unresponsiveness, severe/uncontrolled hemorrhage, anaphylaxis/throat swelling, and severe respiratory distress or `SpO2 < 90%`. If any pattern is detected and the model returned `esiLevel > 1`, the engine deterministically overrides `esiLevel` to `1`, sets `verification.status` to `CRITICAL_OVERRIDE`, and records the exact escalation rationale.
- **Drug-Class Allergy Cross-Check (`FLAGGED_FOR_REVIEW`):** Cross-references `extractedMedications`, `patientContext.currentMedications`, and affirmative `immediateActions` clauses (ignoring protective *"do not administer / avoid / hold"* instructions) against both `patientContext.knownAllergies` and `extractedAllergies` using deterministic drug-class mappings (including Penicillins -> Amoxicillin / Ampicillin / Augmentin, NSAIDs -> Aspirin / Ibuprofen / Naproxen / Diclofenac, Sulfonamides -> Sulfamethoxazole / Bactrim, Cephalosporins, Opioids, Fluoroquinolones, Macrolides, ACE Inhibitors, and Statins) as well as direct unmapped allergen matching.
- **Low-Confidence Guardrail (`FLAGGED_FOR_REVIEW`):** Automatically flags any extraction with `confidenceScore < 0.65` for clinician review (while preserving `CRITICAL_OVERRIDE` precedence if a life-threatening red flag is present).

### Emergency Severity Index (ESI 1–5) Acuity Model

- **ESI Level 1 — Resuscitation / Immediate:** Immediate life-saving intervention required (e.g., cardiac arrest, severe hypoxia, anaphylaxis, stroke FAST, severe bleeding, unresponsiveness).
- **ESI Level 2 — Emergent / High Risk:** High-risk presentation, severe pain/distress, or acute mental-status change requiring urgent ED evaluation.
- **ESI Level 3 — Urgent:** Clinically stable presentation anticipated to require multiple diagnostic or therapeutic resources.
- **ESI Level 4 — Less Urgent:** Stable presentation likely requiring a single outpatient or urgent-care resource.
- **ESI Level 5 — Non-Urgent:** Stable low-acuity complaint appropriate for routine primary care or self-monitoring.

---

## 3. Engineering Pillars

### Code Quality
- **Strict TypeScript:** `tsconfig.json` enforces `"strict": true`, `"noUncheckedIndexedAccess": true`, and `"noImplicitAny": true` across application and test files, with zero `any` types.
- **Modular Separation of Concerns:**
  - `src/schemas/triage.ts` — Zod contracts, MIME magic-byte signature verification, and inferred TypeScript types
  - `src/engine/verificationEngine.ts` — Pure, deterministic clinical verification rules (with negation & contraindication safety guards and `CRITICAL_OVERRIDE` immediate-action / dispatch escalation)
  - `src/services/geminiService.ts` — Server-only memoized `@google/genai` multimodal client with XML-escaped prompts and propagated `AbortSignal` cancellation
  - `src/lib/` — `rateLimiter.ts`, `cache.ts`, `imageCompression.ts`, `attachmentProcessing.ts`, and `triageApiClient.ts`
  - `src/hooks/` & `src/data/` — `useVoiceDictation.ts`, `useIntakeDraft.ts`, and `triageConstants.ts`
  - `src/app/api/` — `POST /api/triage` and `GET /api/health` route handlers
  - `src/components/` — Modular intake and triage components (`TriageWorkspace.tsx`, `TriageInputPanel.tsx`, `PatientNarrativeField.tsx`, `PatientContextFields.tsx`, `AttachmentDropzone.tsx`, `ProcessingStatusCard.tsx`, `TriageReadinessCard.tsx`, `TriageResultDashboard.tsx`, `EsiBanner.tsx`, `TriageSafetySections.tsx`, and `HandoffBriefSection.tsx`)
- **Clean Static Analysis:** `npm run typecheck` and `npm run lint` (ESLint 10 + `eslint-config-next`) pass with zero errors and zero warnings.

### Security
- **Secret Isolation:** `GEMINI_API_KEY` is read strictly on the server in `src/services/geminiService.ts` and never logged, serialized, or exposed in error payloads or client chunks. `.gitignore` blocks `.env*`, `.next/`, `*.tsbuildinfo`, `coverage/`, `AGENTS.md`, and tool/skill directories while keeping `.env.example` committed.
- **Boundary Validation, Streaming Cap & Magic-Byte Checks:** `POST /api/triage` reads request streams incrementally and aborts immediately with `413 Payload Too Large` once cumulative UTF-8 bytes exceed `18 MB`. `TriageRequestSchema` allows attachment-only submissions (`rawInput` empty when attachments are present; otherwise 3–8000 chars), limits attachments to 3 files, enforces a strict MIME allowlist (`image/jpeg`, `image/png`, `image/webp`, `audio/webm`, `audio/mp3`, `audio/mpeg`, `application/pdf`), validates base64 syntax, checks decoded byte size (`<= 4 MB`), and verifies magic-byte headers (`FF D8 FF`, PNG signature, `RIFF`/`WEBP`, `%PDF-`, EBML `1A 45 DF A3`, `ID3` / MPEG frame sync).
- **Prompt-Injection Isolation & XML Escaping:** Untrusted narrative text and patient context strings escape `<` and `>` before wrapping inside `<untrusted_patient_narrative>` and `<patient_context>` XML delimiters.
- **Rate Limiting, Privacy Headers & Safe Errors:** `src/lib/rateLimiter.ts` enforces 15 requests per 60 seconds per client IP (`429` with `Retry-After`) with stale-entry pruning and bounded key storage (`2000` keys max). All `/api/triage` and `/api/health` responses emit `Cache-Control: no-store, private`. Upstream failures (`502`) and timeouts (`504`) return sanitized error codes without stack traces.
- **Production HTTP Security Headers:** `next.config.ts` sets `Content-Security-Policy` (no `unsafe-eval` in production), `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin`, `Strict-Transport-Security` in production, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy: camera=(), geolocation=(), microphone=(self)`. Zero `dangerouslySetInnerHTML` anywhere in the codebase.

### Efficiency
- **Client-Side Image Compression:** `src/lib/imageCompression.ts` resizes images on an HTML5 `<canvas>` to at most `1280px` width and `<= 0.8` quality (with oversized PNG -> JPEG fallback) before base64 encoding.
- **Bounded SHA-256 TTL Cache & Memoized AI Client:** `src/lib/cache.ts` caches up to 50 normalized triage responses for 5 minutes using `node:crypto` SHA-256 keys (`X-Cache: HIT | MISS`); `geminiService.ts` hoists `z.toJSONSchema(ClinicalExtractionSchema)` at module load and memoizes `GoogleGenAI` client instances.
- **Timeout Guard & Request Cancellation:** `route.ts` forwards `request.signal` into `analyzeClinicalTriage` (combining with its 60-second timeout `AbortController`), and `TriageWorkspace.tsx` cancels in-flight requests cleanly on Cancel/Demo switch.
- **Strict Server/Client Separation:** Server-only SDKs and modules (`@google/genai`, `node:crypto`, API keys) execute strictly inside route handlers and never enter client component bundles.

### Testing
- **Offline-Runnable Vitest Suite & Coverage:** 12 test files covering 76 deterministic tests across schemas, magic-byte validation, clinical verification & negation rules, rate limiting, LRU/TTL caching, image compression & attachment processing, mocked Gemini service error/timeout/abort handling, API routes (`200`, `400`, `413`, `429`, `499`, `500`, `502`, `504`), and UI workflows (`vitest.config.ts`, `src/test/setup.ts`). V8 coverage measures `93.5%` statements, `85.22%` branches, `94.6%` functions, and `94.57%` lines (enforcing `85% / 80% / 85% / 85%` thresholds via `npm run test:coverage`).
- **Automated Accessibility Verification:** `vitest-axe` runs WCAG 2.1 AA audits across initial intake, `VERIFIED`, `FLAGGED_FOR_REVIEW`, and `CRITICAL_OVERRIDE` dashboards, as well as the full `HomePage`.

### Accessibility & Clinical Usability
- **WCAG 2.1 AA Compliance:** Semantic `<header>`, `<main id="main-content">`, `<section>`, `<footer>`, and `<nav>` landmarks, a visible-on-focus `Skip to main content` link, and explicit `<label>` or `aria-label` attributes on every control.
- **Live Announcements & Keyboard Support:** `aria-live="assertive"` (`role="alert"`) for concise ESI Level 1–2 alerts and error banners, `aria-live="polite"` (`role="status"`) for ESI 3–5 results, loading, voice, copy, and reset-undo states, `#results-heading` focus management (`tabIndex={-1}`), `Ctrl/Cmd + Enter` submission, `motion-safe:` animations respecting `prefers-reduced-motion`, `:focus-visible` focus rings, and zero clickable `<div>` or `<span>` elements.
- **Patient-Safe Intake & Triage Flow:** Clearing prior patient results whenever a sample case switches or a new submission starts, inline validation for narrative length (optional when clinical attachments are present) and age bounds (`0–130`), quick allergy chips (`NKDA`, `Penicillin`, `NSAIDs`, `Sulfa`), `en-IN` / `en-US` dictation toggle, clickable `tel:108` / `tel:112` links, and structured SBAR + JSON handoff views.
- **Editorial-Clinical Paper Surface:** Tactile `feTurbulence` grain (`mix-blend-mode: multiply`, `opacity: 0.07`) layered over a warm alabaster (`#F6F4EF`) multi-stop radial canvas with crisp `#FDFCF9` surfaces, `1px` `#D6D1C7` hairlines, `Newsreader` display headings, `DM Sans` UI copy, `IBM Plex Mono` (`tabular-nums`) clinical data, and `lucide-react` icons only (zero emojis).

---

## 4. Assumptions & Clinical Disclaimer

- **Single-Instance In-Memory Controls:** The sliding-window rate limiter (`src/lib/rateLimiter.ts`) and bounded TTL cache (`src/lib/cache.ts`) are stored in process memory and assume single-instance Node.js execution. Multi-instance or serverless deployments should back both with a shared store such as Redis.
- **Voice Input Availability:** Live microphone dictation uses the browser Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`). Unsupported browsers automatically display an accessible notice directing users to text input or WebM/MP3 audio attachments.
- **Medical Disclaimer:** MedBridge AI is a non-diagnostic clinical structuring and decision-support prototype only. It does **not** provide medical diagnoses, prescriptions, or replace qualified clinical judgment. In any life-threatening emergency, contact emergency medical services immediately (**108** or **112** in India, or your local emergency number).

---

## 5. Local Setup & Verification

### Prerequisites
- Node.js 22+ and npm
- A Gemini API key for live `/api/triage` inference (unit/component tests run offline with mocks)

### Installation & Configuration

```bash
git clone <repository-url>
cd medbridge-ai
npm install
cp .env.example .env.local
```

Edit `.env.local` and set your server-side API key and model:

```env
GEMINI_API_KEY=your_actual_gemini_api_key
GEMINI_MODEL=gemini-3.5-flash-lite
```

### Verification Commands

```bash
# 1. Strict TypeScript check
npm run typecheck

# 2. ESLint check (0 errors, 0 warnings)
npm run lint

# 3. Full offline unit, route, component, and vitest-axe accessibility test suite
npm test

# 4. Production Next.js build
npm run build
```

### Running Locally

```bash
npm run dev
```

Open `http://localhost:3000` in your browser. You can test immediately without typing a scenario from scratch by selecting any of the three built-in demo scenarios (`Acute Chest Pain & Handwritten Meds`, `Pediatric Rash & Penicillin Allergy Conflict`, or `Unstructured Elderly Discharge Summary`), or verify the health endpoint at `GET /api/health`.
