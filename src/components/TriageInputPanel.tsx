"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  AlertCircle,
  FileText,
  Loader2,
  Mic,
  MicOff,
  Paperclip,
  RotateCcw,
  Send,
  Volume2,
  X,
} from "lucide-react";
import {
  ALLOWED_ATTACHMENT_MIME_TYPES,
  MAX_ATTACHMENTS,
  MAX_RAW_INPUT_LENGTH,
  MIN_RAW_INPUT_LENGTH,
  type TriageAttachment,
} from "@/schemas/triage";

export interface UploadedAttachment extends TriageAttachment {
  readonly id: string;
  readonly sizeBytes: number;
}

export interface DemoScenario {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly rawInput: string;
  readonly age: string;
  readonly allergies: string;
  readonly medications: string;
}

export const DEMO_SCENARIOS: readonly DemoScenario[] = [
  {
    id: "chest-pain-override",
    title: "Acute Chest Pain & Handwritten Meds",
    summary: "ESI 1 critical override scenario",
    rawInput:
      "58-year-old male with sudden crushing central chest pain for 25 minutes radiating to left arm and jaw. Profuse cold sweating, mild dizziness, SpO2 89% on home oximeter. Family says he took an unknown white tablet from a handwritten strip labeled sorbitrate 10 minutes ago.",
    age: "58",
    allergies: "",
    medications: "Atorvastatin 20mg",
  },
  {
    id: "pediatric-allergy-conflict",
    title: "Pediatric Rash & Penicillin Allergy Conflict",
    summary: "Drug-class allergy conflict flag",
    rawInput:
      "7-year-old child with fever 101.4 F, right earache, and spreading red blotchy rash on trunk after parent gave one dose of leftover Amoxicillin suspension from an earlier prescription. Alert, crying, drinking fluids, no lip or throat swelling.",
    age: "7",
    allergies: "Penicillin",
    medications: "Amoxicillin suspension, Paracetamol syrup",
  },
  {
    id: "elderly-discharge-summary",
    title: "Unstructured Elderly Discharge Summary",
    summary: "Standard SBAR structuring",
    rawInput:
      "Discharge note snippet: 74F discharged yesterday after brief observation for mild knee osteoarthritis flare and controlled hypertension. Alert, comfortable at rest, BP 132/78, HR 76, SpO2 97% on room air. Needs structured med reconciliation for Metformin 500mg twice daily and Amlodipine 5mg once daily plus clinic follow-up in 5 days.",
    age: "74",
    allergies: "",
    medications: "Metformin 500mg, Amlodipine 5mg",
  },
];

const QUICK_ALLERGY_CHIPS = [
  "NKDA (None)",
  "Penicillin",
  "NSAIDs",
  "Sulfa",
] as const;

interface SpeechRecognitionAlternativeLike {
  readonly transcript: string;
}

interface SpeechRecognitionResultLike {
  readonly isFinal: boolean;
  readonly 0: SpeechRecognitionAlternativeLike | undefined;
}

