"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  AlertCircle,
  Loader2,
  PhoneCall,
  ShieldCheck,
  Stethoscope,
} from "lucide-react";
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

interface DraftSnapshot {
  readonly rawInput: string;
  readonly ageInput: string;
  readonly allergiesInput: string;
  readonly medicationsInput: string;
}

const DRAFT_STORAGE_KEY = "medbridge.intake.draft.v1";

const EMPTY_DRAFT: DraftSnapshot = {
  rawInput: "",
  ageInput: "",
  allergiesInput: "",
  medicationsInput: "",
};

let cachedRawString: string | null = null;
let cachedDraft: DraftSnapshot = EMPTY_DRAFT;
const draftListeners = new Set<() => void>();

function readDraftFromStorage(): DraftSnapshot {
  if (typeof window === "undefined") {
    return EMPTY_DRAFT;
  }
  try {
    const raw = window.sessionStorage.getItem(DRAFT_STORAGE_KEY);
    if (raw === cachedRawString) {
      return cachedDraft;
    }
    cachedRawString = raw;
    if (!raw) {
      cachedDraft = EMPTY_DRAFT;
      return cachedDraft;
    }
    const parsed = JSON.parse(raw) as Partial<DraftSnapshot>;
    cachedDraft = {
      rawInput: typeof parsed.rawInput === "string" ? parsed.rawInput : "",
      ageInput: typeof parsed.ageInput === "string" ? parsed.ageInput : "",
      allergiesInput:
        typeof parsed.allergiesInput === "string" ? parsed.allergiesInput : "",
      medicationsInput:
        typeof parsed.medicationsInput === "string"
          ? parsed.medicationsInput
          : "",
    };
  } catch {
    cachedRawString = null;
    cachedDraft = EMPTY_DRAFT;
  }
  return cachedDraft;
}

function subscribeDraft(listener: () => void): () => void {
  draftListeners.add(listener);
  return () => {
    draftListeners.delete(listener);
  };
}

function getServerDraftSnapshot(): DraftSnapshot {
  return EMPTY_DRAFT;
}

function setDraftSnapshot(next: DraftSnapshot): void {
  cachedDraft = next;
  try {
    const hasAny =
      next.rawInput.length > 0 ||
      next.ageInput.length > 0 ||
      next.allergiesInput.length > 0 ||
      next.medicationsInput.length > 0;
    if (hasAny) {
      const serialized = JSON.stringify(next);
      cachedRawString = serialized;
      window.sessionStorage.setItem(DRAFT_STORAGE_KEY, serialized);
    } else {
      cachedRawString = null;
      window.sessionStorage.removeItem(DRAFT_STORAGE_KEY);
    }
  } catch {
    // Ignore storage restriction errors
  }
  for (const listener of draftListeners) {
    listener();
  }
}

const PROCESSING_STEPS = [
  "Structuring clinical narrative and multimodal attachments",
  "Scoring Emergency Severity Index (ESI 1–5) and immediate actions",
  "Running deterministic red-flag and drug-class allergy cross-checks",
  "Preparing 108 / 112 dispatch script and SBAR hospital handoff",
] as const;

const ESI_GUIDE = [
  { level: "ESI 1", label: "Resuscitation", tone: "border-[#991B1B]/35 bg-[#FEF2F2] text-[#991B1B]" },
  { level: "ESI 2", label: "Emergent", tone: "border-[#C2410C]/35 bg-[#FFF7ED] text-[#9A3412]" },
  { level: "ESI 3", label: "Urgent", tone: "border-[#B45309]/35 bg-[#FFFBEB] text-[#92400E]" },
  { level: "ESI 4", label: "Less Urgent", tone: "border-[#0F766E]/35 bg-[#F0FDFA] text-[#115E59]" },
  { level: "ESI 5", label: "Non-Urgent", tone: "border-[#D6D1C7] bg-[#F6F4EF] text-[#52525B]" },
] as const;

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

function validateAgeString(rawAge: string): string | null {
  const trimmed = rawAge.trim();
  if (!trimmed) {
    return null;
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 130) {
    return "Enter an age between 0 and 130.";
  }
  return null;
}

