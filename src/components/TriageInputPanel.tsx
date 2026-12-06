"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  FileText,
  Image as ImageIcon,
  Loader2,
  Mic,
  MicOff,
  Paperclip,
  RotateCcw,
  Send,
  Sparkles,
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
    summary: "Triggers ESI Level 1 Critical Override",
    rawInput:
      "58-year-old male with sudden crushing central chest pain for 25 minutes radiating to left arm and jaw. Profuse cold sweating, mild dizziness, SpO2 89% on home oximeter. Family says he took an unknown white tablet from a handwritten strip labeled sorbitrate 10 minutes ago.",
    age: "58",
    allergies: "",
    medications: "Atorvastatin 20mg",
  },
  {
    id: "pediatric-allergy-conflict",
    title: "Pediatric Rash & Penicillin Allergy Conflict",
    summary: "Triggers Drug-Class Allergy Flag",
    rawInput:
      "7-year-old child with fever 101.4 F, right earache, and spreading red blotchy rash on trunk after parent gave one dose of leftover Amoxicillin suspension from an earlier prescription. Alert, crying, drinking fluids, no lip or throat swelling.",
    age: "7",
    allergies: "Penicillin",
    medications: "Amoxicillin suspension, Paracetamol syrup",
  },
  {
    id: "elderly-discharge-summary",
    title: "Unstructured Elderly Discharge Summary",
    summary: "Standard Structured Extraction",
    rawInput:
      "Discharge note snippet: 74F discharged yesterday after brief observation for mild knee osteoarthritis flare and controlled hypertension. Alert, comfortable at rest, BP 132/78, HR 76, SpO2 97% on room air. Needs structured med reconciliation for Metformin 500mg twice daily and Amlodipine 5mg once daily plus clinic follow-up in 5 days.",
    age: "74",
    allergies: "",
    medications: "Metformin 500mg, Amlodipine 5mg",
  },
];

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

const subscribeNoop = () => () => {};

function getSpeechSupportedSnapshot(): boolean {
  const win = window as WindowWithSpeech;
  return Boolean(win.SpeechRecognition ?? win.webkitSpeechRecognition);
}

function getSpeechSupportedServerSnapshot(): boolean {
  return true;
}

