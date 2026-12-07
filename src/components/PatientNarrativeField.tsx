"use client";

import { type RefObject, useId } from "react";
import { Mic, MicOff } from "lucide-react";
import { type DictationLanguage, useVoiceDictation } from "@/hooks/useVoiceDictation";
import { MAX_RAW_INPUT_LENGTH, MIN_RAW_INPUT_LENGTH } from "@/schemas/triage";

export interface PatientNarrativeFieldProps {
  readonly rawInput: string;
  readonly onRawInputChange: (value: string) => void;
  readonly hasAttachments: boolean;
  readonly hasClinicalInput: boolean;
  readonly remainingNeeded: number;
  readonly activeNarrativeError: string | null;
  readonly onClearNarrativeError: () => void;
  readonly onCtrlEnterSubmit: () => void;
  readonly isSubmitting: boolean;
  readonly narrativeRef: RefObject<HTMLTextAreaElement | null>;
}

export function PatientNarrativeField({
  rawInput,
  onRawInputChange,
  hasAttachments,
  hasClinicalInput,
  remainingNeeded,
  activeNarrativeError,
  onClearNarrativeError,
  onCtrlEnterSubmit,
  isSubmitting,
  narrativeRef,
}: PatientNarrativeFieldProps) {
  const narrativeId = useId();
  const narrativeHintId = useId();
  const narrativeErrorId = useId();
  const speechLangId = useId();

  const { isListening, speechLang, setSpeechLang, speechStatus, toggleVoiceInput } =
    useVoiceDictation(rawInput, (next) => {
      onRawInputChange(next);
      onClearNarrativeError();
    });

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <label htmlFor={narrativeId} className="text-sm font-semibold text-[#18181B]">
            Patient Narrative
          </label>
          <span className="rounded border border-[#D6D1C7] bg-[#F6F4EF] px-1.5 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wide text-[#52525B]">
            {hasAttachments ? "Optional" : "Required"}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <label htmlFor={speechLangId} className="sr-only">
            Dictation language
          </label>
          <select
            id={speechLangId}
            value={speechLang}
            onChange={(e) => setSpeechLang(e.target.value as DictationLanguage)}
            disabled={isSubmitting || isListening}
            className="min-h-[40px] rounded-md border border-[#D6D1C7] bg-[#F6F4EF] px-2 py-1 font-mono text-[11px] font-medium text-[#18181B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] disabled:opacity-50 sm:min-h-[34px]"
          >
            <option value="en-IN">en-IN</option>
            <option value="hi-IN">hi-IN (Hindi)</option>
            <option value="en-US">en-US</option>
          </select>
          <button
            type="button"
            onClick={toggleVoiceInput}
            aria-pressed={isListening}
            disabled={isSubmitting}
            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FDFCF9] disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-[34px] ${
              isListening
                ? "border-[#991B1B]/50 bg-[#FEF2F2] text-[#7F1D1D] hover:bg-[#FEE2E2]"
                : "border-[#D6D1C7] bg-[#F6F4EF] text-[#18181B] hover:border-[#18181B]/40 hover:bg-[#EBE6DC]"
            }`}
          >
            {isListening ? (
              <>
                <span
                  className="h-2 w-2 rounded-full bg-[#991B1B] motion-safe:animate-pulse"
                  aria-hidden="true"
                />
                <MicOff className="h-3.5 w-3.5" aria-hidden="true" />
                Stop Dictation
              </>
            ) : (
              <>
                <Mic className="h-3.5 w-3.5 text-[#0F766E]" aria-hidden="true" />
                Voice Input
              </>
            )}
          </button>
        </div>
      </div>

      <textarea
        ref={narrativeRef}
        id={narrativeId}
        name="rawInput"
        rows={5}
        value={rawInput}
        maxLength={MAX_RAW_INPUT_LENGTH}
        onChange={(e) => {
          onRawInputChange(e.target.value);
          if (e.target.value.trim().length >= MIN_RAW_INPUT_LENGTH) onClearNarrativeError();
        }}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
            e.preventDefault();
            onCtrlEnterSubmit();
          }
        }}
        aria-invalid={Boolean(activeNarrativeError)}
        aria-describedby={
          activeNarrativeError ? `${narrativeErrorId} ${narrativeHintId}` : narrativeHintId
        }
        placeholder="Describe chief complaint, onset, vitals (e.g. SpO2, BP), medications, or paste discharge text…"
        autoComplete="off"
        required={!hasAttachments}
        className="mt-2 block w-full rounded-md border border-[#D6D1C7] bg-[#F6F4EF]/75 px-3.5 py-2.5 text-sm leading-relaxed text-[#18181B] placeholder:text-[#52525B] focus-visible:border-[#0F766E] focus-visible:bg-[#FDFCF9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]/25"
      />

      <div
        id={narrativeHintId}
        className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs"
      >
        <span className={hasClinicalInput ? "font-medium text-[#047857]" : "text-[#52525B]"}>
          {hasClinicalInput
            ? remainingNeeded === 0
              ? "Ready for triage"
              : "Ready for triage (attachment provided)"
            : `Enter at least ${remainingNeeded} more character${remainingNeeded === 1 ? "" : "s"}`}
        </span>
        <span className="font-mono tabular-nums text-[#52525B]">
          {rawInput.length} / {MAX_RAW_INPUT_LENGTH}
        </span>
      </div>

      {activeNarrativeError && (
        <p
          id={narrativeErrorId}
          role="alert"
          className="mt-2 rounded-md border border-[#991B1B]/35 bg-[#FEF2F2] px-3 py-2 text-xs font-medium text-[#7F1D1D]"
        >
          {activeNarrativeError}
        </p>
      )}
      {speechStatus && (
        <p
          role="status"
          aria-live="polite"
          className="mt-2 rounded-md border border-[#D6D1C7] bg-[#F6F4EF] px-3 py-2 text-xs text-[#18181B]"
        >
          {speechStatus}
        </p>
      )}
    </div>
  );
}