export function TriageWorkspace() {
  const draft = useSyncExternalStore(
    subscribeDraft,
    readDraftFromStorage,
    getServerDraftSnapshot
  );
  const { rawInput, ageInput, allergiesInput, medicationsInput } = draft;

  const [attachments, setAttachments] = useState<UploadedAttachment[]>([]);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [isProcessingFiles, setIsProcessingFiles] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [clearedSnapshot, setClearedSnapshot] = useState<DraftSnapshot | null>(
    null
  );
  const [result, setResult] = useState<VerifiedTriageResponse | null>(null);
  const [cacheStatus, setCacheStatus] = useState<"HIT" | "MISS" | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const intakeColumnRef = useRef<HTMLDivElement | null>(null);
  const resultsColumnRef = useRef<HTMLDivElement | null>(null);
  const undoTimerRef = useRef<number | null>(null);

  const ageError = validateAgeString(ageInput);

  // Track elapsed analysis seconds while submitting
  useEffect(() => {
    if (!isSubmitting) {
      return;
    }
    const startedAt = Date.now();
    const interval = window.setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);
    return () => window.clearInterval(interval);
  }, [isSubmitting]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      if (undoTimerRef.current !== null) {
        window.clearTimeout(undoTimerRef.current);
      }
    };
  }, []);

  const scrollRegionIntoViewOnMobile = (
    ref: React.RefObject<HTMLDivElement | null>
  ) => {
    if (typeof window === "undefined" || window.innerWidth >= 1024) {
      return;
    }
    const element = ref.current;
    if (!element || typeof element.scrollIntoView !== "function") {
      return;
    }
    const prefersReducedMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    element.scrollIntoView({
      behavior: prefersReducedMotion ? "auto" : "smooth",
      block: "start",
    });
  };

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
    setClearedSnapshot(null);
    setResult(null);
    setCacheStatus(null);
  };

  const handleReset = () => {
    abortControllerRef.current?.abort();
    if (
      rawInput.trim() ||
      ageInput.trim() ||
      allergiesInput.trim() ||
      medicationsInput.trim()
    ) {
      setClearedSnapshot({
        rawInput,
        ageInput,
        allergiesInput,
        medicationsInput,
      });
      if (undoTimerRef.current !== null) {
        window.clearTimeout(undoTimerRef.current);
      }
      undoTimerRef.current = window.setTimeout(() => {
        setClearedSnapshot(null);
      }, 8000);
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
    if (!clearedSnapshot) {
      return;
    }
    setDraftSnapshot(clearedSnapshot);
    setClearedSnapshot(null);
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
    setStatusNotice(
      "Clinical analysis cancelled. Your intake notes are preserved."
    );
  };

  const handleSubmit = async () => {
    setErrorMessage(null);
    setStatusNotice(null);
    setClearedSnapshot(null);

    if (ageError) {
      return;
    }

    const parsedAge = ageInput.trim() ? Number(ageInput.trim()) : undefined;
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
    setElapsedSeconds(0);
    setResult(null);
    setCacheStatus(null);
    setIsSubmitting(true);
    scrollRegionIntoViewOnMobile(resultsColumnRef);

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
          scrollRegionIntoViewOnMobile(resultsColumnRef);
          return;
        }

        if (response.status === 504) {
          setErrorMessage(
            errorBody?.error?.message ??
              "Clinical analysis timed out. Please retry or call 108 / 112 if this is an emergency."
          );
          scrollRegionIntoViewOnMobile(resultsColumnRef);
          return;
        }

        if (response.status === 502) {
          setErrorMessage(
            errorBody?.error?.message ??
              "Clinical AI service returned an invalid response. Please try again."
          );
          scrollRegionIntoViewOnMobile(resultsColumnRef);
          return;
        }

        setErrorMessage(
          errorBody?.error?.message ??
            "Unable to process triage request. Check your input and retry."
        );
        scrollRegionIntoViewOnMobile(resultsColumnRef);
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
      scrollRegionIntoViewOnMobile(resultsColumnRef);
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        return;
      }
      setErrorMessage(
        "Network error while contacting the triage verification service. Please retry."
      );
      scrollRegionIntoViewOnMobile(resultsColumnRef);
    } finally {
      if (abortControllerRef.current === controller) {
        setIsSubmitting(false);
      }
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start lg:gap-7">
      <div ref={intakeColumnRef} className="lg:col-span-5 print:hidden">
        <TriageInputPanel
          rawInput={rawInput}
          onRawInputChange={(value) => {
            setDraftSnapshot({ ...draft, rawInput: value });
            if (clearedSnapshot) setClearedSnapshot(null);
          }}
          ageInput={ageInput}
          onAgeInputChange={(value) =>
            setDraftSnapshot({ ...draft, ageInput: value })
          }
          ageError={ageError}
          allergiesInput={allergiesInput}
          onAllergiesInputChange={(value) =>
            setDraftSnapshot({ ...draft, allergiesInput: value })
          }
          medicationsInput={medicationsInput}
          onMedicationsInputChange={(value) =>
            setDraftSnapshot({ ...draft, medicationsInput: value })
          }
          attachments={attachments}
          onAddAttachments={handleAddAttachments}
          onRemoveAttachment={handleRemoveAttachment}
          attachmentError={attachmentError}
          isProcessingFiles={isProcessingFiles}
          isSubmitting={isSubmitting}
          canUndoClear={clearedSnapshot !== null}
          onUndoClear={handleUndoClear}
          onSubmit={() => void handleSubmit()}
          onCancel={handleCancel}
          onReset={handleReset}
          onApplyDemo={handleApplyDemo}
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
            <AlertCircle
              className="mt-0.5 h-5 w-5 shrink-0 text-[#991B1B]"
              aria-hidden="true"
            />
            <div>
              <p className="font-semibold text-[#7F1D1D]">
                Triage Request Notice
              </p>
              <p className="mt-0.5 text-[#991B1B]">{errorMessage}</p>
            </div>
          </div>
        )}

        {isSubmitting && (
          <div
            role="status"
            aria-live="polite"
            aria-label="Analyzing clinical case"
            className="space-y-4 rounded-lg border border-[#D6D1C7] bg-[#FDFCF9] p-5 sm:p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D6D1C7] pb-3.5">
              <div className="flex items-center gap-2.5">
                <Loader2
                  className="h-5 w-5 animate-spin text-[#0F766E]"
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
                onClick={handleCancel}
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

            <div className="space-y-2.5 pt-1 motion-safe:animate-pulse" aria-hidden="true">
              <div className="h-16 rounded-md border border-[#D6D1C7] bg-[#F1EEE7]" />
              <div className="h-24 rounded-md border border-[#D6D1C7] bg-[#F1EEE7]" />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#991B1B]/30 bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#7F1D1D]">
              <span>
                Life-threatening emergency? Do not wait for structuring — call
                emergency services now.
              </span>
              <div className="flex items-center gap-2">
                <a
                  href="tel:108"
                  className="inline-flex min-h-[34px] items-center gap-1 rounded border border-[#991B1B]/40 bg-[#FDFCF9] px-2.5 py-1 font-mono font-semibold text-[#991B1B] hover:bg-[#FEE2E2]"
                >
                  <PhoneCall className="h-3 w-3" aria-hidden="true" />
                  108
                </a>
                <a
                  href="tel:112"
                  className="inline-flex min-h-[34px] items-center rounded border border-[#991B1B]/40 bg-[#FDFCF9] px-2.5 py-1 font-mono font-semibold text-[#991B1B] hover:bg-[#FEE2E2]"
                >
                  112
                </a>
              </div>
            </div>
          </div>
        )}

        {!isSubmitting && result && (
          <TriageResultDashboard
            result={result}
            cacheStatus={cacheStatus}
            onEditInputs={() => {
              const element = intakeColumnRef.current;
              if (element && typeof element.scrollIntoView === "function") {
                element.scrollIntoView({ behavior: "smooth", block: "start" });
              }
            }}
            onReset={handleReset}
          />
        )}

        {!isSubmitting && !result && (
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
                  Enter patient notes or select a sample clinical case to
                  generate ESI acuity scoring, safety-verified immediate
                  actions, a 108/112 dispatch script, and an SBAR hospital
                  handoff.
                </p>
              </div>
            </div>

            <div className="mt-5 space-y-5">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-[0.06em] text-[#52525B]">
                  What to Include for Accurate Triage
                </h3>
                <ul className="mt-2.5 grid grid-cols-1 gap-3 text-xs text-[#18181B] sm:grid-cols-2">
                  <li className="border-l-2 border-[#D6D1C7] pl-3 py-0.5">
                    <span className="font-semibold">Symptoms &amp; Onset:</span>{" "}
                    <span className="text-[#52525B]">
                      Chest pain, radiation, breathing difficulty, speech or
                      facial changes, and onset duration.
                    </span>
                  </li>
                  <li className="border-l-2 border-[#D6D1C7] pl-3 py-0.5">
                    <span className="font-semibold">
                      Vitals &amp; Allergies:
                    </span>{" "}
                    <span className="text-[#52525B]">
                      SpO2 %, blood pressure, heart rate, known drug allergies,
                      and current patient medications.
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
                      <div className="mt-0.5 text-xs font-medium">
                        {item.label}
                      </div>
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
                    Every AI extraction is audited by rule-based red-flag ESI
                    Level 1 escalation and drug-class allergy cross-checks
                    before display.
                  </span>
                </p>
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
