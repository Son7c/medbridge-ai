"use client";

import {
  AlertOctagon,
  Check,
  ClipboardCheck,
  Copy,
  ExternalLink,
  PhoneCall,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import type {
  ActionUrgency,
  ImmediateAction,
  VerificationMetadata,
  VerificationStatus,
} from "@/schemas/triage";

export const VERIFICATION_VISUAL_MAP: Record<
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
  IMMEDIATE: { label: "Do Now", className: "border-[#991B1B]/40 bg-[#FEF2F2] text-[#991B1B]" },
  URGENT: { label: "Priority", className: "border-[#B45309]/40 bg-[#FFFBEB] text-[#92400E]" },
  STANDARD: { label: "Routine", className: "border-[#D6D1C7] bg-[#F6F4EF] text-[#52525B]" },
};

function formatVerifiedTimestamp(isoString: string): string {
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) return isoString;
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "medium",
  }).format(parsed);
}

function VerificationIcon({ status }: { readonly status: VerificationStatus }) {
  if (status === "CRITICAL_OVERRIDE") {
    return <AlertOctagon className="h-5 w-5 shrink-0 text-[#991B1B]" aria-hidden="true" />;
  }
  if (status === "FLAGGED_FOR_REVIEW") {
    return <ShieldAlert className="h-5 w-5 shrink-0 text-[#B45309]" aria-hidden="true" />;
  }
  return <ShieldCheck className="h-5 w-5 shrink-0 text-[#047857]" aria-hidden="true" />;
}

export function PrioritizedActionsSection({
  actions,
}: {
  readonly actions: readonly ImmediateAction[];
}) {
  return (
    <section
      aria-labelledby="actions-heading"
      className="rounded-lg border border-[#D6D1C7] bg-[#FDFCF9] p-5 sm:p-6"
    >
      <div className="flex items-center justify-between gap-2 border-b border-[#D6D1C7] pb-3.5">
        <div className="flex items-center gap-2">
          <ClipboardCheck className="h-5 w-5 text-[#0F766E]" aria-hidden="true" />
          <h3
            id="actions-heading"
            className="font-display text-xl font-medium tracking-[-0.02em] text-[#18181B]"
          >
            Prioritized Immediate Actions
          </h3>
        </div>
        <span className="font-mono text-xs text-[#52525B]">
          {actions.length} step{actions.length === 1 ? "" : "s"}
        </span>
      </div>

      <ol className="mt-4 space-y-2.5">
        {actions.map((action) => {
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
                <p className="text-sm leading-relaxed text-[#18181B]">{action.instruction}</p>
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
  );
}

export function DispatchScriptSection({
  script,
  isCopied,
  onCopy,
}: {
  readonly script: string;
  readonly isCopied: boolean;
  readonly onCopy: () => void;
}) {
  return (
    <section
      aria-labelledby="dispatch-heading"
      className="rounded-lg border border-[#D6D1C7] bg-[#FDFCF9] p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <PhoneCall className="h-5 w-5 text-[#991B1B]" aria-hidden="true" />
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
            onClick={onCopy}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-[#D6D1C7] bg-[#F6F4EF] px-3 py-1.5 text-xs font-medium text-[#18181B] transition-colors hover:border-[#18181B]/45 hover:bg-[#EBE6DC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FDFCF9] sm:min-h-[34px]"
          >
            {isCopied ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#047857]" aria-hidden="true" />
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
        {script}
      </blockquote>
    </section>
  );
}

export function SafetyVerificationSection({
  verification,
  cacheStatus,
}: {
  readonly verification: VerificationMetadata;
  readonly cacheStatus: "HIT" | "MISS" | null;
}) {
  const visual = VERIFICATION_VISUAL_MAP[verification.status];
  return (
    <section
      aria-labelledby="verification-heading"
      className={`rounded-lg border p-5 sm:p-6 ${visual.containerClass}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <VerificationIcon status={verification.status} />
          <div>
            <h3
              id="verification-heading"
              className="font-display text-xl font-medium tracking-[-0.02em] text-[#18181B]"
            >
              Deterministic Safety Verification
            </h3>
            <p className="mt-0.5 text-xs leading-relaxed text-[#52525B]">{visual.summary}</p>
          </div>
        </div>
        <span
          className={`inline-flex items-center rounded border px-2.5 py-1 font-mono text-xs font-semibold ${visual.badgeClass}`}
        >
          {visual.label}
        </span>
      </div>

      {verification.warnings.length > 0 && (
        <div className="mt-4 rounded-md border border-[#D6D1C7] bg-[#F6F4EF] p-3.5">
          <h4 className="text-xs font-semibold uppercase tracking-[0.06em] text-[#18181B]">
            Verification Warnings
          </h4>
          <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs leading-relaxed text-[#52525B]">
            {verification.warnings.map((warning, idx) => (
              <li key={`warning-${idx}`}>{warning}</li>
            ))}
          </ul>
        </div>
      )}

      {verification.fdaDrugAlerts && verification.fdaDrugAlerts.length > 0 && (
        <div className="mt-4 rounded-md border border-[#D6D1C7] bg-[#F6F4EF] p-3.5">
          <h4 className="text-xs font-semibold uppercase tracking-[0.06em] text-[#18181B]">
            FDA Drug-Label Checks (OpenFDA)
          </h4>
          <ul className="mt-2 space-y-2">
            {verification.fdaDrugAlerts.map((alert, idx) => (
              <li
                key={`${alert.medication}-${idx}`}
                className="rounded border border-[#D6D1C7] bg-[#FDFCF9] p-2.5 text-xs text-[#18181B]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">{alert.medication}</span>
                    <span
                      className={`inline-flex items-center rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                        alert.status === "VERIFIED"
                          ? "border-[#047857]/35 bg-[#ECFDF5] text-[#047857]"
                          : "border-[#D6D1C7] bg-[#F6F4EF] text-[#52525B]"
                      }`}
                    >
                      {alert.status}
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5 font-mono text-[10px] text-[#52525B]">
                    <time dateTime={alert.retrievedAt}>
                      {formatVerifiedTimestamp(alert.retrievedAt)}
                    </time>
                    <a
                      href={alert.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-[#0F766E] underline underline-offset-2 hover:text-[#115E59] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                    >
                      Label Source
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  </div>
                </div>
                <p className="mt-1 leading-relaxed text-[#52525B]">{alert.summary}</p>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#D6D1C7] pt-3 text-xs text-[#52525B]">
        <p className="max-w-2xl leading-relaxed">{verification.disclaimer}</p>
        <p className="font-mono text-[11px] tabular-nums text-[#52525B]">
          Verified {formatVerifiedTimestamp(verification.verifiedAt)}
          {cacheStatus
            ? ` · ${cacheStatus === "HIT" ? "Cached verification" : "Live verification"}`
            : ""}
        </p>
      </div>
    </section>
  );
}
