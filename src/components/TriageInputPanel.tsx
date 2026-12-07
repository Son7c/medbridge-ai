"use client";

import { type RefObject, useRef, useState } from "react";
import { Loader2, RotateCcw, Send } from "lucide-react";
import { AttachmentDropzone } from "@/components/AttachmentDropzone";
import { PatientContextFields } from "@/components/PatientContextFields";
import { PatientNarrativeField } from "@/components/PatientNarrativeField";
import { DEMO_SCENARIOS, type DemoScenario, type UploadedAttachment } from "@/data/triageConstants";
import { MIN_RAW_INPUT_LENGTH } from "@/schemas/triage";

function hasAnyDraftContent(fields: {
  readonly trimmedLength: number;
  readonly ageInput: string;
  readonly allergiesInput: string;
  readonly medicationsInput: string;
  readonly attachmentCount: number;
}): boolean {
  return (
    fields.trimmedLength > 0 ||
    fields.ageInput.trim().length > 0 ||
    fields.allergiesInput.trim().length > 0 ||
    fields.medicationsInput.trim().length > 0 ||
    fields.attachmentCount > 0
  );
}

export interface TriageInputPanelProps {
  readonly rawInput: string;
  readonly onRawInputChange: (value: string) => void;
  readonly ageInput: string;
  readonly onAgeInputChange: (value: string) => void;
  readonly ageError: string | null;
  readonly allergiesInput: string;
  readonly onAllergiesInputChange: (value: string) => void;
  readonly medicationsInput: string;
  readonly onMedicationsInputChange: (value: string) => void;
  readonly attachments: readonly UploadedAttachment[];
  readonly onAddAttachments: (files: FileList | File[]) => Promise<void>;
  readonly onRemoveAttachment: (id: string) => void;
  readonly attachmentError: string | null;
  readonly isProcessingFiles: boolean;
  readonly isSubmitting: boolean;
  readonly canUndoClear: boolean;
  readonly onUndoClear: () => void;
  readonly onSubmit: () => void;
  readonly onCancel: () => void;
  readonly onReset: () => void;
  readonly onApplyDemo: (scenario: DemoScenario) => void;
  readonly narrativeTextareaRef?: RefObject<HTMLTextAreaElement | null>;
}

