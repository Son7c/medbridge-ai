"use client";

import { useState } from "react";
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  Check,
  ClipboardCheck,
  Copy,
  FileCode2,
  FileText,
  PhoneCall,
  Pill,
  Printer,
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
}

interface EsiVisualConfig {
  readonly label: string;
  readonly summary: string;
  readonly containerClass: string;
  readonly badgeClass: string;
  readonly textClass: string;
}

const ESI_VISUAL_MAP: Record<number, EsiVisualConfig> = {
  1: {
    label: "ESI Level 1 — Resuscitation / Immediate",
    summary:
      "Immediate life-saving intervention required. Activate emergency response (108 / 112) without delay.",
    containerClass: "border-rose-300 bg-rose-50/95",
    badgeClass: "bg-rose-800 text-white",
    textClass: "text-rose-950",
  },
  2: {
    label: "ESI Level 2 — Emergent / High Risk",
    summary:
      "High-risk presentation or severe distress. Urgent emergency department evaluation required.",
    containerClass: "border-orange-300 bg-orange-50/95",
    badgeClass: "bg-orange-800 text-white",
    textClass: "text-orange-950",
  },
  3: {
    label: "ESI Level 3 — Urgent",
    summary:
      "Urgent clinical evaluation recommended with multiple diagnostic or therapeutic resources.",
    containerClass: "border-amber-300 bg-amber-50/95",
    badgeClass: "bg-amber-800 text-white",
    textClass: "text-amber-950",
  },
  4: {
    label: "ESI Level 4 — Less Urgent",
    summary:
      "Clinically stable presentation likely requiring single-resource outpatient or urgent care.",
    containerClass: "border-teal-300 bg-teal-50/95",
    badgeClass: "bg-teal-800 text-white",
    textClass: "text-teal-950",
  },
  5: {
    label: "ESI Level 5 — Non-Urgent",
    summary:
      "Stable low-acuity complaint suitable for routine primary care or self-monitoring guidance.",
    containerClass: "border-slate-300 bg-slate-50/95",
    badgeClass: "bg-slate-800 text-white",
    textClass: "text-slate-950",
  },
};

const DEFAULT_ESI_VISUAL: EsiVisualConfig = {
  label: "ESI Level 3 — Urgent",
  summary: "Clinical evaluation recommended.",
  containerClass: "border-amber-300 bg-amber-50/95",
  badgeClass: "bg-amber-800 text-white",
  textClass: "text-amber-950",
};

const VERIFICATION_VISUAL_MAP: Record<
  VerificationStatus,
  {
    readonly label: string;
    readonly containerClass: string;
    readonly badgeClass: string;
  }
> = {
  VERIFIED: {
    label: "VERIFIED",
    containerClass: "border-emerald-300 bg-emerald-50/80",
    badgeClass: "border-emerald-300 bg-emerald-100 text-emerald-900",
  },
  FLAGGED_FOR_REVIEW: {
    label: "FLAGGED FOR REVIEW",
    containerClass: "border-amber-300 bg-amber-50/85",
    badgeClass: "border-amber-300 bg-amber-100 text-amber-900",
  },
  CRITICAL_OVERRIDE: {
    label: "CRITICAL OVERRIDE",
    containerClass: "border-rose-300 bg-rose-50/90",
    badgeClass: "border-rose-300 bg-rose-100 text-rose-900",
  },
};

