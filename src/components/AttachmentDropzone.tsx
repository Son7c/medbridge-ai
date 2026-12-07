"use client";

import { useId, useRef, useState } from "react";
import {
  AlertCircle,
  FileText,
  Loader2,
  Paperclip,
  Volume2,
  X,
} from "lucide-react";
import type { UploadedAttachment } from "@/data/triageConstants";
import {
  ALLOWED_ATTACHMENT_MIME_TYPES,
  MAX_ATTACHMENTS,
} from "@/schemas/triage";

export interface AttachmentDropzoneProps {
  readonly attachments: readonly UploadedAttachment[];
  readonly onAddAttachments: (files: FileList | File[]) => Promise<void>;
  readonly onRemoveAttachment: (id: string) => void;
  readonly attachmentError: string | null;
  readonly isProcessingFiles: boolean;
  readonly isSubmitting: boolean;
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

export function AttachmentDropzone({
  attachments,
  onAddAttachments,
  onRemoveAttachment,
  attachmentError,
  isProcessingFiles,
  isSubmitting,
}: AttachmentDropzoneProps) {
  const fileInputId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  return (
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
        className={`mt-2 flex flex-col items-center justify-center rounded-md border border-dashed px-4 py-4 text-center transition-colors focus-within:border-[#0F766E] focus-within:ring-2 focus-within:ring-[#0F766E]/25 ${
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
          tabIndex={-1}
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
                  className="h-3.5 w-3.5 motion-safe:animate-spin"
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
          aria-live="assertive"
          className="mt-2 flex items-start gap-2 rounded-md border border-[#991B1B]/35 bg-[#FEF2F2] px-3 py-2 text-xs text-[#7F1D1D]"
        >
          <AlertCircle
            className="mt-0.5 h-4 w-4 shrink-0 text-[#991B1B]"
            aria-hidden="true"
          />
          <span>{attachmentError}</span>
        </div>
      )}

      {attachments.length > 0 && (
        <ul className="mt-2.5 flex flex-wrap gap-2" aria-label="Attached clinical files">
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
  );
}
