import { z } from "zod";

/**
 * Strict MIME allowlist for clinical attachments (images, audio, and PDFs).
 */
export const ALLOWED_ATTACHMENT_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "audio/webm",
  "audio/mp3",
  "audio/mpeg",
  "application/pdf",
] as const;

export const MAX_ATTACHMENTS = 3;
export const MAX_ATTACHMENT_BYTES = 4 * 1024 * 1024; // 4 MB
export const MIN_RAW_INPUT_LENGTH = 3;
export const MAX_RAW_INPUT_LENGTH = 8000;

const MAX_BASE64_LENGTH = Math.ceil(MAX_ATTACHMENT_BYTES / 3) * 4;
const BASE64_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/;

/**
 * Computes the decoded byte length of a base64 string without allocating a buffer.
 * Returns `null` when the payload is empty, oversized, or malformed.
 */
function getDecodedBase64ByteLength(raw: string): number | null {
  const trimmed = raw.trim();
  if (
    trimmed.length === 0 ||
    trimmed.length > MAX_BASE64_LENGTH ||
    trimmed.length % 4 !== 0 ||
    !BASE64_PATTERN.test(trimmed)
  ) {
    return null;
  }

  const paddingLength = trimmed.endsWith("==")
    ? 2
    : trimmed.endsWith("=")
      ? 1
      : 0;
  const decodedBytes = (trimmed.length * 3) / 4 - paddingLength;

  return decodedBytes > 0 ? decodedBytes : null;
}

