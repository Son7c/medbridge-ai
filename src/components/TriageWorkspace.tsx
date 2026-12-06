"use client";

import { useEffect, useRef, useState } from "react";
import { AlertCircle, ShieldCheck, Stethoscope } from "lucide-react";
import {
  type DemoScenario,
  TriageInputPanel,
  type UploadedAttachment,
} from "@/components/TriageInputPanel";
import { TriageResultDashboard } from "@/components/TriageResultDashboard";
import {
  compressImageAttachment,
  fileToBase64,
  isCompressibleImageMimeType,
} from "@/lib/imageCompression";
import {
  ALLOWED_ATTACHMENT_MIME_TYPES,
  type AttachmentMimeType,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS,
  type TriageRequest,
  VerifiedTriageResponseSchema,
  type VerifiedTriageResponse,
} from "@/schemas/triage";

interface ApiErrorShape {
  readonly error?: {
    readonly code?: string;
    readonly message?: string;
  };
}

function parseCommaList(raw: string): string[] | undefined {
  const items = raw
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
  return items.length > 0 ? items : undefined;
}

function isAllowedMimeType(mimeType: string): mimeType is AttachmentMimeType {
  return (ALLOWED_ATTACHMENT_MIME_TYPES as readonly string[]).includes(
    mimeType
  );
}

