"use client";

import { useEffect, useRef, useState } from "react";
import { AlertCircle } from "lucide-react";
import { ProcessingStatusCard } from "@/components/ProcessingStatusCard";
import { TriageInputPanel } from "@/components/TriageInputPanel";
import { TriageReadinessCard } from "@/components/TriageReadinessCard";
import { TriageResultDashboard } from "@/components/TriageResultDashboard";
import type { DemoScenario, UploadedAttachment } from "@/data/triageConstants";
import { type DraftSnapshot, EMPTY_DRAFT, useIntakeDraft } from "@/hooks/useIntakeDraft";
import { processAttachmentFiles } from "@/lib/attachmentProcessing";
import { submitTriageRequest } from "@/lib/triageApiClient";
import type { TriageRequest, VerifiedTriageResponse } from "@/schemas/triage";

function parseCommaList(raw: string): string[] | undefined {
  const items = raw
    .split(",")
    .map((e) => e.trim())
    .filter((e) => e.length > 0);
  return items.length > 0 ? items : undefined;
}

function scrollElementIntoView(element: HTMLElement | null, mobileOnly = false): void {
  if (typeof window === "undefined") return;
  if (mobileOnly && window.innerWidth >= 1024) return;
  if (!element || typeof element.scrollIntoView !== "function") return;
  const prefersReducedMotion =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  element.scrollIntoView({ behavior: prefersReducedMotion ? "auto" : "smooth", block: "start" });
}

function buildTriagePayload(params: {
  readonly rawInput: string;
  readonly ageInput: string;
  readonly allergiesInput: string;
  readonly medicationsInput: string;
  readonly attachments: readonly UploadedAttachment[];
}): TriageRequest {
  const parsedAge = params.ageInput.trim() ? Number(params.ageInput.trim()) : undefined;
  const knownAllergies = parseCommaList(params.allergiesInput);
  const currentMedications = parseCommaList(params.medicationsInput);
  const hasPatientContext =
    parsedAge !== undefined || knownAllergies !== undefined || currentMedications !== undefined;

  return {
    rawInput: params.rawInput.trim(),
    ...(params.attachments.length > 0
      ? {
          attachments: params.attachments.map((item) => ({
            mimeType: item.mimeType,
            base64Data: item.base64Data,
            ...(item.fileName ? { fileName: item.fileName } : {}),
          })),
        }
      : {}),
    ...(hasPatientContext
      ? {
          patientContext: {
            ...(parsedAge !== undefined ? { age: parsedAge } : {}),
            ...(knownAllergies ? { knownAllergies } : {}),
            ...(currentMedications ? { currentMedications } : {}),
          },
        }
      : {}),
  };
}

interface ClearedUndoState {
  readonly draft: DraftSnapshot;
  readonly attachments: readonly UploadedAttachment[];
}