const URGENCY_BADGE_MAP: Record<ActionUrgency, string> = {
  IMMEDIATE: "border-rose-300 bg-rose-100 text-rose-900",
  URGENT: "border-amber-300 bg-amber-100 text-amber-900",
  STANDARD: "border-slate-300 bg-slate-100 text-slate-800",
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

function VerificationIcon({ status }: { readonly status: VerificationStatus }) {
  if (status === "CRITICAL_OVERRIDE") {
    return (
      <AlertOctagon className="h-5 w-5 text-rose-800 shrink-0" aria-hidden="true" />
    );
  }
  if (status === "FLAGGED_FOR_REVIEW") {
    return (
      <ShieldAlert className="h-5 w-5 text-amber-800 shrink-0" aria-hidden="true" />
    );
  }
  return (
    <ShieldCheck className="h-5 w-5 text-emerald-800 shrink-0" aria-hidden="true" />
  );
}

export function TriageResultDashboard({
  result,
  cacheStatus = null,
}: TriageResultDashboardProps) {
  const [handoffView, setHandoffView] = useState<"sbar" | "json">("sbar");
  const [copiedTarget, setCopiedTarget] = useState<"dispatch" | "handoff" | null>(
    null
  );
  const [copyAnnouncement, setCopyAnnouncement] = useState<string>("");

  const esiVisual = ESI_VISUAL_MAP[result.esiLevel] ?? DEFAULT_ESI_VISUAL;
  const verificationVisual = VERIFICATION_VISUAL_MAP[result.verification.status];
  const isCriticalAcuity = result.esiLevel <= 2;
  const confidencePercent = Math.round(result.confidenceScore * 100);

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
    <section
      aria-labelledby="results-heading"
      className="space-y-5"
    >
      <div className="sr-only" aria-live="polite">
        {copyAnnouncement}
      </div>

      {/* Top ESI Banner */}
      <div
        role={isCriticalAcuity ? "alert" : "region"}
        aria-live={isCriticalAcuity ? "assertive" : "polite"}
        aria-labelledby="results-heading"
        className={`rounded-xl border p-5 shadow-sm ${esiVisual.containerClass}`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-mono text-xs font-bold tracking-tight tabular-nums ${esiVisual.badgeClass}`}
              >
                <Activity className="h-3.5 w-3.5" aria-hidden="true" />
                ESI {result.esiLevel}
              </span>
              {cacheStatus && (
                <span className="rounded-md border border-slate-300/80 bg-white/80 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-700">
                  CACHE: {cacheStatus}
                </span>
              )}
            </div>
            <h2
              id="results-heading"
              className={`text-lg font-bold tracking-tight ${esiVisual.textClass}`}
            >
              {esiVisual.label}
            </h2>
            <p className={`text-sm ${esiVisual.textClass}`}>
              {esiVisual.summary}
            </p>
          </div>

          <div className="rounded-lg border border-slate-300/70 bg-white/85 px-3 py-2 text-right">
            <div className="text-[11px] font-medium uppercase tracking-wide text-slate-600">
              AI Confidence
            </div>
            <div className="font-mono text-base font-bold tabular-nums text-slate-900">
              {confidencePercent}%
            </div>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 border-t border-slate-900/10 pt-4 sm:grid-cols-2">
          <div>
            <h3
              className={`text-xs font-semibold uppercase tracking-wide opacity-85 ${esiVisual.textClass}`}
            >
              Chief Complaint
            </h3>
            <p className={`mt-1 text-sm font-semibold ${esiVisual.textClass}`}>
              {result.chiefComplaint}
            </p>
          </div>
          <div>
            <h3
              className={`text-xs font-semibold uppercase tracking-wide opacity-85 ${esiVisual.textClass}`}
            >
              Identified Symptoms
            </h3>
            {result.symptoms.length > 0 ? (
              <ul className="mt-1.5 flex flex-wrap gap-1.5">
                {result.symptoms.map((symptom, index) => (
                  <li
                    key={`${symptom}-${index}`}
                    className="rounded-md border border-slate-300/80 bg-white/95 px-2 py-0.5 text-xs font-medium text-slate-900"
                  >
                    {symptom}
                  </li>
                ))}
              </ul>
            ) : (
              <p className={`mt-1 text-xs opacity-85 ${esiVisual.textClass}`}>
                No distinct symptoms listed.
              </p>
            )}
          </div>
        </div>

        {(result.vitalRedFlags.length > 0 ||
          result.extractedMedications.length > 0 ||
          result.extractedAllergies.length > 0) && (
          <div className="mt-3 grid grid-cols-1 gap-3 border-t border-slate-900/10 pt-3 sm:grid-cols-3">
            <div>
              <h3
                className={`text-xs font-semibold uppercase tracking-wide opacity-85 ${esiVisual.textClass}`}
              >
                Vital Red Flags
              </h3>
              <p className={`mt-1 text-xs ${esiVisual.textClass}`}>
                {result.vitalRedFlags.length > 0
                  ? result.vitalRedFlags.join(", ")
                  : "None reported"}
              </p>
            </div>
            <div>
              <h3
                className={`flex items-center gap-1 text-xs font-semibold uppercase tracking-wide opacity-85 ${esiVisual.textClass}`}
              >
                <Pill className="h-3.5 w-3.5" aria-hidden="true" />
                Medications
              </h3>
              <p className={`mt-1 text-xs ${esiVisual.textClass}`}>
                {result.extractedMedications.length > 0
                  ? result.extractedMedications.join(", ")
                  : "None identified"}
              </p>
            </div>
            <div>
              <h3
                className={`text-xs font-semibold uppercase tracking-wide opacity-85 ${esiVisual.textClass}`}
              >
                Extracted Allergies
              </h3>
              <p className={`mt-1 text-xs ${esiVisual.textClass}`}>
                {result.extractedAllergies.length > 0
                  ? result.extractedAllergies.join(", ")
                  : "None documented"}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Deterministic Verification Audit Card */}
      <section
        aria-labelledby="verification-heading"
        className={`rounded-xl border p-5 shadow-sm ${verificationVisual.containerClass}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <VerificationIcon status={result.verification.status} />
            <div>
              <h3
                id="verification-heading"
                className="text-base font-semibold text-slate-900"
              >
                Deterministic Safety Verification
              </h3>
              <p className="font-mono text-xs tabular-nums text-slate-700">
                Verified {formatVerifiedTimestamp(result.verification.verifiedAt)}
              </p>
            </div>
          </div>
          <span
            className={`inline-flex items-center rounded-md border px-2.5 py-1 font-mono text-xs font-bold ${verificationVisual.badgeClass}`}
          >
            {verificationVisual.label}
          </span>
        </div>

        {result.verification.redFlagOverrides.length > 0 && (
          <div className="mt-4 rounded-lg border border-rose-300 bg-white/90 p-3">
            <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-rose-900">
              <AlertOctagon className="h-4 w-4" aria-hidden="true" />
              Red-Flag Escalation Overrides
            </h4>
            <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs text-rose-950">
              {result.verification.redFlagOverrides.map((reason, idx) => (
                <li key={`override-${idx}`}>{reason}</li>
              ))}
            </ul>
          </div>
        )}

        {result.verification.allergyConflicts.length > 0 && (
          <div className="mt-3 rounded-lg border border-amber-300 bg-white/90 p-3">
            <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-amber-900">
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              Drug-Class Allergy Conflicts
            </h4>
            <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs text-amber-950">
              {result.verification.allergyConflicts.map((conflict, idx) => (
                <li key={`allergy-${idx}`}>{conflict}</li>
              ))}
            </ul>
          </div>
        )}

        {result.verification.warnings.length > 0 && (
          <div className="mt-3 rounded-lg border border-slate-300 bg-white/90 p-3">
            <h4 className="text-xs font-bold uppercase tracking-wide text-slate-800">
              Verification Warnings
            </h4>
            <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs text-slate-800">
              {result.verification.warnings.map((warning, idx) => (
                <li key={`warning-${idx}`}>{warning}</li>
              ))}
            </ul>
          </div>
        )}

        <p className="mt-4 border-t border-slate-900/10 pt-3 text-xs leading-relaxed text-slate-800">
          {result.verification.disclaimer}
        </p>
      </section>

      {/* Prioritized First-Aid Action Steps */}
      <section
        aria-labelledby="actions-heading"
        className="rounded-xl border border-slate-200/90 bg-white/95 p-5 shadow-sm"
      >
        <div className="flex items-center gap-2">
          <ClipboardCheck
            className="h-5 w-5 text-teal-800"
            aria-hidden="true"
          />
          <h3
            id="actions-heading"
            className="text-base font-semibold text-slate-900"
          >
            Prioritized Immediate Actions
          </h3>
        </div>

        <ol className="mt-3.5 space-y-2.5">
          {result.immediateActions.map((action) => (
            <li
              key={`${action.step}-${action.instruction}`}
              className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-3"
            >
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-900 font-mono text-xs font-bold tabular-nums text-white">
                  {action.step}
                </span>
                <p className="text-sm leading-relaxed text-slate-900">
                  {action.instruction}
                </p>
              </div>
              <span
                className={`shrink-0 rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold ${URGENCY_BADGE_MAP[action.urgency]}`}
              >
                {action.urgency}
              </span>
            </li>
          ))}
        </ol>
      </section>

      {/* 108 / 112 Emergency Dispatch Script */}
      <section
        aria-labelledby="dispatch-heading"
        className="rounded-xl border border-slate-200/90 bg-white/95 p-5 shadow-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <PhoneCall className="h-5 w-5 text-teal-800" aria-hidden="true" />
            <h3
              id="dispatch-heading"
              className="text-base font-semibold text-slate-900"
            >
              108 / 112 Emergency Dispatch Script
            </h3>
          </div>
          <button
            type="button"
            onClick={() =>
              void handleCopy("dispatch", result.emergencyDispatchScript)
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2 print:hidden"
          >
            {copiedTarget === "dispatch" ? (
              <>
                <Check
                  className="h-3.5 w-3.5 text-emerald-700"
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

        <blockquote className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 font-mono text-xs leading-relaxed text-slate-900">
          {result.emergencyDispatchScript}
        </blockquote>
      </section>

      {/* Hospital Handoff Brief (SBAR + Clinical JSON) */}
      <section
        aria-labelledby="handoff-heading"
        className="rounded-xl border border-slate-200/90 bg-white/95 p-5 shadow-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FileText className="h-5 w-5 text-teal-800" aria-hidden="true" />
            <h3
              id="handoff-heading"
              className="text-base font-semibold text-slate-900"
            >
              Hospital Handoff Brief (SBAR &amp; Clinical JSON)
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <div
              role="group"
              aria-label="Handoff format view"
              className="inline-flex rounded-lg border border-slate-300 bg-slate-100 p-0.5"
            >
              <button
                type="button"
                aria-pressed={handoffView === "sbar"}
                onClick={() => setHandoffView("sbar")}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 ${
                  handoffView === "sbar"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-700 hover:text-slate-900"
                }`}
              >
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                SBAR Brief
              </button>
              <button
                type="button"
                aria-pressed={handoffView === "json"}
                onClick={() => setHandoffView("json")}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 ${
                  handoffView === "json"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-700 hover:text-slate-900"
                }`}
              >
                <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
                Clinical JSON
              </button>
            </div>

            <button
              type="button"
              onClick={() => void handleCopy("handoff", handoffCopyPayload)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2"
            >
              {copiedTarget === "handoff" ? (
                <>
                  <Check
                    className="h-3.5 w-3.5 text-emerald-700"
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
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              Print Brief
            </button>
          </div>
        </div>

        {handoffView === "sbar" ? (
          <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm leading-relaxed text-slate-900 whitespace-pre-wrap">
            {result.hospitalHandoffSummary}
          </div>
        ) : (
          <pre className="mt-3 max-h-96 overflow-auto rounded-lg border border-slate-200 bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100">
            <code>{formattedJson}</code>
          </pre>
        )}
      </section>
    </section>
  );
}
