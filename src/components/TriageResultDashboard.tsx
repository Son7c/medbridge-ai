"use client";

import { useState } from "react";
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  ArrowUp,
  Check,
  ClipboardCheck,
  Copy,
  FileCode2,
  FileText,
  PhoneCall,
  Pill,
  Printer,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import type {
  ActionUrgency,
  VerificationStatus,
  VerifiedTriageResponse,
} from "@/schemas/triage";

export interface TriageResultDashboardProps {
  readonly result: VerifiedTriageResponse;
  readonly cacheStatus?: "HIT" | "MISS" | null;
  readonly onEditInputs?: () => void;
  readonly onReset?: () => void;
}

interface EsiVisualConfig {
  readonly tierBadge: string;
  readonly label: string;
  readonly summary: string;
  readonly containerClass: string;
  readonly headerStripClass: string;
  readonly badgeClass: string;
  readonly headingClass: string;
  readonly bodyClass: string;
  readonly dividerClass: string;
}

const ESI_VISUAL_MAP: Record<number, EsiVisualConfig> = {
  1: {
    tierBadge: "IMMEDIATE RESUSCITATION",
    label: "ESI Level 1 — Immediate Life-Saving Care",
    summary:
      "Immediate life-saving intervention required. Contact emergency medical services (108 / 112) without delay.",
    containerClass: "border-[#991B1B]/60 bg-[#FEF2F2]",
    headerStripClass: "bg-[#991B1B] text-[#FDFCF9]",
    badgeClass: "bg-[#991B1B] text-[#FDFCF9]",
    headingClass: "text-[#7F1D1D]",
    bodyClass: "text-[#991B1B]",
    dividerClass: "border-[#991B1B]/20",
  },
  2: {
    tierBadge: "HIGH-RISK EMERGENT",
    label: "ESI Level 2 — High-Risk / Emergent",
    summary:
      "High-risk clinical presentation or severe distress. Urgent emergency department evaluation is required.",
    containerClass: "border-[#C2410C]/45 bg-[#FFF7ED]",
    headerStripClass: "bg-[#C2410C] text-[#FDFCF9]",
    badgeClass: "bg-[#C2410C] text-[#FDFCF9]",
    headingClass: "text-[#7C2D12]",
    bodyClass: "text-[#9A3412]",
    dividerClass: "border-[#C2410C]/20",
  },
  3: {
    tierBadge: "URGENT CARE",
    label: "ESI Level 3 — Urgent",
    summary:
      "Urgent clinical evaluation recommended with multiple diagnostic or therapeutic resources.",
    containerClass: "border-[#B45309]/40 bg-[#FFFBEB]",
    headerStripClass: "",
    badgeClass: "bg-[#B45309] text-[#FDFCF9]",
    headingClass: "text-[#78350F]",
    bodyClass: "text-[#92400E]",
    dividerClass: "border-[#B45309]/20",
  },
  4: {
    tierBadge: "LESS URGENT",
    label: "ESI Level 4 — Less Urgent",
    summary:
      "Clinically stable presentation likely requiring single-resource outpatient or urgent care.",
    containerClass: "border-[#0F766E]/35 bg-[#F0FDFA]",
    headerStripClass: "",
    badgeClass: "bg-[#0F766E] text-[#FDFCF9]",
    headingClass: "text-[#134E4A]",
    bodyClass: "text-[#115E59]",
    dividerClass: "border-[#0F766E]/20",
  },
  5: {
    tierBadge: "NON-URGENT",
    label: "ESI Level 5 — Non-Urgent",
    summary:
      "Stable low-acuity complaint suitable for routine primary care or self-monitoring guidance.",
    containerClass: "border-[#D6D1C7] bg-[#FDFCF9]",
    headerStripClass: "",
    badgeClass: "bg-[#18181B] text-[#FDFCF9]",
    headingClass: "text-[#18181B]",
    bodyClass: "text-[#52525B]",
    dividerClass: "border-[#D6D1C7]",
  },
};

const DEFAULT_ESI_VISUAL: EsiVisualConfig = ESI_VISUAL_MAP[3]!;