export function TriageWorkspace() {
  const { draft, setDraftSnapshot, ageError } = useIntakeDraft();
  const { rawInput, ageInput, allergiesInput, medicationsInput } = draft;

  const [attachments, setAttachments] = useState<UploadedAttachment[]>([]);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [isProcessingFiles, setIsProcessingFiles] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [clearedUndoState, setClearedUndoState] = useState<ClearedUndoState | null>(null);
  const [result, setResult] = useState<VerifiedTriageResponse | null>(null);
  const [cacheStatus, setCacheStatus] = useState<"HIT" | "MISS" | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const intakeColumnRef = useRef<HTMLDivElement | null>(null);
  const resultsColumnRef = useRef<HTMLDivElement | null>(null);
  const narrativeTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const undoTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isSubmitting) return;
    const startedAt = Date.now();
    const interval = window.setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);
    return () => window.clearInterval(interval);
  }, [isSubmitting]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current);
    };
  }, []);

  const handleAddAttachments = async (fileList: FileList | File[]) => {
    const incomingFiles = Array.from(fileList);
    if (incomingFiles.length === 0) return;
    setAttachmentError(null);
    setIsProcessingFiles(true);
    try {
      const { added, error } = await processAttachmentFiles(incomingFiles, attachments.length);
      if (error) setAttachmentError(error);
      if (added.length > 0) {
        setAttachments((prev) => [...prev, ...added]);
        setClearedUndoState(null);
      }
    } catch {
      setAttachmentError(
        "Unable to read one of the selected files. Please verify the file and retry."
      );
    } finally {
      setIsProcessingFiles(false);
    }
  };

  const handleApplyDemo = (scenario: DemoScenario) => {
    abortControllerRef.current?.abort();
    setIsSubmitting(false);
    setElapsedSeconds(0);
    setDraftSnapshot({
      rawInput: scenario.rawInput,
      ageInput: scenario.age,
      allergiesInput: scenario.allergies,
      medicationsInput: scenario.medications,
    });
    setAttachments([]);
    setAttachmentError(null);
    setErrorMessage(null);
    setStatusNotice(null);
    setClearedUndoState(null);
    setResult(null);
    setCacheStatus(null);
  };

  const handleReset = () => {
    abortControllerRef.current?.abort();
    if (
      rawInput.trim() ||
      ageInput.trim() ||
      allergiesInput.trim() ||
      medicationsInput.trim() ||
      attachments.length > 0
    ) {
      setClearedUndoState({
        draft: { rawInput, ageInput, allergiesInput, medicationsInput },
        attachments: [...attachments],
      });
      if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = window.setTimeout(() => setClearedUndoState(null), 8000);
    }
    setDraftSnapshot(EMPTY_DRAFT);
    setAttachments([]);
    setAttachmentError(null);
    setErrorMessage(null);
    setStatusNotice(null);
    setResult(null);
    setCacheStatus(null);
    setIsSubmitting(false);
    setElapsedSeconds(0);
  };

  const handleUndoClear = () => {
    if (!clearedUndoState) return;
    setDraftSnapshot(clearedUndoState.draft);
    setAttachments([...clearedUndoState.attachments]);
    setClearedUndoState(null);
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
  };

  const handleCancel = () => {
    abortControllerRef.current?.abort();
    setIsSubmitting(false);
    setElapsedSeconds(0);
    setErrorMessage(null);
    setStatusNotice("Clinical analysis cancelled. Your intake notes are preserved.");
  };

  const handleSubmit = async () => {
    setErrorMessage(null);
    setStatusNotice(null);
    setClearedUndoState(null);
    if (ageError) return;

    const payload = buildTriagePayload({
      rawInput,
      ageInput,
      allergiesInput,
      medicationsInput,
      attachments,
    });

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    setElapsedSeconds(0);
    setResult(null);
    setCacheStatus(null);
    setIsSubmitting(true);
    scrollElementIntoView(resultsColumnRef.current, true);

    const outcome = await submitTriageRequest(payload, controller.signal);
    if (abortControllerRef.current === controller) setIsSubmitting(false);

    if (!outcome.ok) {
      if (!outcome.aborted && outcome.errorMessage) {
        setErrorMessage(outcome.errorMessage);
        scrollElementIntoView(resultsColumnRef.current, true);
      }
      return;
    }

    setCacheStatus(outcome.cacheStatus);
    setResult(outcome.data);
    scrollElementIntoView(resultsColumnRef.current, true);
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start lg:gap-7">
      <div ref={intakeColumnRef} className="lg:col-span-5 print:hidden">
        <TriageInputPanel
          rawInput={rawInput}
          onRawInputChange={(value) => {
            setDraftSnapshot({ ...draft, rawInput: value });
            setClearedUndoState(null);
          }}
          ageInput={ageInput}
          onAgeInputChange={(v) => {
            setDraftSnapshot({ ...draft, ageInput: v });
            setClearedUndoState(null);
          }}
          ageError={ageError}
          allergiesInput={allergiesInput}
          onAllergiesInputChange={(v) => {
            setDraftSnapshot({ ...draft, allergiesInput: v });
            setClearedUndoState(null);
          }}
          medicationsInput={medicationsInput}
          onMedicationsInputChange={(v) => {
            setDraftSnapshot({ ...draft, medicationsInput: v });
            setClearedUndoState(null);
          }}
          attachments={attachments}
          onAddAttachments={handleAddAttachments}
          onRemoveAttachment={(id) => {
            setAttachments((prev) => prev.filter((item) => item.id !== id));
            setAttachmentError(null);
            setClearedUndoState(null);
          }}
          attachmentError={attachmentError}
          isProcessingFiles={isProcessingFiles}
          isSubmitting={isSubmitting}
          canUndoClear={clearedUndoState !== null}
          onUndoClear={handleUndoClear}
          onSubmit={() => void handleSubmit()}
          onCancel={handleCancel}
          onReset={handleReset}
          onApplyDemo={handleApplyDemo}
          narrativeTextareaRef={narrativeTextareaRef}
        />
      </div>

      <div ref={resultsColumnRef} className="space-y-5 lg:col-span-7">
        {statusNotice && (
          <div
            role="status"
            aria-live="polite"
            className="rounded-lg border border-[#D6D1C7] bg-[#FDFCF9] px-4 py-3 text-sm text-[#18181B]"
          >
            {statusNotice}
          </div>
        )}
        {errorMessage && (
          <div
            role="alert"
            aria-live="assertive"
            className="flex items-start gap-3 rounded-lg border border-[#991B1B]/45 bg-[#FEF2F2] px-4 py-3.5 text-sm text-[#7F1D1D]"
          >
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#991B1B]" aria-hidden="true" />
            <div>
              <p className="font-semibold text-[#7F1D1D]">Triage Request Notice</p>
              <p className="mt-0.5 text-[#991B1B]">{errorMessage}</p>
            </div>
          </div>
        )}
        {isSubmitting && (
          <ProcessingStatusCard elapsedSeconds={elapsedSeconds} onCancel={handleCancel} />
        )}
        {!isSubmitting && result && (
          <TriageResultDashboard
            result={result}
            cacheStatus={cacheStatus}
            onEditInputs={() => {
              scrollElementIntoView(intakeColumnRef.current, false);
              narrativeTextareaRef.current?.focus({ preventScroll: true });
            }}
            onReset={handleReset}
          />
        )}
        {!isSubmitting && !result && <TriageReadinessCard />}
      </div>
    </div>
  );
}
