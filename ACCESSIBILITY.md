# Accessibility Statement & Standards — MedBridge AI

MedBridge AI targets **WCAG 2.2 Level AA** compliance so patients, caregivers, and triage personnel can complete emergency intake reliably using keyboard navigation, screen readers, multilingual voice dictation, or mobile touch interfaces under stressful conditions.

---

## Implemented Accessibility Controls

### 1. Semantic Structure & Landmarks

- **Document Language & Skip Navigation:** `src/app/layout.tsx` sets `lang="en"` on `<html>` and provides a `Skip to main content` link (`.skip-link`) targeting `#main-content` (`tabIndex={-1}`), styled in `src/app/globals.css` to become visible on `:focus` / `:focus-visible`.
- **Landmark Regions:** `src/app/page.tsx` structures the interface with explicit `<header>`, `<nav aria-label="Emergency services">`, `<main id="main-content">`, and `<footer>` landmarks; child views use `<section aria-labelledby="...">`, `<fieldset>`/`<legend>`, `<dl>`, `<ol>`, and `<ul>` elements.
- **Iconography Hygiene:** Zero emojis appear anywhere in rendered UI copy. Decorative `lucide-react` icons carry `aria-hidden="true"`, while interactive controls include visible labels or descriptive `aria-label` attributes.

### 2. Keyboard Navigation & Focus Management

- **Full Keyboard Operability:** All interactive controls use native `<button>`, `<a>`, `<input>`, `<select>`, and `<textarea>` elements (zero clickable `<div>` or `<span>` elements), with visible `:focus-visible` rings (`2px` `#0F766E`). Hidden file `<input type="file">` controls use `tabIndex={-1}` so keyboard focus lands directly on the visible **Select Files** button inside a `focus-within` highlighted dropzone.
- **Keyboard Submit Shortcut:** Pressing `Ctrl + Enter` or `Cmd + Enter` inside `Patient Narrative` (`src/components/PatientNarrativeField.tsx`) validates and submits the clinical triage form.
- **Programmatic Focus Recovery:**
  - Submitting with missing required input or invalid age (`0–130`) focuses the invalid field (`narrativeRef` or `ageInputRef`) and binds `aria-invalid` and `aria-describedby`.
  - When a new triage result renders, `TriageResultDashboard.tsx` moves focus cleanly to `#results-heading` (`tabIndex={-1}` in `src/components/EsiBanner.tsx`).
  - Clicking **Edit Intake Notes** scrolls back to the intake form and focuses the `Patient Narrative` `<textarea>`.

### 3. Screen-Reader Live Regions

- **Assertive Emergency & Error Alerts (`role="alert"` / `aria-live="assertive"`):**
  - ESI Level 1–2 triage banners announce a concise emergency summary (`ESI Level`, chief complaint, and action guidance) via a screen-reader-only region without overwhelming users with verbose metadata.
  - Validation errors, attachment errors, and HTTP `429` / `502` / `504` notices announce immediately.
- **Polite Status Updates (`role="status"` / `aria-live="polite"`):**
  - Persistent screen-reader live regions remain mounted in `TriageResultDashboard.tsx` for both assertive ESI 1–2 alerts and polite ESI 3–5 updates; processing status/elapsed timer, cancellation notices, voice dictation status, clipboard copy confirmations/fallbacks, and undoable form-clear notifications use non-interruptive polite regions.

### 4. Contrast, Typography, Motion & Responsive Targets

- **High-Contrast Editorial-Clinical Palette:** `#18181B` and `#52525B` text on `#F6F4EF` / `#FDFCF9` light paper surfaces with `Newsreader`, `DM Sans`, and `IBM Plex Mono` (`tabular-nums`). Critical ESI Level 1–2 dark header strips (`#991B1B` and `#C2410C`) use solid high-contrast `#FDFCF9` pills with `#7F1D1D` text for `Call 108` and `Call 112`.
- **Reduced Motion & Rendering Performance:** `globals.css` disables smooth scrolling under `@media (prefers-reduced-motion: reduce)`, `TriageWorkspace.tsx` checks `prefers-reduced-motion` before scrolling panels, loading spinners/pulses use Tailwind `motion-safe:` variants, and `src/app/page.tsx` avoids full-viewport SVG `feTurbulence` overlays to prevent mobile GPU scroll repaints.
- **Multimodal & Mobile Usability:** Attachment-only triage is supported when typing is not possible; `en-IN`, `hi-IN` (Hindi — India), and `en-US` voice dictation selectors include explicit fallback guidance when `SpeechRecognition` is unavailable; primary action buttons and emergency `tel:108` / `tel:112` links maintain generous (`40px–44px`) touch targets with zero horizontal overflow across mobile (`Pixel 7`, `390px`) and desktop (`Desktop Chrome`, `1280px–1440px`) viewports.

---

## Automated Accessibility Verification

- **`vitest-axe` Audit Suite (`15` files / `110` tests passing via `npm run test:coverage`):** Automated WCAG 2.1 AA checks run offline in CI/test runs with `0` violations across:
  - Full `HomePage` landmarks and emergency header links (`src/app/__tests__/HomePage.test.tsx`)
  - Empty initial intake state and `CRITICAL_OVERRIDE` (ESI Level 1) dashboard (`src/components/__tests__/TriageWorkspace.test.tsx`)
  - `VERIFIED` (ESI Level 4) and `FLAGGED_FOR_REVIEW` (ESI Level 2) dashboards (`src/components/__tests__/TriageComponents.test.tsx`)
- **Playwright + `@axe-core/playwright` E2E WCAG 2.2 AA Suite (`e2e/triage.spec.ts`):** `6` passing tests across `desktop-chromium` (`Desktop Chrome`) and `mobile-chromium` (`Pixel 7`) verifying keyboard `Tab` focus on the skip link, `CRITICAL_OVERRIDE` ESI 1 triage, `Call 108` / `Call 112` links, OpenFDA display, SBAR/JSON toggles, `502`/`503` retry recovery, zero horizontal overflow, and `0` WCAG 2.2 AA violations. See [`docs/TRACEABILITY.md`](./docs/TRACEABILITY.md) for the complete verification matrix.