const VERIFICATION_VISUAL_MAP: Record<
  VerificationStatus,
  {
    readonly label: string;
    readonly summary: string;
    readonly containerClass: string;
    readonly badgeClass: string;
  }
> = {
  VERIFIED: {
    label: "VERIFIED",
    summary:
      "Passed deterministic red-flag escalation, drug-class allergy cross-checks, and confidence checks.",
    containerClass: "border-[#047857]/35 bg-[#FDFCF9]",
    badgeClass: "border-[#047857]/35 bg-[#ECFDF5] text-[#047857]",
  },
  FLAGGED_FOR_REVIEW: {
    label: "FLAGGED FOR REVIEW",
    summary:
      "Deterministic safety checks flagged allergy conflicts or low extraction confidence for clinician review.",
    containerClass: "border-[#B45309]/40 bg-[#FDFCF9]",
    badgeClass: "border-[#B45309]/40 bg-[#FFFBEB] text-[#92400E]",
  },
  CRITICAL_OVERRIDE: {
    label: "CRITICAL OVERRIDE",
    summary:
      "Deterministic safety engine escalated this case to ESI Level 1 based on life-threatening clinical criteria.",
    containerClass: "border-[#991B1B]/45 bg-[#FDFCF9]",
    badgeClass: "border-[#991B1B]/45 bg-[#FEF2F2] text-[#991B1B]",
  },
};

const URGENCY_BADGE_MAP: Record<
  ActionUrgency,
  { readonly label: string; readonly className: string }
> = {
  IMMEDIATE: {
    label: "Do Now",
    className: "border-[#991B1B]/40 bg-[#FEF2F2] text-[#991B1B]",
  },
  URGENT: {
    label: "Priority",
    className: "border-[#B45309]/40 bg-[#FFFBEB] text-[#92400E]",
  },
  STANDARD: {
    label: "Routine",
    className: "border-[#D6D1C7] bg-[#F6F4EF] text-[#52525B]",
  },
};

function formatVerifiedTimestamp(isoString: string): string {
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) {
    return isoString;
  }
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "medium",
  }).format(parsed);
}

interface SbarSection {
  readonly code: "S" | "B" | "A" | "R";
  readonly title: string;
  readonly content: string;
}

const SBAR_LABELS: Record<"S" | "B" | "A" | "R", string> = {
  S: "Situation",
  B: "Background",
  A: "Assessment",
  R: "Recommendation",
};

function parseSbarSections(summary: string): SbarSection[] | null {
  const matches = Array.from(
    summary.matchAll(/(?:^|\s)([SBAR]):\s*([\s\S]*?)(?=(?:\s[SBAR]:\s)|$)/g)
  );
  if (matches.length < 2) {
    return null;
  }
  const sections: SbarSection[] = [];
  for (const match of matches) {
    const code = match[1] as "S" | "B" | "A" | "R" | undefined;
    const content = match[2]?.trim();
    if (code && content) {
      sections.push({ code, title: SBAR_LABELS[code], content });
    }
  }
  return sections.length >= 2 ? sections : null;
}

function VerificationIcon({ status }: { readonly status: VerificationStatus }) {
  if (status === "CRITICAL_OVERRIDE") {
    return (
      <AlertOctagon
        className="h-5 w-5 shrink-0 text-[#991B1B]"
        aria-hidden="true"
      />
    );
  }
  if (status === "FLAGGED_FOR_REVIEW") {
    return (
      <ShieldAlert
        className="h-5 w-5 shrink-0 text-[#B45309]"
        aria-hidden="true"
      />
    );
  }
  return (
    <ShieldCheck
      className="h-5 w-5 shrink-0 text-[#047857]"
      aria-hidden="true"
    />
  );
}