export interface TriageInputPanelProps {
  readonly rawInput: string;
  readonly onRawInputChange: (value: string) => void;
  readonly ageInput: string;
  readonly onAgeInputChange: (value: string) => void;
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

function AttachmentIcon({ mimeType }: { readonly mimeType: string }) {
  if (mimeType.startsWith("image/")) {
    return <ImageIcon className="h-4 w-4 text-teal-700 shrink-0" aria-hidden="true" />;
  }
  if (mimeType.startsWith("audio/")) {
    return <Volume2 className="h-4 w-4 text-teal-700 shrink-0" aria-hidden="true" />;
  }
  return <FileText className="h-4 w-4 text-teal-700 shrink-0" aria-hidden="true" />;
}

export function TriageInputPanel({
  rawInput,
  onRawInputChange,
  ageInput,
  onAgeInputChange,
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
  onSubmit,
  onCancel,
  onReset,
  onApplyDemo,
}: TriageInputPanelProps) {
  const narrativeId = useId();
  const narrativeHintId = useId();
  const fileInputId = useId();
  const contextPanelId = useId();
  const ageId = useId();
  const allergiesId = useId();
  const medicationsId = useId();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const latestRawInputRef = useRef<string>(rawInput);

  const [showPatientContext, setShowPatientContext] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [speechStatus, setSpeechStatus] = useState<string | null>(null);

  const speechSupported = useSyncExternalStore(
    subscribeNoop,
    getSpeechSupportedSnapshot,
    getSpeechSupportedServerSnapshot
  );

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
        "Browser voice recognition is not supported here. Enter text directly or upload a WebM/MP3 audio file."
      );
      return;
    }

    try {
      const recognition = new SpeechCtor();
      recognition.continuous = true;
      recognition.interimResults = false;
      recognition.lang = "en-US";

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
      setSpeechStatus("Listening for clinical dictation…");
    } catch {
      setIsListening(false);
      setSpeechStatus(
        "Unable to start microphone dictation. Please enter text or attach audio."
      );
    }
  };

  const trimmedLength = rawInput.trim().length;
  const canSubmit =
    trimmedLength >= MIN_RAW_INPUT_LENGTH &&
    !isSubmitting &&
    !isProcessingFiles;

  const hasContextValues =
    ageInput.trim().length > 0 ||
    allergiesInput.trim().length > 0 ||
    medicationsInput.trim().length > 0;

  return (
    <section
      aria-labelledby="intake-heading"
      className="rounded-xl border border-slate-200/90 bg-white/95 p-5 shadow-sm sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200/80 pb-4">
        <div>
          <h2
            id="intake-heading"
            className="text-lg font-semibold tracking-tight text-slate-900"
          >
            Clinical Intake &amp; Multimodal Evidence
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Paste messy triage notes, dictate symptoms, or attach prescription
            photos, audio, or discharge PDFs.
          </p>
        </div>
        <button
          type="button"
          onClick={onReset}
          disabled={isSubmitting}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          Clear Form
        </button>
      </div>

      {/* Realistic Demo Scenarios */}
      <div className="mt-4">
        <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-700">
          <Sparkles className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
          <span>Demo Clinical Scenarios</span>
        </h3>
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
          {DEMO_SCENARIOS.map((scenario) => (
            <button
              key={scenario.id}
              type="button"
              onClick={() => {
                onApplyDemo(scenario);
                if (
                  scenario.age ||
                  scenario.allergies ||
                  scenario.medications
                ) {
                  setShowPatientContext(true);
                }
              }}
              disabled={isSubmitting}
              className="group flex flex-col items-start rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2.5 text-left transition-colors hover:border-teal-700/50 hover:bg-teal-50/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span className="text-xs font-semibold text-slate-900 group-hover:text-teal-900">
                {scenario.title}
              </span>
              <span className="mt-0.5 text-[11px] text-slate-600">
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
          if (canSubmit) {
            onSubmit();
          }
        }}
        noValidate
      >
        {/* Unstructured Clinical Textarea + Voice Dictation */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor={narrativeId}
              className="text-sm font-medium text-slate-900"
            >
              Patient Narrative &amp; Clinical Notes
            </label>
            <button
              type="button"
              onClick={handleToggleVoiceInput}
              aria-pressed={isListening}
              disabled={isSubmitting}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${
                isListening
                  ? "border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100"
                  : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900"
              }`}
            >
              {isListening ? (
                <>
                  <span
                    className="h-2 w-2 rounded-full bg-rose-600 motion-safe:animate-pulse"
                    aria-hidden="true"
                  />
                  <MicOff className="h-3.5 w-3.5" aria-hidden="true" />
                  Stop Dictation
                </>
              ) : (
                <>
                  <Mic className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                  Voice Input
                </>
              )}
            </button>
          </div>

          <textarea
            id={narrativeId}
            name="rawInput"
            rows={6}
            value={rawInput}
            maxLength={MAX_RAW_INPUT_LENGTH}
            onChange={(event) => onRawInputChange(event.target.value)}
            aria-describedby={narrativeHintId}
            placeholder="Describe chief complaint, onset, vitals, medications, or paste unstructured clinical text…"
            autoComplete="off"
            required
            className="mt-2 block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-500 focus-visible:border-teal-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700/30"
          />

          <div
            id={narrativeHintId}
            className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600"
          >
            <span>
              Minimum {MIN_RAW_INPUT_LENGTH} characters required before
              analysis.
            </span>
            <span className="font-mono tabular-nums text-slate-700">
              {rawInput.length} / {MAX_RAW_INPUT_LENGTH}
            </span>
          </div>

          {(speechStatus || !speechSupported) && (
            <p
              role="status"
              aria-live="polite"
              className="mt-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700"
            >
              {speechStatus ??
                "Browser speech recognition is unavailable in this browser. Type notes or attach an audio clip below."}
            </p>
          )}
        </div>

        {/* Multimodal File Dropzone */}
        <div>
          <div className="flex items-center justify-between">
            <label
              htmlFor={fileInputId}
              className="text-sm font-medium text-slate-900"
            >
              Clinical Attachments (Optional, max {MAX_ATTACHMENTS})
            </label>
            <span className="font-mono text-xs tabular-nums text-slate-600">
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
            className={`mt-2 flex flex-col items-center justify-center rounded-lg border border-dashed px-4 py-4 text-center transition-colors ${
              isDragging
                ? "border-teal-700 bg-teal-50/70"
                : "border-slate-300 bg-slate-50/60"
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

            <Paperclip
              className="h-5 w-5 text-slate-600"
              aria-hidden="true"
            />
            <p className="mt-1.5 text-xs text-slate-700">
              Drag and drop prescription photos, audio clips, or discharge PDFs
              (JPEG, PNG, WebP, WebM, MP3, PDF — max 4&nbsp;MB).
            </p>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={
                isSubmitting ||
                isProcessingFiles ||
                attachments.length >= MAX_ATTACHMENTS
              }
              className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 shadow-xs transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isProcessingFiles ? (
                <>
                  <Loader2
                    className="h-3.5 w-3.5 animate-spin"
                    aria-hidden="true"
                  />
                  Optimizing Attachment…
                </>
              ) : (
                "Select Files"
              )}
            </button>
          </div>

          {attachmentError && (
            <div
              role="alert"
              className="mt-2 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0"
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
                  className="inline-flex max-w-full items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800"
                >
                  <AttachmentIcon mimeType={file.mimeType} />
                  <span className="max-w-[180px] truncate font-medium">
                    {file.fileName ?? file.mimeType}
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-slate-600">
                    {formatByteSize(file.sizeBytes)}
                  </span>
                  <button
                    type="button"
                    onClick={() => onRemoveAttachment(file.id)}
                    aria-label={`Remove ${file.fileName ?? "attachment"}`}
                    disabled={isSubmitting}
                    className="rounded p-0.5 text-slate-600 transition-colors hover:bg-slate-200/70 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Collapsible Patient Context */}
        <div className="rounded-lg border border-slate-200 bg-slate-50/50">
          <button
            type="button"
            onClick={() => setShowPatientContext((prev) => !prev)}
            aria-expanded={showPatientContext}
            aria-controls={contextPanelId}
            className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-sm font-medium text-slate-900 transition-colors hover:bg-slate-100/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal-700"
          >
            <span className="flex items-center gap-2">
              <span>Patient Context (Optional)</span>
              {hasContextValues && (
                <span className="rounded-full border border-teal-200 bg-teal-50 px-2 py-0.5 text-[11px] font-medium text-teal-800">
                  Provided
                </span>
              )}
            </span>
            {showPatientContext ? (
              <ChevronUp className="h-4 w-4 text-slate-600" aria-hidden="true" />
            ) : (
              <ChevronDown
                className="h-4 w-4 text-slate-600"
                aria-hidden="true"
              />
            )}
          </button>

          {showPatientContext && (
            <div
              id={contextPanelId}
              className="grid grid-cols-1 gap-3.5 border-t border-slate-200 p-3.5 sm:grid-cols-3"
            >
              <div>
                <label
                  htmlFor={ageId}
                  className="block text-xs font-medium text-slate-800"
                >
                  Age (years)
                </label>
                <input
                  id={ageId}
                  name="age"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={130}
                  value={ageInput}
                  onChange={(event) => onAgeInputChange(event.target.value)}
                  placeholder="e.g. 58…"
                  autoComplete="off"
                  className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm tabular-nums text-slate-900 placeholder:text-slate-500 focus-visible:border-teal-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700/30"
                />
              </div>

              <div>
                <label
                  htmlFor={allergiesId}
                  className="block text-xs font-medium text-slate-800"
                >
                  Known Allergies
                </label>
                <input
                  id={allergiesId}
                  name="knownAllergies"
                  type="text"
                  value={allergiesInput}
                  onChange={(event) =>
                    onAllergiesInputChange(event.target.value)
                  }
                  placeholder="Comma-separated (e.g. Penicillin, Sulfa)…"
                  autoComplete="off"
                  className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 placeholder:text-slate-500 focus-visible:border-teal-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700/30"
                />
              </div>

              <div>
                <label
                  htmlFor={medicationsId}
                  className="block text-xs font-medium text-slate-800"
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
                  placeholder="Comma-separated (e.g. Metformin)…"
                  autoComplete="off"
                  className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 placeholder:text-slate-500 focus-visible:border-teal-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700/30"
                />
              </div>
            </div>
          )}
        </div>

        {/* Submit & Cancel Actions */}
        <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
          {isSubmitting && (
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2"
            >
              Cancel Analysis
            </button>
          )}
          <button
            type="submit"
            disabled={!canSubmit}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-teal-800 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-teal-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-800 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-700"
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
      </form>
    </section>
  );
}
