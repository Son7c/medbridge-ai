"use client";

import { useState } from "react";
import { Check, Copy, FileCode2, FileText, Printer } from "lucide-react";
import type { VerifiedTriageResponse } from "@/schemas/triage";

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

const SBAR_PREFIX_TO_CODE: Readonly<Record<string, "S" | "B" | "A" | "R">> = {
  s: "S",
  situation: "S",
  b: "B",
  background: "B",
  a: "A",
  assessment: "A",
  r: "R",
  recommendation: "R",
};

function parseSbarSections(summary: string): SbarSection[] | null {
  const matches = Array.from(
    summary.matchAll(
      /(?:^|\s)([Ss]ituation|[Bb]ackground|[Aa]ssessment|[Rr]ecommendation|[SBAR]):\s*([\s\S]*?)(?=(?:\s(?:[Ss]ituation|[Bb]ackground|[Aa]ssessment|[Rr]ecommendation|[SBAR]):\s)|$)/g
    )
  );
  if (matches.length < 2) {
    return null;
  }
  const sections: SbarSection[] = [];
  for (const match of matches) {
    const prefix = match[1]?.toLowerCase();
    const code = prefix ? SBAR_PREFIX_TO_CODE[prefix] : undefined;
    const content = match[2]?.trim();
    if (code && content) {
      sections.push({ code, title: SBAR_LABELS[code], content });
    }
  }
  return sections.length >= 2 ? sections : null;
}

export interface HandoffBriefSectionProps {
  readonly result: VerifiedTriageResponse;
  readonly isCopied: boolean;
  readonly onCopy: (payload: string) => void;
}

export function HandoffBriefSection({
  result,
  isCopied,
  onCopy,
}: HandoffBriefSectionProps) {
  const [handoffView, setHandoffView] = useState<"sbar" | "json">("sbar");

  const sbarSections = parseSbarSections(result.hospitalHandoffSummary);
  const formattedJson = JSON.stringify(result, null, 2);
  const handoffCopyPayload =
    handoffView === "json" ? formattedJson : result.hospitalHandoffSummary;

  return (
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
            onClick={() => onCopy(handoffCopyPayload)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-[#D6D1C7] bg-[#F6F4EF] px-3 py-1.5 text-xs font-medium text-[#18181B] transition-colors hover:border-[#18181B]/45 hover:bg-[#EBE6DC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FDFCF9] sm:min-h-[34px]"
          >
            {isCopied ? (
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
            {sbarSections.map((item, idx) => (
              <div
                key={`${item.code}-${idx}`}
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
  );
}