export function TriageResultDashboard({
  result,
  cacheStatus = null,
  onEditInputs,
  onReset,
}: TriageResultDashboardProps) {
  const [handoffView, setHandoffView] = useState<"sbar" | "json">("sbar");
  const [copiedTarget, setCopiedTarget] = useState<
    "dispatch" | "handoff" | null
  >(null);
  const [copyAnnouncement, setCopyAnnouncement] = useState<string>("");

  const esiVisual = ESI_VISUAL_MAP[result.esiLevel] ?? DEFAULT_ESI_VISUAL;
  const verificationVisual = VERIFICATION_VISUAL_MAP[result.verification.status];
  const isCriticalAcuity = result.esiLevel <= 2;
  const confidencePercent = Math.round(result.confidenceScore * 100);
  const sbarSections = parseSbarSections(result.hospitalHandoffSummary);

  const handleCopy = async (target: "dispatch" | "handoff", text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedTarget(target);
      setCopyAnnouncement(
        target === "dispatch"
          ? "Emergency dispatch script copied to clipboard."
          : "Hospital handoff brief copied to clipboard."
      );
      window.setTimeout(() => {
        setCopiedTarget((current) => (current === target ? null : current));
      }, 2500);
    } catch {
      setCopyAnnouncement(
        "Clipboard access unavailable. Select and copy the text manually."
      );
    }
  };

  const formattedJson = JSON.stringify(result, null, 2);
  const handoffCopyPayload =
    handoffView === "json" ? formattedJson : result.hospitalHandoffSummary;

  return (
    <section aria-labelledby="results-heading" className="space-y-5">
      <div className="sr-only" aria-live="polite">
        {copyAnnouncement}
      </div>

      {/* Concise Screen-Reader Emergency Alert (only announcements, not 150 words) */}
      {isCriticalAcuity && (
        <div role="alert" aria-live="assertive" className="sr-only">
          {esiVisual.label}. {result.chiefComplaint}. {esiVisual.summary}
        </div>
      )}

      {/* 1. Top ESI Acuity Banner + Hoisted Critical Safety Flags */}
      <div
        className={`overflow-hidden rounded-lg border ${esiVisual.containerClass}`}
      >
        {isCriticalAcuity && (
          <div
            className={`flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 text-xs font-semibold tracking-[0.05em] ${esiVisual.headerStripClass}`}
          >
            <span className="flex items-center gap-2">
              <AlertOctagon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{esiVisual.tierBadge}</span>
            </span>
            <div className="flex items-center gap-2 print:hidden">
              <a
                href="tel:108"
                className="inline-flex min-h-[32px] items-center gap-1 rounded border border-white/90 bg-[#FDFCF9] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#7F1D1D] transition-colors hover:bg-[#FEF2F2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-1 focus-visible:ring-offset-[#991B1B]"
              >
                <PhoneCall className="h-3 w-3" aria-hidden="true" />
                Call 108
              </a>
              <a
                href="tel:112"
                className="inline-flex min-h-[32px] items-center gap-1 rounded border border-white/90 bg-[#FDFCF9] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#7F1D1D] transition-colors hover:bg-[#FEF2F2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-1 focus-visible:ring-offset-[#991B1B]"
              >
                <PhoneCall className="h-3 w-3" aria-hidden="true" />
                Call 112
              </a>
            </div>
          </div>
        )}

        <div className="p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 font-mono text-xs font-semibold tracking-tight tabular-nums ${esiVisual.badgeClass}`}
                >
                  <Activity className="h-3.5 w-3.5" aria-hidden="true" />
                  ESI {result.esiLevel}
                </span>
                <span
                  className={`inline-flex items-center rounded border px-2.5 py-1 font-mono text-[11px] font-semibold ${verificationVisual.badgeClass}`}
                >
                  {verificationVisual.label}
                </span>
              </div>

              <h2
                id="results-heading"
                className={`font-display text-2xl font-medium tracking-[-0.02em] ${esiVisual.headingClass}`}
              >
                {esiVisual.label}
              </h2>
              <p className={`text-sm leading-relaxed ${esiVisual.bodyClass}`}>
                {esiVisual.summary}
              </p>
            </div>

            <div className="rounded-md border border-[#D6D1C7] bg-[#FDFCF9] px-3.5 py-2 text-right">
              <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#52525B]">
                Extraction Confidence
              </div>
              <div className="font-mono text-lg font-semibold tabular-nums text-[#18181B]">
                {confidencePercent}%
              </div>
              {result.verification.redFlagOverrides.length > 0 && (
                <div className="text-[10px] font-medium text-[#991B1B]">
                  Rule-escalated
                </div>
              )}
            </div>
          </div>

          {/* Hoisted Life-Safety Escalation & Allergy Conflicts */}
          {result.verification.redFlagOverrides.length > 0 && (
            <div className="mt-4 rounded-md border border-[#991B1B]/40 bg-[#FDFCF9] p-3.5">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.06em] text-[#991B1B]">
                <AlertOctagon
                  className="h-4 w-4 text-[#991B1B]"
                  aria-hidden="true"
                />
                Critical Red-Flag Overrides
              </h3>
              <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs leading-relaxed text-[#7F1D1D]">
                {result.verification.redFlagOverrides.map((reason, idx) => (
                  <li key={`override-${idx}`}>{reason}</li>
                ))}
              </ul>
            </div>
          )}

          {result.verification.allergyConflicts.length > 0 && (
            <div className="mt-3 rounded-md border border-[#B45309]/45 bg-[#FFFBEB] p-3.5">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.06em] text-[#92400E]">
                <AlertTriangle
                  className="h-4 w-4 text-[#B45309]"
                  aria-hidden="true"
                />
                Drug-Class Allergy Conflicts
              </h3>
              <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs leading-relaxed text-[#78350F]">
                {result.verification.allergyConflicts.map((conflict, idx) => (
                  <li key={`allergy-${idx}`}>{conflict}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Chief Complaint & Clinical Extraction Chips */}
          <div
            className={`mt-5 grid grid-cols-1 gap-4 border-t pt-4 sm:grid-cols-2 ${esiVisual.dividerClass}`}
          >
            <div>
              <h3
                className={`text-xs font-semibold uppercase tracking-[0.06em] ${esiVisual.bodyClass}`}
              >
                Chief Complaint
              </h3>
              <p
                className={`mt-1 text-sm font-semibold leading-snug ${esiVisual.headingClass}`}
              >
                {result.chiefComplaint}
              </p>
            </div>
            <div>
              <h3
                className={`text-xs font-semibold uppercase tracking-[0.06em] ${esiVisual.bodyClass}`}
              >
                Identified Symptoms
              </h3>
              {result.symptoms.length > 0 ? (
                <ul className="mt-1.5 flex flex-wrap gap-1.5">
                  {result.symptoms.map((symptom, index) => (
                    <li
                      key={`${symptom}-${index}`}
                      className="rounded border border-[#D6D1C7] bg-[#FDFCF9] px-2 py-0.5 text-xs font-medium text-[#18181B]"
                    >
                      {symptom}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={`mt-1 text-xs ${esiVisual.bodyClass}`}>
                  No distinct symptoms listed.
                </p>
              )}
            </div>
          </div>

          {(result.vitalRedFlags.length > 0 ||
            result.extractedMedications.length > 0 ||
            result.extractedAllergies.length > 0) && (
            <div
              className={`mt-4 grid grid-cols-1 gap-4 border-t pt-3.5 sm:grid-cols-3 ${esiVisual.dividerClass}`}
            >
              <div>
                <h3
                  className={`text-xs font-semibold uppercase tracking-[0.06em] ${esiVisual.bodyClass}`}
                >
                  Vital Red Flags
                </h3>
                {result.vitalRedFlags.length > 0 ? (
                  <ul className="mt-1.5 flex flex-wrap gap-1.5">
                    {result.vitalRedFlags.map((flag, idx) => (
                      <li
                        key={`flag-${idx}`}
                        className="rounded border border-[#991B1B]/35 bg-[#FDFCF9] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#991B1B]"
                      >
                        {flag}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className={`mt-1 text-xs ${esiVisual.bodyClass}`}>
                    None reported
                  </p>
                )}
              </div>

              <div>
                <h3
                  className={`flex items-center gap-1 text-xs font-semibold uppercase tracking-[0.06em] ${esiVisual.bodyClass}`}
                >
                  <Pill className="h-3.5 w-3.5" aria-hidden="true" />
                  Medications
                </h3>
                {result.extractedMedications.length > 0 ? (
                  <ul className="mt-1.5 flex flex-wrap gap-1.5">
                    {result.extractedMedications.map((med, idx) => (
                      <li
                        key={`med-${idx}`}
                        className="rounded border border-[#D6D1C7] bg-[#FDFCF9] px-2 py-0.5 text-xs font-medium text-[#18181B]"
                      >
                        {med}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className={`mt-1 text-xs ${esiVisual.bodyClass}`}>
                    None identified
                  </p>
                )}
              </div>

              <div>
                <h3
                  className={`text-xs font-semibold uppercase tracking-[0.06em] ${esiVisual.bodyClass}`}
                >
                  Extracted Allergies
                </h3>
                {result.extractedAllergies.length > 0 ? (
                  <ul className="mt-1.5 flex flex-wrap gap-1.5">
                    {result.extractedAllergies.map((allergy, idx) => (
                      <li
                        key={`ext-allergy-${idx}`}
                        className="rounded border border-[#B45309]/40 bg-[#FFFBEB] px-2 py-0.5 text-xs font-semibold text-[#92400E]"
                      >
                        {allergy}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className={`mt-1 text-xs ${esiVisual.bodyClass}`}>
                    None documented
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 2. Prioritized Immediate First-Aid Actions (Action First) */}
      <section
        aria-labelledby="actions-heading"
        className="rounded-lg border border-[#D6D1C7] bg-[#FDFCF9] p-5 sm:p-6"
      >
        <div className="flex items-center justify-between gap-2 border-b border-[#D6D1C7] pb-3.5">
          <div className="flex items-center gap-2">
            <ClipboardCheck
              className="h-5 w-5 text-[#0F766E]"
              aria-hidden="true"
            />
            <h3
              id="actions-heading"
              className="font-display text-xl font-medium tracking-[-0.02em] text-[#18181B]"
            >
              Prioritized Immediate Actions
            </h3>
          </div>
          <span className="font-mono text-xs text-[#52525B]">
            {result.immediateActions.length} step
            {result.immediateActions.length === 1 ? "" : "s"}
          </span>
        </div>

        <ol className="mt-4 space-y-2.5">
          {result.immediateActions.map((action) => {
            const urgencyMeta = URGENCY_BADGE_MAP[action.urgency];
            return (
              <li
                key={`${action.step}-${action.instruction}`}
                className="flex flex-col gap-2.5 rounded-md border border-[#D6D1C7] bg-[#F6F4EF]/75 px-3.5 py-3 sm:flex-row sm:items-start sm:justify-between"
              >
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[#D6D1C7] bg-[#FDFCF9] font-mono text-xs font-semibold tabular-nums text-[#18181B]">
                    {action.step}
                  </span>
                  <p className="text-sm leading-relaxed text-[#18181B]">
                    {action.instruction}
                  </p>
                </div>
                <span
                  className={`inline-flex shrink-0 items-center gap-1.5 self-start rounded border px-2 py-0.5 font-mono text-[11px] font-semibold ${urgencyMeta.className}`}
                >
                  <span>{urgencyMeta.label}</span>
                  <span aria-hidden="true">·</span>
                  <span>{action.urgency}</span>
                </span>
              </li>
            );
          })}
        </ol>
      </section>

      {/* 3. 108 / 112 Emergency Dispatch Script */}
      <section
        aria-labelledby="dispatch-heading"
        className="rounded-lg border border-[#D6D1C7] bg-[#FDFCF9] p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <PhoneCall
              className="h-5 w-5 text-[#991B1B]"
              aria-hidden="true"
            />
            <h3
              id="dispatch-heading"
              className="font-display text-xl font-medium tracking-[-0.02em] text-[#18181B]"
            >
              108 / 112 Emergency Dispatch Script
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <a
              href="tel:108"
              className="inline-flex min-h-[40px] items-center gap-1 rounded-md border border-[#991B1B]/35 bg-[#FEF2F2] px-3 py-1.5 font-mono text-xs font-semibold text-[#991B1B] transition-colors hover:bg-[#FEE2E2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] sm:min-h-[34px]"
            >
              Dial 108
            </a>
            <a
              href="tel:112"
              className="inline-flex min-h-[40px] items-center gap-1 rounded-md border border-[#991B1B]/35 bg-[#FEF2F2] px-3 py-1.5 font-mono text-xs font-semibold text-[#991B1B] transition-colors hover:bg-[#FEE2E2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] sm:min-h-[34px]"
            >
              Dial 112
            </a>
            <button
              type="button"
              onClick={() =>
                void handleCopy("dispatch", result.emergencyDispatchScript)
              }
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-[#D6D1C7] bg-[#F6F4EF] px-3 py-1.5 text-xs font-medium text-[#18181B] transition-colors hover:border-[#18181B]/45 hover:bg-[#EBE6DC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FDFCF9] sm:min-h-[34px]"
            >
              {copiedTarget === "dispatch" ? (
                <>
                  <Check
                    className="h-3.5 w-3.5 text-[#047857]"
                    aria-hidden="true"
                  />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  Copy Script
                </>
              )}
            </button>
          </div>
        </div>

        <blockquote className="mt-3.5 rounded-md border border-[#D6D1C7] bg-[#F6F4EF] p-4 font-mono text-xs leading-relaxed text-[#18181B]">
          {result.emergencyDispatchScript}
        </blockquote>
      </section>

      {/* 4. Deterministic Safety Verification Audit Trail */}
      <section
        aria-labelledby="verification-heading"
        className={`rounded-lg border p-5 sm:p-6 ${verificationVisual.containerClass}`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <VerificationIcon status={result.verification.status} />
            <div>
              <h3
                id="verification-heading"
                className="font-display text-xl font-medium tracking-[-0.02em] text-[#18181B]"
              >
                Deterministic Safety Verification
              </h3>
              <p className="mt-0.5 text-xs leading-relaxed text-[#52525B]">
                {verificationVisual.summary}
              </p>
            </div>
          </div>
          <span
            className={`inline-flex items-center rounded border px-2.5 py-1 font-mono text-xs font-semibold ${verificationVisual.badgeClass}`}
          >
            {verificationVisual.label}
          </span>
        </div>

        {result.verification.warnings.length > 0 && (
          <div className="mt-4 rounded-md border border-[#D6D1C7] bg-[#F6F4EF] p-3.5">
            <h4 className="text-xs font-semibold uppercase tracking-[0.06em] text-[#18181B]">
              Verification Warnings
            </h4>
            <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs leading-relaxed text-[#52525B]">
              {result.verification.warnings.map((warning, idx) => (
                <li key={`warning-${idx}`}>{warning}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#D6D1C7] pt-3 text-xs text-[#52525B]">
          <p className="max-w-2xl leading-relaxed">
            {result.verification.disclaimer}
          </p>
          <p className="font-mono text-[11px] tabular-nums text-[#52525B]">
            Verified {formatVerifiedTimestamp(result.verification.verifiedAt)}
            {cacheStatus
              ? ` · ${cacheStatus === "HIT" ? "Cached verification" : "Live verification"}`
              : ""}
          </p>
        </div>
      </section>

      {/* 5. Hospital Handoff Brief (SBAR + Clinical JSON) */}
      <section
        aria-labelledby="handoff-heading"
        className="rounded-lg border border-[#D6D1C7] bg-[#FDFCF9] p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2">
            <FileText
              className="mt-1 h-5 w-5 shrink-0 text-[#0F766E]"
              aria-hidden="true"
            />
            <div>
              <h3
                id="handoff-heading"
                className="font-display text-xl font-medium tracking-[-0.02em] text-[#18181B]"
              >
                Hospital Handoff Brief (SBAR &amp; Clinical JSON)
              </h3>
              <p className="mt-0.5 text-xs text-[#52525B]">
                Structured clinician brief: Situation, Background, Assessment,
                Recommendation.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <div
              role="group"
              aria-label="Handoff format view"
              className="inline-flex rounded-md border border-[#D6D1C7] bg-[#F6F4EF] p-0.5"
            >
              <button
                type="button"
                aria-pressed={handoffView === "sbar"}
                onClick={() => setHandoffView("sbar")}
                className={`inline-flex min-h-[38px] items-center gap-1 rounded border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-1 sm:min-h-[30px] ${
                  handoffView === "sbar"
                    ? "border-[#D6D1C7] bg-[#FDFCF9] text-[#18181B]"
                    : "border-transparent text-[#52525B] hover:text-[#18181B]"
                }`}
              >
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                SBAR Brief
              </button>
              <button
                type="button"
                aria-pressed={handoffView === "json"}
                onClick={() => setHandoffView("json")}
                className={`inline-flex min-h-[38px] items-center gap-1 rounded border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-1 sm:min-h-[30px] ${
                  handoffView === "json"
                    ? "border-[#D6D1C7] bg-[#FDFCF9] text-[#18181B]"
                    : "border-transparent text-[#52525B] hover:text-[#18181B]"
                }`}
              >
                <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
                Clinical JSON
              </button>
            </div>

            <button
              type="button"
              onClick={() => void handleCopy("handoff", handoffCopyPayload)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-[#D6D1C7] bg-[#F6F4EF] px-3 py-1.5 text-xs font-medium text-[#18181B] transition-colors hover:border-[#18181B]/45 hover:bg-[#EBE6DC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FDFCF9] sm:min-h-[34px]"
            >
              {copiedTarget === "handoff" ? (
                <>
                  <Check
                    className="h-3.5 w-3.5 text-[#047857]"
                    aria-hidden="true"
                  />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  Copy {handoffView === "json" ? "JSON" : "SBAR"}
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-[#D6D1C7] bg-[#F6F4EF] px-3 py-1.5 text-xs font-medium text-[#18181B] transition-colors hover:border-[#18181B]/45 hover:bg-[#EBE6DC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FDFCF9] sm:min-h-[34px]"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              Print Brief
            </button>
          </div>
        </div>

        {handoffView === "sbar" ? (
          sbarSections ? (
            <dl className="mt-3.5 divide-y divide-[#D6D1C7] rounded-md border border-[#D6D1C7] bg-[#F6F4EF]">
              {sbarSections.map((item) => (
                <div
                  key={`${item.code}-${item.title}`}
                  className="grid grid-cols-1 gap-1 px-4 py-3 sm:grid-cols-12 sm:gap-3"
                >
                  <dt className="font-mono text-xs font-semibold text-[#0F766E] sm:col-span-3">
                    {item.code} · {item.title}
                  </dt>
                  <dd className="text-sm leading-relaxed text-[#18181B] sm:col-span-9">
                    {item.content}
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <div className="mt-3.5 whitespace-pre-wrap rounded-md border border-[#D6D1C7] bg-[#F6F4EF] p-4 text-sm leading-relaxed text-[#18181B]">
              {result.hospitalHandoffSummary}
            </div>
          )
        ) : (
          <pre className="mt-3.5 max-h-96 overflow-auto rounded-md border border-[#D6D1C7] bg-[#F2EFE8] p-4 font-mono text-xs leading-relaxed text-[#18181B]">
            <code>{formattedJson}</code>
          </pre>
        )}
      </section>

      {/* Bottom Mobile/Desktop Navigation & Reset Actions */}
      {(onEditInputs || onReset) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#D6D1C7] bg-[#FDFCF9] px-4 py-3 print:hidden">
          {onEditInputs && (
            <button
              type="button"
              onClick={onEditInputs}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-[#D6D1C7] bg-[#F6F4EF] px-3 py-1.5 text-xs font-medium text-[#18181B] transition-colors hover:bg-[#EBE6DC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
            >
              <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
              Edit Intake Notes
            </button>
          )}
          {onReset && (
            <button
              type="button"
              onClick={onReset}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-[#D6D1C7] bg-[#F6F4EF] px-3 py-1.5 text-xs font-medium text-[#18181B] transition-colors hover:bg-[#EBE6DC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Start New Patient
            </button>
          )}
        </div>
      )}
    </section>
  );
}