export function TriageInputPanel({
  rawInput,
  onRawInputChange,
  ageInput,
  onAgeInputChange,
  ageError,
  allergiesInput,
  onAllergiesInputChange,
  medicationsInput,
  onMedicationsInputChange,
  attachments,
  onAddAttachments,
  onRemoveAttachment,
  attachmentError,
  isProcessingFiles,
  isSubmitting,
  canUndoClear,
  onUndoClear,
  onSubmit,
  onCancel,
  onReset,
  onApplyDemo,
  narrativeTextareaRef,
}: TriageInputPanelProps) {
  const fallbackNarrativeRef = useRef<HTMLTextAreaElement | null>(null);
  const narrativeRef = narrativeTextareaRef ?? fallbackNarrativeRef;
  const ageInputRef = useRef<HTMLInputElement | null>(null);
  const [narrativeValidationError, setNarrativeValidationError] = useState<string | null>(null);

  const trimmedLength = rawInput.trim().length;
  const remainingNeeded = Math.max(0, MIN_RAW_INPUT_LENGTH - trimmedLength);
  const hasClinicalInput = remainingNeeded === 0 || attachments.length > 0;
  const activeNarrativeError = hasClinicalInput ? null : narrativeValidationError;
  const canSubmit = hasClinicalInput && !isSubmitting && !isProcessingFiles;

  const attemptSubmit = () => {
    if (isSubmitting || isProcessingFiles) return;
    if (!hasClinicalInput) {
      setNarrativeValidationError(
        `Enter at least ${MIN_RAW_INPUT_LENGTH} characters of clinical notes or attach a clinical file before running triage.`
      );
      narrativeRef.current?.focus();
      return;
    }
    if (ageError) {
      ageInputRef.current?.focus();
      return;
    }
    setNarrativeValidationError(null);
    onSubmit();
  };

  const hasDraftContent = hasAnyDraftContent({
    trimmedLength,
    ageInput,
    allergiesInput,
    medicationsInput,
    attachmentCount: attachments.length,
  });

  return (
    <section
      aria-labelledby="intake-heading"
      className="rounded-lg border border-[#D6D1C7] bg-[#FDFCF9] p-5 sm:p-6"
    >
      <div className="flex items-start justify-between gap-3 border-b border-[#D6D1C7] pb-4">
        <div className="min-w-0 flex-1">
          <h2
            id="intake-heading"
            className="font-display text-2xl font-medium tracking-[-0.02em] text-[#18181B]"
          >
            Clinical Intake
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-[#52525B]">
            Enter unstructured symptoms, dictate notes, or attach prescriptions and discharge
            documents.
          </p>
        </div>
        <button
          type="button"
          onClick={onReset}
          disabled={isSubmitting || !hasDraftContent}
          className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-md border border-[#D6D1C7] bg-[#F6F4EF] px-3 py-1.5 text-xs font-medium text-[#18181B] transition-colors hover:border-[#18181B]/40 hover:bg-[#EBE6DC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FDFCF9] disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-[34px]"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          Clear Form
        </button>
      </div>

      {canUndoClear && (
        <div
          role="status"
          aria-live="polite"
          className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#D6D1C7] bg-[#F6F4EF] px-3.5 py-2.5 text-xs text-[#18181B]"
        >
          <span>Clinical intake form cleared.</span>
          <button
            type="button"
            onClick={onUndoClear}
            className="inline-flex min-h-[32px] items-center rounded border border-[#0F766E]/40 bg-[#FDFCF9] px-2.5 py-1 font-semibold text-[#0F766E] transition-colors hover:bg-[#F0FDFA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
          >
            Undo Clear
          </button>
        </div>
      )}

      <div className="mt-4 border-b border-[#D6D1C7] pb-4">
        <h3 className="text-xs font-semibold uppercase tracking-[0.06em] text-[#52525B]">
          Sample Clinical Cases (1-Click Load)
        </h3>
        <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
          {DEMO_SCENARIOS.map((scenario) => (
            <button
              key={scenario.id}
              type="button"
              onClick={() => onApplyDemo(scenario)}
              disabled={isSubmitting}
              className="group flex min-h-[44px] flex-col items-start justify-center rounded-md border border-[#D6D1C7] bg-[#F6F4EF]/80 px-3 py-2 text-left transition-colors hover:border-[#0F766E] hover:bg-[#F0FDFA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FDFCF9] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span className="text-xs font-semibold leading-snug text-[#18181B] group-hover:text-[#0F766E]">
                {scenario.title}
              </span>
              <span className="mt-0.5 text-[11px] leading-snug text-[#52525B]">
                {scenario.summary}
              </span>
            </button>
          ))}
        </div>
      </div>

      <form
        className="mt-5 space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          attemptSubmit();
        }}
        noValidate
      >
        <PatientNarrativeField
          rawInput={rawInput}
          onRawInputChange={onRawInputChange}
          hasAttachments={attachments.length > 0}
          hasClinicalInput={hasClinicalInput}
          remainingNeeded={remainingNeeded}
          activeNarrativeError={activeNarrativeError}
          onClearNarrativeError={() => setNarrativeValidationError(null)}
          onCtrlEnterSubmit={attemptSubmit}
          isSubmitting={isSubmitting}
          narrativeRef={narrativeRef}
        />

        <PatientContextFields
          ageInput={ageInput}
          onAgeInputChange={onAgeInputChange}
          ageError={ageError}
          ageInputRef={ageInputRef}
          allergiesInput={allergiesInput}
          onAllergiesInputChange={onAllergiesInputChange}
          medicationsInput={medicationsInput}
          onMedicationsInputChange={onMedicationsInputChange}
          isSubmitting={isSubmitting}
        />

        <AttachmentDropzone
          attachments={attachments}
          onAddAttachments={onAddAttachments}
          onRemoveAttachment={onRemoveAttachment}
          attachmentError={attachmentError}
          isProcessingFiles={isProcessingFiles}
          isSubmitting={isSubmitting}
        />

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#D6D1C7] pt-4">
          <span className="hidden font-mono text-[11px] text-[#52525B] sm:inline">
            Shortcut: Ctrl/Cmd + Enter
          </span>
          <div className="flex w-full flex-wrap items-center justify-end gap-2.5 sm:w-auto">
            {isSubmitting && (
              <button
                type="button"
                onClick={onCancel}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-[#D6D1C7] bg-[#F6F4EF] px-4 py-2 text-sm font-medium text-[#18181B] transition-colors hover:bg-[#EBE6DC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FDFCF9]"
              >
                Cancel Analysis
              </button>
            )}
            <button
              type="submit"
              aria-disabled={!canSubmit}
              className={`inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md px-5 py-2.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FDFCF9] sm:w-auto ${
                canSubmit
                  ? "bg-[#0F766E] text-[#FDFCF9] hover:bg-[#115E59]"
                  : "border border-[#D6D1C7] bg-[#EAE6DC] text-[#52525B] hover:bg-[#E1DCD0]"
              }`}
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 motion-safe:animate-spin" aria-hidden="true" />
                  Analyzing Clinical Input…
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" aria-hidden="true" />
                  Run Triage Verification
                </>
              )}
            </button>
          </div>
        </div>
      </form>
    </section>
  );
}
