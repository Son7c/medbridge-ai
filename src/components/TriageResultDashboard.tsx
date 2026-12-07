"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUp, RotateCcw } from "lucide-react";
import { EsiBanner, getEsiVisual } from "@/components/EsiBanner";
import { HandoffBriefSection } from "@/components/HandoffBriefSection";
import {
  DispatchScriptSection,
  PrioritizedActionsSection,
  SafetyVerificationSection,
  VERIFICATION_VISUAL_MAP,
} from "@/components/TriageSafetySections";
import type { VerifiedTriageResponse } from "@/schemas/triage";

export interface TriageResultDashboardProps {
  readonly result: VerifiedTriageResponse;
  readonly cacheStatus?: "HIT" | "MISS" | null;
  readonly onEditInputs?: () => void;
  readonly onReset?: () => void;
}

export function TriageResultDashboard({
  result,
  cacheStatus = null,
  onEditInputs,
  onReset,
}: TriageResultDashboardProps) {
  const [copiedTarget, setCopiedTarget] = useState<"dispatch" | "handoff" | null>(
    null
  );
  const [copyAnnouncement, setCopyAnnouncement] = useState<string>("");
  const copyTimerRef = useRef<number | null>(null);
  const resultsHeadingRef = useRef<HTMLHeadingElement | null>(null);

  useEffect(() => {
    resultsHeadingRef.current?.focus({ preventScroll: true });
  }, [result]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const esiVisual = getEsiVisual(result.esiLevel);
  const verificationVisual = VERIFICATION_VISUAL_MAP[result.verification.status];
  const isCriticalAcuity = result.esiLevel <= 2;

  const handleCopy = async (target: "dispatch" | "handoff", text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedTarget(target);
      setCopyAnnouncement(
        target === "dispatch"
          ? "Emergency dispatch script copied to clipboard."
          : "Hospital handoff brief copied to clipboard."
      );
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedTarget((current) => (current === target ? null : current));
      }, 2500);
    } catch {
      setCopyAnnouncement(
        "Clipboard access unavailable. Select and copy the text manually."
      );
    }
  };

  return (
    <section aria-labelledby="results-heading" className="space-y-5">
      <div className="sr-only" aria-live="polite">
        {copyAnnouncement}
      </div>

      <div role="alert" aria-live="assertive" className="sr-only">
        {isCriticalAcuity
          ? `${esiVisual.label}. ${result.chiefComplaint}. ${esiVisual.summary}`
          : ""}
      </div>
      <div role="status" aria-live="polite" className="sr-only">
        {!isCriticalAcuity
          ? `${esiVisual.label}. ${result.chiefComplaint}. ${esiVisual.summary}`
          : ""}
      </div>

      <EsiBanner
        result={result}
        verificationBadgeLabel={verificationVisual.label}
        verificationBadgeClass={verificationVisual.badgeClass}
        resultsHeadingRef={resultsHeadingRef}
      />

      <PrioritizedActionsSection actions={result.immediateActions} />

      <DispatchScriptSection
        script={result.emergencyDispatchScript}
        isCopied={copiedTarget === "dispatch"}
        onCopy={() => void handleCopy("dispatch", result.emergencyDispatchScript)}
      />

      <SafetyVerificationSection
        verification={result.verification}
        cacheStatus={cacheStatus}
      />

      <HandoffBriefSection
        result={result}
        isCopied={copiedTarget === "handoff"}
        onCopy={(payload) => void handleCopy("handoff", payload)}
      />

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
