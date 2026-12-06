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

export const AttachmentMimeTypeSchema = z.enum(ALLOWED_ATTACHMENT_MIME_TYPES);

export const TriageAttachmentSchema = z.object({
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
});

export const PatientContextSchema = z.object({
  age: z.number().min(0).max(130).optional(),
  knownAllergies: z.array(z.string().trim().min(1).max(200)).max(50).optional(),
  currentMedications: z
    .array(z.string().trim().min(1).max(200))
    .max(50)
    .optional(),
});

export const TriageRequestSchema = z.object({
  rawInput: z
    .string()
    .trim()
    .min(MIN_RAW_INPUT_LENGTH)
    .max(MAX_RAW_INPUT_LENGTH),
  attachments: z.array(TriageAttachmentSchema).max(MAX_ATTACHMENTS).optional(),
  patientContext: PatientContextSchema.optional(),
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
  immediateActions: z.array(ImmediateActionSchema),
  emergencyDispatchScript: z.string().trim().min(1),
  hospitalHandoffSummary: z.string().trim().min(1),
  confidenceScore: z.number().min(0).max(1),
});

export const VerificationStatusSchema = z.enum([
  "VERIFIED",
  "FLAGGED_FOR_REVIEW",
  "CRITICAL_OVERRIDE",
]);

export const VerificationMetadataSchema = z.object({
  status: VerificationStatusSchema,
  warnings: z.array(z.string()),
  allergyConflicts: z.array(z.string()),
  redFlagOverrides: z.array(z.string()),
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
export type VerificationMetadata = z.infer<typeof VerificationMetadataSchema>;
export type VerifiedTriageResponse = z.infer<
  typeof VerifiedTriageResponseSchema
>;
