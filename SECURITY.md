# Security Policy — MedBridge AI

MedBridge AI processes sensitive, unstructured health narratives and clinical media. Because generative models and clinical intake surfaces carry unique security and patient-safety risks, security is enforced at every layer of the request lifecycle.

---

## Security Controls & Threat Mitigations

### 1. Secret & Credential Isolation

- `GEMINI_API_KEY` is read strictly on the server inside `src/services/geminiService.ts` (enforced with `import "server-only";`, matching `src/services/openFdaService.ts`) and never imported by Client Components or exposed in `NEXT_PUBLIC_*` variables.
- Automated secret scanning (`scripts/check-secrets.mjs`) runs as part of `npm run security:check` and CI to block hardcoded Google API keys, private keys, or Bearer tokens in tracked files.
- Upstream SDK errors are normalized into sanitized `GeminiServiceError` codes (`CONFIGURATION_ERROR`, `CLIENT_ABORTED`, `TIMEOUT`, `INVALID_RESPONSE`, `UPSTREAM_ERROR`) with a `52s` Gemini timeout (`GEMINI_TIMEOUT_MS = 52_000`) providing clean `504` headroom below Next.js `maxDuration = 60`, so API keys, internal URLs, and stack traces never leak to clients.
- `.gitignore` excludes `.env*` files while keeping `.env.example` as a placeholder-only template.

### 2. Input Boundary & Binary Attachment Hardening

- **Strict `Origin`, `Content-Type` & Streaming Body Cap:** `POST /api/triage` validates request `Origin` headers (allowing missing `Origin`, same-host `http://`/`https://` origins, or comma-separated `ALLOWED_ORIGINS`, rejecting disallowed cross-origin requests with `403 Forbidden`), rejects non-`application/json` requests with `415 Unsupported Media Type` (`Cache-Control: no-store, private`), validates `Content-Length`, and reads request streams incrementally via `ReadableStreamDefaultReader`, cancelling immediately with `413 Payload Too Large` once cumulative UTF-8 bytes exceed `18 MB`.
- **Strict Zod Validation (`src/schemas/triage.ts`):** Enforces `rawInput` bounds (`<= 8000` chars; `>= 3` chars when no attachments are supplied), attachment count (`<= 3`), strict MIME allowlist (`image/jpeg`, `image/png`, `image/webp`, `audio/webm`, `audio/mp3`, `audio/mpeg`, `application/pdf`), base64 syntax validation, and buffer-free decoded byte-length checks (`<= 4 MB` per file).
- **Magic-Byte Verification:** Decodes the leading header bytes of every attachment and verifies file signatures (`FF D8 FF` JPEG, `89 50 4E 47 0D 0A 1A 0A` PNG, `RIFF`+`WEBP`, `%PDF-`, `1A 45 DF A3` WebM EBML, `ID3` / MPEG sync for MP3) to block polyglot or MIME-spoofed uploads (e.g., HTML/JS disguised as PNG).

### 3. Prompt-Injection Isolation

- All untrusted narrative text, allergy entries, and medication strings are XML-escaped (`<` -> `&lt;`, `>` -> `&gt;`) in `src/services/geminiService.ts` before interpolation inside `<untrusted_patient_narrative>` and `<patient_context>` tags. User-supplied filenames are validated (`<= 255` chars) and omitted from model prompt text; only validated binary payloads (`mimeType` and `base64Data`) are passed as `inlineData`.
- System instructions explicitly constrain Gemini to treat delimited blocks solely as clinical data and enforce strict structured output via `responseJsonSchema` + server-side Zod re-validation (`ClinicalExtractionSchema.parse`).

### 4. Clinical Safety Fail-Safes

- Generative outputs are never trusted as the sole safety authority. `src/engine/verificationEngine.ts` deterministically audits every extraction for life-threatening red flags (escalating even when instructions contain negated `108/112` directives or modified negative vitals like _"no radial pulse"_ or _"no spontaneous breathing"_), 9-class drug allergy conflicts, and low-confidence extractions (`< 0.65`).
- `src/services/openFdaService.ts` concurrently queries OpenFDA drug labels for up to 3 sanitized, deduplicated medications under a strict `3500ms` timeout and Zod schema validation, degrading cleanly to `UNVERIFIED` fallback records without blocking triage.

### 5. Abuse Prevention, Privacy & HTTP Security Headers

- **Rate Limiting:** Memory-bounded sliding-window rate limiter (`src/lib/rateLimiter.ts`) resolves trusted proxy headers (`x-vercel-forwarded-for`, `cf-connecting-ip`, `x-real-ip`) before falling back to the rightmost `x-forwarded-for` hop, caps traffic at `15 requests / 60s` per IP (`429` with `Retry-After`), and bounds tracked keys to `2000` with stale pruning.
- **No-Store Medical Privacy:** Every response from `/api/triage` and `/api/health` emits `Cache-Control: no-store, private` so clinical payloads are never stored in browser or proxy caches.
- **Client-Side Hygiene:** No `dangerouslySetInnerHTML`, no external third-party scripts, and intake drafts stay ephemeral in `sessionStorage` (cleared on tab close or form reset).
- **HTTP Headers (`next.config.ts`):**
  - `Content-Security-Policy` (no `'unsafe-eval'` in production, `object-src 'none'`, `frame-ancestors 'none'`, `base-uri 'self'`, `form-action 'self'`, plus `upgrade-insecure-requests` on Vercel production HTTPS deployments)
  - `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload` (production)
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: DENY`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `Permissions-Policy: camera=(), geolocation=(), microphone=(self)`
  - `Cross-Origin-Opener-Policy: same-origin`
  - `Cross-Origin-Resource-Policy: same-origin`
- **Dependency & Secret Hygiene:** `npm run security:check` executes `npm audit --audit-level=high` (`0` high or critical vulnerabilities; 5 moderate transitive dev-dependency advisories in Stryker's `minimatch` and Playwright's `qs`) and `node scripts/check-secrets.mjs` (`67` tracked files checked), gated automatically in `.github/workflows/ci.yml` alongside `110` offline unit/route tests (`15` files) and `6` Playwright E2E security/flow checks. See [`docs/TRACEABILITY.md`](./docs/TRACEABILITY.md) for the full rubric traceability matrix.

---

## Scope & Deployment Hardening Notes

- **In-Memory Controls:** The built-in rate limiter and SHA-256 triage cache assume single-instance Node.js execution. Production multi-instance deployments should move both to a shared store (e.g., Redis) and place the app behind a trusted reverse proxy that strips client-spoofed `X-Forwarded-For` headers.
- **No Persistent PHI Storage:** MedBridge AI does not write patient inputs to a database or application logs.

---

## Reporting a Vulnerability

If you discover a security or clinical-safety vulnerability in MedBridge AI:

1. **Do not** open a public issue containing exploit payloads or sensitive data.
2. Report the finding privately via GitHub Security Advisories on this repository (`Security` -> `Advisories` -> `Report a vulnerability`) with reproduction steps and impact details.
3. Valid security and safety issues will be triaged, patched, and verified with automated regression tests.
