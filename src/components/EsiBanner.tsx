"use client";

import type { RefObject } from "react";
import { Activity, AlertOctagon, AlertTriangle, PhoneCall, Pill } from "lucide-react";
import { getEsiVisual } from "@/components/esiVisualConfig";
import type { VerifiedTriageResponse } from "@/schemas/triage";

export { getEsiVisual };

export interface EsiBannerProps {
  readonly result: VerifiedTriageResponse;
  readonly verificationBadgeLabel: string;
  readonly verificationBadgeClass: string;
  readonly resultsHeadingRef: RefObject<HTMLHeadingElement | null>;
}

export function EsiBanner({
  result,
  verificationBadgeLabel,
  verificationBadgeClass,
  resultsHeadingRef,
}: EsiBannerProps) {
  const esiVisual = getEsiVisual(result.esiLevel);
  const isCriticalAcuity = result.esiLevel <= 2;
  const confidencePercent = Math.round(result.confidenceScore * 100);

  return (
    <div className={`overflow-hidden rounded-lg border ${esiVisual.containerClass}`}>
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
              className="inline-flex min-h-[40px] items-center gap-1 rounded border border-white/90 bg-[#FDFCF9] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#7F1D1D] transition-colors hover:bg-[#FEF2F2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-1 focus-visible:ring-offset-[#991B1B] sm:min-h-[34px]"
            >
              <PhoneCall className="h-3 w-3" aria-hidden="true" />
              Call 108
            </a>
            <a
              href="tel:112"
              className="inline-flex min-h-[40px] items-center gap-1 rounded border border-white/90 bg-[#FDFCF9] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#7F1D1D] transition-colors hover:bg-[#FEF2F2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-1 focus-visible:ring-offset-[#991B1B] sm:min-h-[34px]"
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
                className={`inline-flex items-center rounded border px-2.5 py-1 font-mono text-[11px] font-semibold ${verificationBadgeClass}`}
              >
                {verificationBadgeLabel}
              </span>
            </div>

            <h2
              ref={resultsHeadingRef}
              id="results-heading"
              tabIndex={-1}
              className={`font-display text-2xl font-medium tracking-[-0.02em] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] ${esiVisual.headingClass}`}
            >
              {esiVisual.label}
            </h2>
            <p className={`text-sm leading-relaxed ${esiVisual.bodyClass}`}>{esiVisual.summary}</p>
          </div>

          <div className="rounded-md border border-[#D6D1C7] bg-[#FDFCF9] px-3.5 py-2 text-right">
            <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#52525B]">
              Extraction Confidence
            </div>
            <div className="font-mono text-lg font-semibold tabular-nums text-[#18181B]">
              {confidencePercent}%
            </div>
            {result.verification.redFlagOverrides.length > 0 && (
              <div className="text-[10px] font-medium text-[#991B1B]">Rule-escalated</div>
            )}
          </div>
        </div>

        {result.verification.redFlagOverrides.length > 0 && (
          <div className="mt-4 rounded-md border border-[#991B1B]/40 bg-[#FDFCF9] p-3.5">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.06em] text-[#991B1B]">
              <AlertOctagon className="h-4 w-4 text-[#991B1B]" aria-hidden="true" />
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
              <AlertTriangle className="h-4 w-4 text-[#B45309]" aria-hidden="true" />
              Drug-Class Allergy Conflicts
            </h3>
            <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs leading-relaxed text-[#78350F]">
              {result.verification.allergyConflicts.map((conflict, idx) => (
                <li key={`allergy-${idx}`}>{conflict}</li>
              ))}
            </ul>
          </div>
        )}

        <div
          className={`mt-5 grid grid-cols-1 gap-4 border-t pt-4 sm:grid-cols-2 ${esiVisual.dividerClass}`}
        >
          <div>
            <h3
              className={`text-xs font-semibold uppercase tracking-[0.06em] ${esiVisual.bodyClass}`}
            >
              Chief Complaint
            </h3>
            <p className={`mt-1 text-sm font-semibold leading-snug ${esiVisual.headingClass}`}>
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
              <p className={`mt-1 text-xs ${esiVisual.bodyClass}`}>No distinct symptoms listed.</p>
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
                <p className={`mt-1 text-xs ${esiVisual.bodyClass}`}>None reported</p>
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
                <p className={`mt-1 text-xs ${esiVisual.bodyClass}`}>None identified</p>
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
                <p className={`mt-1 text-xs ${esiVisual.bodyClass}`}>None documented</p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