function decodeBase64HeaderBytes(raw: string): Uint8Array | null {
  try {
    const prefix = raw.trim().slice(0, 16);
    if (prefix.length < 4) {
      return null;
    }
    const binary =
      typeof atob === "function"
        ? atob(prefix)
        : Buffer.from(prefix, "base64").toString("latin1");
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

function hasBytesAt(
  bytes: Uint8Array,
  offset: number,
  expected: readonly number[]
): boolean {
  if (bytes.length < offset + expected.length) {
    return false;
  }
  return expected.every((byte, idx) => bytes[offset + idx] === byte);
}

function matchesMimeSignature(
  mimeType: (typeof ALLOWED_ATTACHMENT_MIME_TYPES)[number],
  bytes: Uint8Array
): boolean {
  switch (mimeType) {
    case "image/jpeg":
      return hasBytesAt(bytes, 0, [0xff, 0xd8, 0xff]);
    case "image/png":
      return hasBytesAt(bytes, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case "image/webp":
      return (
        hasBytesAt(bytes, 0, [0x52, 0x49, 0x46, 0x46]) &&
        hasBytesAt(bytes, 8, [0x57, 0x45, 0x42, 0x50])
      );
    case "application/pdf":
      return hasBytesAt(bytes, 0, [0x25, 0x50, 0x44, 0x46, 0x2d]);
    case "audio/webm":
      return hasBytesAt(bytes, 0, [0x1a, 0x45, 0xdf, 0xa3]);
    case "audio/mp3":
    case "audio/mpeg":
      return (
        hasBytesAt(bytes, 0, [0x49, 0x44, 0x33]) ||
        (bytes.length >= 2 && bytes[0] === 0xff && ((bytes[1] ?? 0) & 0xe0) === 0xe0)
      );
  }
}

export const AttachmentMimeTypeSchema = z.enum(ALLOWED_ATTACHMENT_MIME_TYPES);

export const TriageAttachmentSchema = z
  .object({
    mimeType: AttachmentMimeTypeSchema,
    base64Data: z
      .string()
      .trim()
      .refine(
        (value) => {
          const decodedBytes = getDecodedBase64ByteLength(value);
          return decodedBytes !== null && decodedBytes <= MAX_ATTACHMENT_BYTES;
        },
        {
          message:
            "Attachment must be valid base64 and at most 4 MB when decoded.",
        }
      ),
    fileName: z.string().trim().min(1).max(255).optional(),
  })
  .superRefine((attachment, ctx) => {
    if (getDecodedBase64ByteLength(attachment.base64Data) === null) {
      return;
    }
    const headerBytes = decodeBase64HeaderBytes(attachment.base64Data);
    if (!headerBytes || !matchesMimeSignature(attachment.mimeType, headerBytes)) {
      ctx.addIssue({
        code: "custom",
        path: ["base64Data"],
        message: "Attachment content signature does not match declared MIME type.",
      });
    }
  });

export const PatientContextSchema = z.object({
  age: z.number().min(0).max(130).optional(),
  knownAllergies: z.array(z.string().trim().min(1).max(200)).max(50).optional(),
  currentMedications: z
    .array(z.string().trim().min(1).max(200))
    .max(50)
    .optional(),
});

export const TriageRequestSchema = z
  .object({
    rawInput: z.string().trim().max(MAX_RAW_INPUT_LENGTH),
    attachments: z.array(TriageAttachmentSchema).max(MAX_ATTACHMENTS).optional(),
    patientContext: PatientContextSchema.optional(),
  })
  .superRefine((data, ctx) => {
    const hasAttachments = (data.attachments?.length ?? 0) > 0;
    if (!hasAttachments && data.rawInput.length < MIN_RAW_INPUT_LENGTH) {
      ctx.addIssue({
        code: "custom",
        path: ["rawInput"],
        message: `Clinical narrative must contain at least ${MIN_RAW_INPUT_LENGTH} characters unless media attachments are provided.`,
      });
    }
  });

export const ActionUrgencySchema = z.enum(["IMMEDIATE", "URGENT", "STANDARD"]);

export const ImmediateActionSchema = z.object({
  step: z.number().int().min(1),
  instruction: z.string().trim().min(1),
  urgency: ActionUrgencySchema,
});

export const ClinicalExtractionSchema = z.object({
  chiefComplaint: z.string().trim().min(1),
  symptoms: z.array(z.string().trim().min(1)),
  extractedMedications: z.array(z.string().trim().min(1)),
  extractedAllergies: z.array(z.string().trim().min(1)),
  vitalRedFlags: z.array(z.string().trim().min(1)),
  esiLevel: z.number().int().min(1).max(5),
  immediateActions: z.array(ImmediateActionSchema).min(1),
  emergencyDispatchScript: z.string().trim().min(1),
  hospitalHandoffSummary: z.string().trim().min(1),
  confidenceScore: z.number().min(0).max(1),
});

export const VerificationStatusSchema = z.enum([
  "VERIFIED",
  "FLAGGED_FOR_REVIEW",
  "CRITICAL_OVERRIDE",
]);

export const FdaDrugAlertStatusSchema = z.enum(["VERIFIED", "UNVERIFIED"]);

export const FdaDrugAlertSchema = z.object({
  medication: z.string().trim().min(1),
  status: FdaDrugAlertStatusSchema,
  summary: z.string().trim().min(1),
  sourceUrl: z.string().url(),
  retrievedAt: z.iso.datetime(),
});

export const VerificationMetadataSchema = z.object({
  status: VerificationStatusSchema,
  warnings: z.array(z.string()),
  allergyConflicts: z.array(z.string()),
  redFlagOverrides: z.array(z.string()),
  fdaDrugAlerts: z.array(FdaDrugAlertSchema).optional(),
  verifiedAt: z.iso.datetime(),
  disclaimer: z.string().trim().min(1),
});

export const VerifiedTriageResponseSchema = ClinicalExtractionSchema.extend({
  verification: VerificationMetadataSchema,
});

export type AttachmentMimeType = z.infer<typeof AttachmentMimeTypeSchema>;
export type TriageAttachment = z.infer<typeof TriageAttachmentSchema>;
export type PatientContext = z.infer<typeof PatientContextSchema>;
export type TriageRequest = z.infer<typeof TriageRequestSchema>;
export type ActionUrgency = z.infer<typeof ActionUrgencySchema>;
export type ImmediateAction = z.infer<typeof ImmediateActionSchema>;
export type ClinicalExtraction = z.infer<typeof ClinicalExtractionSchema>;
export type VerificationStatus = z.infer<typeof VerificationStatusSchema>;
export type FdaDrugAlertStatus = z.infer<typeof FdaDrugAlertStatusSchema>;
export type FdaDrugAlert = z.infer<typeof FdaDrugAlertSchema>;
export type VerificationMetadata = z.infer<typeof VerificationMetadataSchema>;
export type VerifiedTriageResponse = z.infer<
  typeof VerifiedTriageResponseSchema
>;
