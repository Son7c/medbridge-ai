"use client";

import { Loader2, PhoneCall } from "lucide-react";
import { PROCESSING_STEPS } from "@/data/triageConstants";

export interface ProcessingStatusCardProps {
  readonly elapsedSeconds: number;
  readonly onCancel: () => void;
}

export function ProcessingStatusCard({
  elapsedSeconds,
  onCancel,
}: ProcessingStatusCardProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Analyzing clinical case"
      className="space-y-4 rounded-lg border border-[#D6D1C7] bg-[#FDFCF9] p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D6D1C7] pb-3.5">
        <div className="flex items-center gap-2.5">
          <Loader2
            className="h-5 w-5 motion-safe:animate-spin text-[#0F766E]"
            aria-hidden="true"
          />
          <div>
            <h2 className="font-display text-xl font-medium tracking-[-0.02em] text-[#18181B]">
              Processing Clinical Intake
            </h2>
            <p className="font-mono text-xs tabular-nums text-[#52525B]">
              Elapsed: {elapsedSeconds}s
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex min-h-[40px] items-center rounded-md border border-[#D6D1C7] bg-[#F6F4EF] px-3 py-1.5 text-xs font-medium text-[#18181B] transition-colors hover:bg-[#EBE6DC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] sm:min-h-[34px]"
        >
          Cancel Analysis
        </button>
      </div>

      <ul className="space-y-2" aria-label="Active triage pipeline operations">
        {PROCESSING_STEPS.map((label) => (
          <li
            key={label}
            className="flex items-center gap-2.5 rounded-md border border-[#D6D1C7] bg-[#F6F4EF]/80 px-3 py-2 text-xs text-[#18181B]"
          >
            <span
              className="h-2 w-2 shrink-0 rounded-full bg-[#0F766E]"
              aria-hidden="true"
            />
            <span>{label}</span>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#991B1B]/30 bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#7F1D1D]">
        <span>
          Life-threatening emergency? Do not wait for structuring — call
          emergency services now.
        </span>
        <div className="flex items-center gap-2">
          <a
            href="tel:108"
            className="inline-flex min-h-[40px] items-center gap-1 rounded border border-[#991B1B]/40 bg-[#FDFCF9] px-2.5 py-1 font-mono font-semibold text-[#991B1B] hover:bg-[#FEE2E2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] sm:min-h-[34px]"
          >
            <PhoneCall className="h-3 w-3" aria-hidden="true" />
            108
          </a>
          <a
            href="tel:112"
            className="inline-flex min-h-[40px] items-center rounded border border-[#991B1B]/40 bg-[#FDFCF9] px-2.5 py-1 font-mono font-semibold text-[#991B1B] hover:bg-[#FEE2E2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] sm:min-h-[34px]"
          >
            112
          </a>
        </div>
      </div>
    </div>
  );
}