interface SpeechRecognitionEventLike {
  readonly resultIndex: number;
  readonly results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  readonly error: string;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

interface WindowWithSpeech extends Window {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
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
}

function formatByteSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function AttachmentThumbnail({ file }: { readonly file: UploadedAttachment }) {
  if (file.mimeType.startsWith("image/")) {
    return (
      // Base64 data URI preview of compressed user attachment; explicit dimensions prevent CLS.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={`data:${file.mimeType};base64,${file.base64Data}`}
        alt=""
        width={32}
        height={32}
        className="h-8 w-8 shrink-0 rounded border border-[#D6D1C7] object-cover"
      />
    );
  }
  if (file.mimeType.startsWith("audio/")) {
    return (
      <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded border border-[#D6D1C7] bg-[#FDFCF9] text-[#0F766E]">
        <Volume2 className="h-4 w-4" aria-hidden="true" />
      </span>
    );
  }
  return (
    <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded border border-[#D6D1C7] bg-[#FDFCF9] text-[#0F766E]">
      <FileText className="h-4 w-4" aria-hidden="true" />
    </span>
  );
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
}: TriageInputPanelProps) {
  const narrativeId = useId();
  const narrativeHintId = useId();
  const fileInputId = useId();
  const ageId = useId();
  const ageErrorId = useId();
  const allergiesId = useId();
  const medicationsId = useId();
  const speechLangId = useId();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const narrativeRef = useRef<HTMLTextAreaElement | null>(null);
  const ageInputRef = useRef<HTMLInputElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const latestRawInputRef = useRef<string>(rawInput);

  const [isDragging, setIsDragging] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [speechLang, setSpeechLang] = useState<"en-IN" | "en-US">("en-IN");
  const [speechStatus, setSpeechStatus] = useState<string | null>(null);
  const [narrativeValidationError, setNarrativeValidationError] = useState<
    string | null
  >(null);

  useEffect(() => {
    latestRawInputRef.current = rawInput;
  }, [rawInput]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  const handleToggleVoiceInput = () => {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      setSpeechStatus("Voice recording stopped.");
      return;
    }

    const win = window as WindowWithSpeech;
    const SpeechCtor = win.SpeechRecognition ?? win.webkitSpeechRecognition;

    if (!SpeechCtor) {
      setSpeechStatus(
        "Live browser voice recognition is unavailable here. Type clinical notes directly or attach a WebM/MP3 audio recording below."
      );
      return;
    }

    try {
      const recognition = new SpeechCtor();
      recognition.continuous = true;
      recognition.interimResults = false;
      recognition.lang = speechLang;

      recognition.onresult = (event: SpeechRecognitionEventLike) => {
        const transcriptChunks: string[] = [];
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const item = event.results[i];
          if (item?.isFinal && item[0]?.transcript) {
            transcriptChunks.push(item[0].transcript.trim());
          }
        }
        if (transcriptChunks.length > 0) {
          const addition = transcriptChunks.join(" ");
          const current = latestRawInputRef.current.trimEnd();
          const combined = current ? `${current} ${addition}` : addition;
          onRawInputChange(combined.slice(0, MAX_RAW_INPUT_LENGTH));
          setNarrativeValidationError(null);
        }
      };

      recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
        setIsListening(false);
        setSpeechStatus(
          event.error === "not-allowed"
            ? "Microphone permission was denied. Allow microphone access or type clinical notes."
            : "Voice input interrupted. You can continue typing or retry."
        );
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recognition;
      recognition.start();
      setIsListening(true);
      setSpeechStatus(`Listening (${speechLang}) for clinical dictation…`);
    } catch {
      setIsListening(false);
      setSpeechStatus(
        "Unable to start microphone dictation. Please enter text or attach audio."
      );
    }
  };

  const handleToggleAllergyChip = (chip: string) => {
    if (chip === "NKDA (None)") {
      onAllergiesInputChange("");
      return;
    }
    const existing = allergiesInput
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const hasChip = existing.some(
      (item) => item.toLowerCase() === chip.toLowerCase()
    );
    const next = hasChip
      ? existing.filter((item) => item.toLowerCase() !== chip.toLowerCase())
      : [...existing, chip];
    onAllergiesInputChange(next.join(", "));
  };

  const trimmedLength = rawInput.trim().length;
  const remainingNeeded = Math.max(0, MIN_RAW_INPUT_LENGTH - trimmedLength);
  const activeNarrativeError =
    remainingNeeded > 0 ? narrativeValidationError : null;
  const canSubmit =
    trimmedLength >= MIN_RAW_INPUT_LENGTH &&
    !isSubmitting &&
    !isProcessingFiles;

  const attemptSubmit = () => {
    if (isSubmitting || isProcessingFiles) {
      return;
    }
    if (trimmedLength < MIN_RAW_INPUT_LENGTH) {
      setNarrativeValidationError(
        `Enter at least ${MIN_RAW_INPUT_LENGTH} characters of clinical notes before running triage.`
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

  const hasDraftContent =
    rawInput.trim().length > 0 ||
    ageInput.trim().length > 0 ||
    allergiesInput.trim().length > 0 ||
    medicationsInput.trim().length > 0 ||
    attachments.length > 0;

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
            Enter unstructured symptoms, dictate notes, or attach prescriptions
            and discharge documents.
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

      {/* 1. Sample Clinical Scenarios (1-Click Load) */}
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
        onSubmit={(event) => {
          event.preventDefault();
          attemptSubmit();
        }}
        noValidate
      >
        {/* 1. Primary Unstructured Clinical Narrative + Voice Dictation */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <label
                htmlFor={narrativeId}
                className="text-sm font-semibold text-[#18181B]"
              >
                Patient Narrative
              </label>
              <span className="rounded border border-[#D6D1C7] bg-[#F6F4EF] px-1.5 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wide text-[#52525B]">
                Required
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <label htmlFor={speechLangId} className="sr-only">
                Dictation language
              </label>
              <select
                id={speechLangId}
                value={speechLang}
                onChange={(event) =>
                  setSpeechLang(event.target.value as "en-IN" | "en-US")
                }
                disabled={isSubmitting || isListening}
                className="min-h-[40px] rounded-md border border-[#D6D1C7] bg-[#F6F4EF] px-2 py-1 font-mono text-[11px] font-medium text-[#18181B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] disabled:opacity-50 sm:min-h-[34px]"
              >
                <option value="en-IN">en-IN</option>
                <option value="en-US">en-US</option>
              </select>

              <button
                type="button"
                onClick={handleToggleVoiceInput}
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
                    <Mic
                      className="h-3.5 w-3.5 text-[#0F766E]"
                      aria-hidden="true"
                    />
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
            onChange={(event) => {
              onRawInputChange(event.target.value);
              if (event.target.value.trim().length >= MIN_RAW_INPUT_LENGTH) {
                setNarrativeValidationError(null);
              }
            }}
            onKeyDown={(event) => {
              if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
                event.preventDefault();
                attemptSubmit();
              }
            }}
            aria-invalid={Boolean(activeNarrativeError)}
            aria-describedby={narrativeHintId}
            placeholder="Describe chief complaint, onset, vitals (e.g. SpO2, BP), medications, or paste discharge text…"
            autoComplete="off"
            required
            className="mt-2 block w-full rounded-md border border-[#D6D1C7] bg-[#F6F4EF]/75 px-3.5 py-2.5 text-sm leading-relaxed text-[#18181B] placeholder:text-[#52525B] focus-visible:border-[#0F766E] focus-visible:bg-[#FDFCF9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]/25"
          />

          <div
            id={narrativeHintId}
            className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs"
          >
            <span
              className={
                remainingNeeded === 0
                  ? "font-medium text-[#047857]"
                  : "text-[#52525B]"
              }
            >
              {remainingNeeded > 0
                ? `Enter at least ${remainingNeeded} more character${remainingNeeded === 1 ? "" : "s"}`
                : "Ready for triage"}
            </span>
            <span className="font-mono tabular-nums text-[#52525B]">
              {rawInput.length} / {MAX_RAW_INPUT_LENGTH}
            </span>
          </div>

          {activeNarrativeError && (
            <p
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

        {/* 2. Safety-Critical Patient Context (Flat hairline grouping, no nested card box) */}
        <fieldset className="border-t border-[#D6D1C7] pt-4">
          <legend className="text-xs font-semibold uppercase tracking-[0.06em] text-[#52525B]">
            Patient Context (Optional · Improves Allergy Check)
          </legend>

          <div className="mt-2.5 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label
                htmlFor={ageId}
                className="block text-xs font-semibold text-[#18181B]"
              >
                Age (years)
              </label>
              <input
                ref={ageInputRef}
                id={ageId}
                name="age"
                type="number"
                inputMode="numeric"
                min={0}
                max={130}
                value={ageInput}
                onChange={(event) => onAgeInputChange(event.target.value)}
                aria-invalid={Boolean(ageError)}
                aria-describedby={ageError ? ageErrorId : undefined}
                placeholder="e.g. 58…"
                autoComplete="off"
                className={`mt-1 block w-full rounded-md border bg-[#F6F4EF]/75 px-3 py-2 text-sm tabular-nums text-[#18181B] placeholder:text-[#52525B] focus-visible:bg-[#FDFCF9] focus-visible:outline-none focus-visible:ring-2 ${
                  ageError
                    ? "border-[#991B1B] focus-visible:ring-[#991B1B]/25"
                    : "border-[#D6D1C7] focus-visible:border-[#0F766E] focus-visible:ring-[#0F766E]/25"
                }`}
              />
              {ageError && (
                <p
                  id={ageErrorId}
                  role="alert"
                  className="mt-1 text-xs font-medium text-[#991B1B]"
                >
                  {ageError}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor={medicationsId}
                className="block text-xs font-semibold text-[#18181B]"
              >
                Current Medications
              </label>
              <input
                id={medicationsId}
                name="currentMedications"
                type="text"
                value={medicationsInput}
                onChange={(event) =>
                  onMedicationsInputChange(event.target.value)
                }
                placeholder="e.g. Metformin, Atorvastatin…"
                autoComplete="off"
                className="mt-1 block w-full rounded-md border border-[#D6D1C7] bg-[#F6F4EF]/75 px-3 py-2 text-sm text-[#18181B] placeholder:text-[#52525B] focus-visible:border-[#0F766E] focus-visible:bg-[#FDFCF9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]/25"
              />
            </div>
          </div>

          <div className="mt-3.5">
            <label
              htmlFor={allergiesId}
              className="block text-xs font-semibold text-[#18181B]"
            >
              Known Allergies
            </label>
            <input
              id={allergiesId}
              name="knownAllergies"
              type="text"
              value={allergiesInput}
              onChange={(event) => onAllergiesInputChange(event.target.value)}
              placeholder="e.g. Penicillin, Sulfa, NSAIDs…"
              autoComplete="off"
              className="mt-1 block w-full rounded-md border border-[#D6D1C7] bg-[#F6F4EF]/75 px-3 py-2 text-sm text-[#18181B] placeholder:text-[#52525B] focus-visible:border-[#0F766E] focus-visible:bg-[#FDFCF9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]/25"
            />
            <div
              role="group"
              aria-label="Quick allergy presets"
              className="mt-2 flex flex-wrap gap-1.5"
            >
              {QUICK_ALLERGY_CHIPS.map((chip) => {
                const isActive =
                  chip === "NKDA (None)"
                    ? allergiesInput.trim().length === 0
                    : allergiesInput
                        .toLowerCase()
                        .split(",")
                        .map((s) => s.trim())
                        .includes(chip.toLowerCase());
                return (
                  <button
                    key={chip}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => handleToggleAllergyChip(chip)}
                    disabled={isSubmitting}
                    className={`min-h-[32px] rounded border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] disabled:opacity-50 ${
                      isActive
                        ? "border-[#0F766E] bg-[#F0FDFA] text-[#0F766E]"
                        : "border-[#D6D1C7] bg-[#F6F4EF]/75 text-[#52525B] hover:border-[#18181B]/40 hover:text-[#18181B]"
                    }`}
                  >
                    {chip}
                  </button>
                );
              })}
            </div>
          </div>
        </fieldset>

        {/* 3. Multimodal Clinical Attachments */}
        <div className="border-t border-[#D6D1C7] pt-4">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor={fileInputId}
              className="text-sm font-semibold text-[#18181B]"
            >
              Supporting Documents &amp; Media (Optional)
            </label>
            <span className="shrink-0 whitespace-nowrap font-mono text-xs tabular-nums text-[#52525B]">
              {attachments.length} / {MAX_ATTACHMENTS} files
            </span>
          </div>

          <div
            onDragOver={(event) => {
              event.preventDefault();
              if (!isSubmitting) {
                setIsDragging(true);
              }
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setIsDragging(false);
              if (!isSubmitting && event.dataTransfer.files.length > 0) {
                void onAddAttachments(event.dataTransfer.files);
              }
            }}
            className={`mt-2 flex flex-col items-center justify-center rounded-md border border-dashed px-4 py-4 text-center transition-colors ${
              isDragging
                ? "border-[#0F766E] bg-[#F0FDFA]"
                : "border-[#D6D1C7] bg-[#F6F4EF]/75"
            }`}
          >
            <input
              ref={fileInputRef}
              id={fileInputId}
              name="attachments"
              type="file"
              accept={ALLOWED_ATTACHMENT_MIME_TYPES.join(",")}
              multiple
              disabled={isSubmitting || attachments.length >= MAX_ATTACHMENTS}
              onChange={(event) => {
                if (event.target.files && event.target.files.length > 0) {
                  void onAddAttachments(event.target.files);
                  event.target.value = "";
                }
              }}
              className="sr-only"
            />

            <div className="flex flex-wrap items-center justify-center gap-3">
              <Paperclip
                className="h-4 w-4 shrink-0 text-[#0F766E]"
                aria-hidden="true"
              />
              <span className="text-xs text-[#52525B]">
                Prescription photos, audio clips, or discharge PDFs (JPEG, PNG,
                WebP, WebM, MP3, PDF · max 4&nbsp;MB each)
              </span>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={
                  isSubmitting ||
                  isProcessingFiles ||
                  attachments.length >= MAX_ATTACHMENTS
                }
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-[#D6D1C7] bg-[#FDFCF9] px-3 py-1.5 text-xs font-semibold text-[#18181B] transition-colors hover:border-[#18181B]/45 hover:bg-[#EBE6DC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FDFCF9] disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-[34px]"
              >
                {isProcessingFiles ? (
                  <>
                    <Loader2
                      className="h-3.5 w-3.5 animate-spin"
                      aria-hidden="true"
                    />
                    Optimizing…
                  </>
                ) : (
                  "Select Files"
                )}
              </button>
            </div>
          </div>

          {attachmentError && (
            <div
              role="alert"
              className="mt-2 flex items-start gap-2 rounded-md border border-[#991B1B]/40 bg-[#FEF2F2] px-3 py-2 text-xs text-[#7F1D1D]"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-[#991B1B]"
                aria-hidden="true"
              />
              <span>{attachmentError}</span>
            </div>
          )}

          {attachments.length > 0 && (
            <ul
              aria-label="Selected clinical attachments"
              className="mt-2.5 flex flex-wrap gap-2"
            >
              {attachments.map((file) => (
                <li
                  key={file.id}
                  className="inline-flex max-w-full items-center gap-2.5 rounded-md border border-[#D6D1C7] bg-[#F6F4EF] py-1 pl-1.5 pr-1 text-xs text-[#18181B]"
                >
                  <AttachmentThumbnail file={file} />
                  <div className="min-w-0">
                    <div className="max-w-[165px] truncate font-medium">
                      {file.fileName ?? file.mimeType}
                    </div>
                    <div className="font-mono text-[10px] tabular-nums text-[#52525B]">
                      {file.mimeType.split("/")[1]?.toUpperCase()} ·{" "}
                      {formatByteSize(file.sizeBytes)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveAttachment(file.id)}
                    aria-label={`Remove ${file.fileName ?? "attachment"}`}
                    disabled={isSubmitting}
                    className="inline-flex h-10 w-10 items-center justify-center rounded text-[#52525B] transition-colors hover:bg-[#D6D1C7]/70 hover:text-[#18181B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] sm:h-8 sm:w-8"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* 4. Primary Action Row */}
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
                  <Loader2
                    className="h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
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
