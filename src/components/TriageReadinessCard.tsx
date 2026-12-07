"use client";

import { ShieldCheck, Stethoscope } from "lucide-react";
import { ESI_GUIDE } from "@/data/triageConstants";

export function TriageReadinessCard() {
  return (
    <section
      aria-labelledby="ready-heading"
      className="rounded-lg border border-[#D6D1C7] bg-[#FDFCF9] p-5 sm:p-6"
    >
      <div className="flex items-start gap-3.5 border-b border-[#D6D1C7] pb-4">
        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[#0F766E]/25 bg-[#F0FDFA] text-[#0F766E]">
          <Stethoscope className="h-5 w-5" aria-hidden="true" />
        </span>
        <div>
          <h2
            id="ready-heading"
            className="font-display text-2xl font-medium tracking-[-0.02em] text-[#18181B]"
          >
            Triage &amp; Verification Readiness
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-[#52525B]">
            Enter patient notes or select a sample clinical case to generate ESI
            acuity scoring, safety-verified immediate actions, a 108/112
            dispatch script, and an SBAR hospital handoff.
          </p>
        </div>
      </div>

      <div className="mt-5 space-y-5">
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-[0.06em] text-[#52525B]">
            What to Include for Accurate Triage
          </h3>
          <ul className="mt-2.5 grid grid-cols-1 gap-3 text-xs text-[#18181B] sm:grid-cols-2">
            <li className="border-l-2 border-[#D6D1C7] py-0.5 pl-3">
              <span className="font-semibold">Symptoms &amp; Onset:</span>{" "}
              <span className="text-[#52525B]">
                Chest pain, radiation, breathing difficulty, speech or facial
                changes, and onset duration.
              </span>
            </li>
            <li className="border-l-2 border-[#D6D1C7] py-0.5 pl-3">
              <span className="font-semibold">Vitals &amp; Allergies:</span>{" "}
              <span className="text-[#52525B]">
                SpO2 %, blood pressure, heart rate, known drug allergies, and
                current patient medications.
              </span>
            </li>
          </ul>
        </div>

        <div className="border-t border-[#D6D1C7] pt-4">
          <h3 className="text-xs font-semibold uppercase tracking-[0.06em] text-[#52525B]">
            Emergency Severity Index (ESI 1–5) Reference
          </h3>
          <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-5">
            {ESI_GUIDE.map((item) => (
              <div
                key={item.level}
                className={`rounded-md border px-2.5 py-2 ${item.tone}`}
              >
                <div className="font-mono text-xs font-semibold">
                  {item.level}
                </div>
                <div className="mt-0.5 text-xs font-medium">{item.label}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex items-start gap-2.5 border-t border-[#D6D1C7] pt-4 text-xs text-[#18181B]">
          <ShieldCheck
            className="mt-0.5 h-4 w-4 shrink-0 text-[#047857]"
            aria-hidden="true"
          />
          <p className="leading-relaxed">
            <span className="font-semibold text-[#064E3B]">
              Deterministic Safety Layer:
            </span>{" "}
            <span className="text-[#52525B]">
              Every AI extraction is audited by rule-based red-flag ESI Level 1
              escalation and drug-class allergy cross-checks before display.
            </span>
          </p>
        </div>
      </div>
    </section>
  );
}