function createAttachmentId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `att-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function TriageWorkspace() {
  const [rawInput, setRawInput] = useState("");
  const [ageInput, setAgeInput] = useState("");
  const [allergiesInput, setAllergiesInput] = useState("");
  const [medicationsInput, setMedicationsInput] = useState("");
  const [attachments, setAttachments] = useState<UploadedAttachment[]>([]);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [isProcessingFiles, setIsProcessingFiles] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [result, setResult] = useState<VerifiedTriageResponse | null>(null);
  const [cacheStatus, setCacheStatus] = useState<"HIT" | "MISS" | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const handleAddAttachments = async (fileList: FileList | File[]) => {
    setAttachmentError(null);
    const incomingFiles = Array.from(fileList);
    if (incomingFiles.length === 0) {
      return;
    }

    const availableSlots = MAX_ATTACHMENTS - attachments.length;
    if (availableSlots <= 0) {
      setAttachmentError(
        `Maximum ${MAX_ATTACHMENTS} attachments allowed. Remove a file before adding another.`
      );
      return;
    }

    const filesToProcess = incomingFiles.slice(0, availableSlots);
    if (incomingFiles.length > availableSlots) {
      setAttachmentError(
        `Only ${availableSlots} more file(s) could be added (maximum ${MAX_ATTACHMENTS}).`
      );
    }

    setIsProcessingFiles(true);
    const processed: UploadedAttachment[] = [];

    try {
      for (const file of filesToProcess) {
        if (!isAllowedMimeType(file.type)) {
          setAttachmentError(
            `Unsupported file type "${file.type || file.name}". Allowed: JPEG, PNG, WebP, WebM, MP3, PDF.`
          );
          continue;
        }

        if (isCompressibleImageMimeType(file.type)) {
          const compressed = await compressImageAttachment(file);
          if (compressed.compressedBytes > MAX_ATTACHMENT_BYTES) {
            setAttachmentError(
              `"${file.name}" still exceeds the 4 MB limit after compression. Choose a smaller image.`
            );
            continue;
          }
          processed.push({
            id: createAttachmentId(),
            mimeType: compressed.mimeType,
            base64Data: compressed.base64Data,
            fileName: compressed.fileName,
            sizeBytes: compressed.compressedBytes,
          });
        } else {
          if (file.size > MAX_ATTACHMENT_BYTES) {
            setAttachmentError(
              `"${file.name}" exceeds the 4 MB maximum file size.`
            );
            continue;
          }
          const base64Data = await fileToBase64(file);
          processed.push({
            id: createAttachmentId(),
            mimeType: file.type,
            base64Data,
            fileName: file.name,
            sizeBytes: file.size,
          });
        }
      }

      if (processed.length > 0) {
        setAttachments((prev) =>
          [...prev, ...processed].slice(0, MAX_ATTACHMENTS)
        );
      }
    } catch {
      setAttachmentError(
        "Unable to read one of the selected files. Please verify the file and retry."
      );
    } finally {
      setIsProcessingFiles(false);
    }
  };

  const handleRemoveAttachment = (id: string) => {
    setAttachments((prev) => prev.filter((item) => item.id !== id));
    setAttachmentError(null);
  };

  const handleApplyDemo = (scenario: DemoScenario) => {
    setRawInput(scenario.rawInput);
    setAgeInput(scenario.age);
    setAllergiesInput(scenario.allergies);
    setMedicationsInput(scenario.medications);
    setAttachments([]);
    setAttachmentError(null);
    setErrorMessage(null);
  };

  const handleReset = () => {
    abortControllerRef.current?.abort();
    setRawInput("");
    setAgeInput("");
    setAllergiesInput("");
    setMedicationsInput("");
    setAttachments([]);
    setAttachmentError(null);
    setErrorMessage(null);
    setResult(null);
    setCacheStatus(null);
    setIsSubmitting(false);
  };

  const handleCancel = () => {
    abortControllerRef.current?.abort();
    setIsSubmitting(false);
    setErrorMessage("Clinical analysis cancelled.");
  };

  const handleSubmit = async () => {
    setErrorMessage(null);

    const parsedAge = ageInput.trim() ? Number(ageInput.trim()) : undefined;
    if (
      parsedAge !== undefined &&
      (!Number.isFinite(parsedAge) || parsedAge < 0 || parsedAge > 130)
    ) {
      setErrorMessage("Patient age must be a number between 0 and 130.");
      return;
    }

    const knownAllergies = parseCommaList(allergiesInput);
    const currentMedications = parseCommaList(medicationsInput);
    const hasPatientContext =
      parsedAge !== undefined ||
      knownAllergies !== undefined ||
      currentMedications !== undefined;

    const payload: TriageRequest = {
      rawInput: rawInput.trim(),
      ...(attachments.length > 0
        ? {
            attachments: attachments.map((item) => ({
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

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    setIsSubmitting(true);

    try {
      const response = await fetch("/api/triage", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (!response.ok) {
        let errorBody: ApiErrorShape | null = null;
        try {
          errorBody = (await response.json()) as ApiErrorShape;
        } catch {
          errorBody = null;
        }

        if (response.status === 429) {
          const retryAfter = response.headers.get("Retry-After");
          setErrorMessage(
            retryAfter
              ? `Rate limit exceeded. Please wait ${retryAfter} seconds before retrying.`
              : "Rate limit exceeded. Please wait briefly before retrying."
          );
          return;
        }

        if (response.status === 504) {
          setErrorMessage(
            errorBody?.error?.message ??
              "Clinical analysis timed out. Please retry or call 108 / 112 if this is an emergency."
          );
          return;
        }

        if (response.status === 502) {
          setErrorMessage(
            errorBody?.error?.message ??
              "Clinical AI service returned an invalid response. Please try again."
          );
          return;
        }

        setErrorMessage(
          errorBody?.error?.message ??
            "Unable to process triage request. Check your input and retry."
        );
        return;
      }

      const rawResponse: unknown = await response.json();
      const validated = VerifiedTriageResponseSchema.safeParse(rawResponse);
      if (!validated.success) {
        setErrorMessage(
          "Received an unexpected triage response format from the server."
        );
        return;
      }

      const headerCache = response.headers.get("X-Cache");
      setCacheStatus(
        headerCache === "HIT" || headerCache === "MISS" ? headerCache : null
      );
      setResult(validated.data);
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        return;
      }
      setErrorMessage(
        "Network error while contacting the triage verification service. Please retry."
      );
    } finally {
      if (abortControllerRef.current === controller) {
        setIsSubmitting(false);
      }
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
      <div className="lg:col-span-5 print:hidden">
        <TriageInputPanel
          rawInput={rawInput}
          onRawInputChange={setRawInput}
          ageInput={ageInput}
          onAgeInputChange={setAgeInput}
          allergiesInput={allergiesInput}
          onAllergiesInputChange={setAllergiesInput}
          medicationsInput={medicationsInput}
          onMedicationsInputChange={setMedicationsInput}
          attachments={attachments}
          onAddAttachments={handleAddAttachments}
          onRemoveAttachment={handleRemoveAttachment}
          attachmentError={attachmentError}
          isProcessingFiles={isProcessingFiles}
          isSubmitting={isSubmitting}
          onSubmit={() => void handleSubmit()}
          onCancel={handleCancel}
          onReset={handleReset}
          onApplyDemo={handleApplyDemo}
        />
      </div>

      <div className="space-y-5 lg:col-span-7">
        {errorMessage && (
          <div
            role="alert"
            aria-live="assertive"
            className="flex items-start gap-3 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3.5 text-sm text-rose-950 shadow-xs"
          >
            <AlertCircle
              className="mt-0.5 h-5 w-5 shrink-0 text-rose-800"
              aria-hidden="true"
            />
            <div>
              <p className="font-semibold">Triage Request Notice</p>
              <p className="mt-0.5 text-rose-900">{errorMessage}</p>
            </div>
          </div>
        )}

        {isSubmitting && (
          <div
            role="status"
            aria-live="polite"
            aria-label="Analyzing clinical case"
            className="space-y-4 rounded-xl border border-slate-200 bg-white/95 p-6 shadow-sm"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-900">
                Extracting clinical structure and running deterministic safety
                checks…
              </span>
              <span className="font-mono text-xs text-slate-600">
                ESI + SBAR
              </span>
            </div>
            <div className="space-y-3 motion-safe:animate-pulse">
              <div className="h-20 rounded-lg bg-slate-200/80" />
              <div className="h-28 rounded-lg bg-slate-100" />
              <div className="h-24 rounded-lg bg-slate-100" />
            </div>
          </div>
        )}

        {!isSubmitting && result && (
          <TriageResultDashboard result={result} cacheStatus={cacheStatus} />
        )}

        {!isSubmitting && !result && (
          <section
            aria-labelledby="ready-heading"
            className="rounded-xl border border-slate-200/90 bg-white/95 p-6 shadow-sm"
          >
            <div className="flex items-start gap-3">
              <div className="rounded-lg border border-teal-200 bg-teal-50 p-2.5 text-teal-800">
                <Stethoscope className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h2
                  id="ready-heading"
                  className="text-lg font-semibold text-slate-900"
                >
                  Awaiting Clinical Input
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-slate-600">
                  Select one of the demo scenarios or enter messy clinical
                  notes, voice dictation, or prescription attachments on the left
                  to generate a verified triage brief.
                </p>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-3 border-t border-slate-200/80 pt-5 sm:grid-cols-3">
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-800">
                  1. ESI Acuity (1–5)
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Structured Emergency Severity Index scoring with prioritized
                  first-aid steps.
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
                <h3 className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-slate-800">
                  <ShieldCheck
                    className="h-3.5 w-3.5 text-teal-800"
                    aria-hidden="true"
                  />
                  2. Deterministic Guardrails
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Rule-based red-flag escalation to ESI 1 and drug-class allergy
                  cross-checking.
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-800">
                  3. Dispatch &amp; SBAR
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Ready-to-read 108/112 emergency script and printable hospital
                  handoff JSON.
                </p>
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
