import type { UploadedAttachment } from "@/data/triageConstants";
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
} from "@/schemas/triage";

function isAllowedMimeType(mimeType: string): mimeType is AttachmentMimeType {
  return (ALLOWED_ATTACHMENT_MIME_TYPES as readonly string[]).includes(mimeType);
}

function createAttachmentId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `att-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export async function processAttachmentFiles(
  incomingFiles: readonly File[],
  existingCount: number
): Promise<{
  readonly added: UploadedAttachment[];
  readonly error: string | null;
}> {
  const availableSlots = MAX_ATTACHMENTS - existingCount;
  if (availableSlots <= 0) {
    return {
      added: [],
      error: `Maximum ${MAX_ATTACHMENTS} attachments allowed. Remove a file before adding another.`,
    };
  }

  let error: string | null =
    incomingFiles.length > availableSlots
      ? `Only ${availableSlots} more file(s) could be added (maximum ${MAX_ATTACHMENTS}).`
      : null;

  const added: UploadedAttachment[] = [];
  for (const file of incomingFiles.slice(0, availableSlots)) {
    if (!isAllowedMimeType(file.type)) {
      error = `Unsupported file type "${file.type || file.name}". Allowed: JPEG, PNG, WebP, WebM, MP3, PDF.`;
      continue;
    }

    if (isCompressibleImageMimeType(file.type)) {
      const compressed = await compressImageAttachment(file);
      if (compressed.compressedBytes > MAX_ATTACHMENT_BYTES) {
        error = `"${file.name}" still exceeds the 4 MB limit after compression. Choose a smaller image.`;
        continue;
      }
      added.push({
        id: createAttachmentId(),
        mimeType: compressed.mimeType,
        base64Data: compressed.base64Data,
        fileName: compressed.fileName,
        sizeBytes: compressed.compressedBytes,
      });
      continue;
    }

    if (file.size > MAX_ATTACHMENT_BYTES) {
      error = `"${file.name}" exceeds the 4 MB maximum file size.`;
      continue;
    }

    const base64Data = await fileToBase64(file);
    added.push({
      id: createAttachmentId(),
      mimeType: file.type,
      base64Data,
      fileName: file.name,
      sizeBytes: file.size,
    });
  }

  return { added, error };
}
