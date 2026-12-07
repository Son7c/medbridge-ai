import { describe, expect, it } from "vitest";
import {
  ClinicalExtractionSchema,
  TriageRequestSchema,
  VerifiedTriageResponseSchema,
} from "@/schemas/triage";

const JPEG_BASE64 = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
  Buffer.from("clinical-note-image"),
]).toString("base64");

const PNG_BASE64 = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from("png-clinical-data"),
]).toString("base64");

const PDF_BASE64 = Buffer.from("%PDF-1.7\nclinical-summary").toString(
  "base64"
);

const WEBP_HEADER = Buffer.from([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
]);

const MP3_ID3_BASE64 = Buffer.concat([
  Buffer.from([0x49, 0x44, 0x33, 0x03, 0x00]),
  Buffer.from("audio-sample"),
]).toString("base64");

describe("TriageRequestSchema", () => {
  it("accepts a valid minimal triage request and trims rawInput", () => {
    const result = TriageRequestSchema.safeParse({
      rawInput: "   Severe headache since morning with nausea   ",
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.rawInput).toBe(
        "Severe headache since morning with nausea"
      );
    }
  });

  it("accepts valid attachments and patientContext", () => {
    const result = TriageRequestSchema.safeParse({
      rawInput: "Fever and rash after taking prescribed medication",
      attachments: [
        {
          mimeType: "image/jpeg",
          base64Data: JPEG_BASE64,
          fileName: "rash.jpg",
        },
        {
          mimeType: "application/pdf",
          base64Data: PDF_BASE64,
        },
        {
          mimeType: "audio/mpeg",
          base64Data: MP3_ID3_BASE64,
          fileName: "voice.mp3",
        },
      ],
      patientContext: {
        age: 42,
        knownAllergies: ["Penicillin", "Sulfa"],
        currentMedications: ["Metformin"],
      },
    });

    expect(result.success).toBe(true);
  });

  it("allows empty rawInput when at least one valid attachment is provided", () => {
    const result = TriageRequestSchema.safeParse({
      rawInput: "",
      attachments: [
        {
          mimeType: "image/png",
          base64Data: PNG_BASE64,
          fileName: "rx.png",
        },
      ],
    });

    expect(result.success).toBe(true);
  });

  it("rejects empty or whitespace-only rawInput and inputs under 3 chars when no attachments exist", () => {
    expect(TriageRequestSchema.safeParse({ rawInput: "" }).success).toBe(false);
    expect(TriageRequestSchema.safeParse({ rawInput: "   " }).success).toBe(
      false
    );
    expect(TriageRequestSchema.safeParse({ rawInput: "ab" }).success).toBe(
      false
    );
  });

  it("rejects rawInput exceeding 8000 characters", () => {
    const oversized = "a".repeat(8001);
    const result = TriageRequestSchema.safeParse({ rawInput: oversized });

    expect(result.success).toBe(false);
  });

  it("rejects disallowed attachment MIME types and magic-byte mismatches", () => {
    const htmlBase64 = Buffer.from("<script>alert(1)</script>").toString(
      "base64"
    );
    const result = TriageRequestSchema.safeParse({
      rawInput: "Attached an invalid file",
      attachments: [
        {
          mimeType: "text/html",
          base64Data: htmlBase64,
          fileName: "payload.html",
        },
      ],
    });

    expect(result.success).toBe(false);

    const disguisedResult = TriageRequestSchema.safeParse({
      rawInput: "Attached disguised HTML as PNG",
      attachments: [
        {
          mimeType: "image/png",
          base64Data: htmlBase64,
          fileName: "fake.png",
        },
      ],
    });

    expect(disguisedResult.success).toBe(false);

    // WebM EBML header & raw MP3 MPEG frame sync pass; RIFF-without-WEBP fails
    const webmBase64 = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x9f]).toString("base64");
    const mp3FrameSyncBase64 = Buffer.from([0xff, 0xfb, 0x90, 0x64]).toString("base64");
    const badWebpBase64 = Buffer.from("RIFF1234AVI ").toString("base64");

    expect(
      TriageRequestSchema.safeParse({
        rawInput: "Audio clip and WebM recording",
        attachments: [
          { mimeType: "audio/webm", base64Data: webmBase64 },
          { mimeType: "audio/mp3", base64Data: mp3FrameSyncBase64 },
        ],
      }).success
    ).toBe(true);

    expect(
      TriageRequestSchema.safeParse({
        rawInput: "Fake WebP file",
        attachments: [{ mimeType: "image/webp", base64Data: badWebpBase64 }],
      }).success
    ).toBe(false);

    // Truncated headers smaller than expected signature length fail safely
    expect(
      TriageRequestSchema.safeParse({
        rawInput: "Short truncated payload",
        attachments: [{ mimeType: "image/webp", base64Data: "UklGRg==" }],
      }).success
    ).toBe(false);
  });

  it("rejects more than 3 attachments", () => {
    const result = TriageRequestSchema.safeParse({
      rawInput: "Multiple attachments provided",
      attachments: [
        { mimeType: "image/png", base64Data: PNG_BASE64 },
        { mimeType: "image/png", base64Data: PNG_BASE64 },
        { mimeType: "image/png", base64Data: PNG_BASE64 },
        { mimeType: "image/png", base64Data: PNG_BASE64 },
      ],
    });

    expect(result.success).toBe(false);
  });

  it("accepts attachments up to 4 MB and rejects attachments over 4 MB", () => {
    const exactFourMbBuffer = Buffer.alloc(4 * 1024 * 1024, 1);
    WEBP_HEADER.copy(exactFourMbBuffer, 0);
    const overFourMbBuffer = Buffer.alloc(4 * 1024 * 1024 + 1, 1);
    WEBP_HEADER.copy(overFourMbBuffer, 0);

    expect(
      TriageRequestSchema.safeParse({
        rawInput: "Valid 4MB file",
        attachments: [
          {
            mimeType: "image/webp",
            base64Data: exactFourMbBuffer.toString("base64"),
          },
        ],
      }).success
    ).toBe(true);

    expect(
      TriageRequestSchema.safeParse({
        rawInput: "Oversized >4MB file",
        attachments: [
          {
            mimeType: "image/webp",
            base64Data: overFourMbBuffer.toString("base64"),
          },
        ],
      }).success
    ).toBe(false);
  });

  it("rejects invalid base64 attachment payloads", () => {
    const result = TriageRequestSchema.safeParse({
      rawInput: "Invalid base64 payload",
      attachments: [
        {
          mimeType: "image/png",
          base64Data: "not-valid-base64!!!",
        },
      ],
    });

    expect(result.success).toBe(false);
  });

  it("rejects out-of-range patient age", () => {
    expect(
      TriageRequestSchema.safeParse({
        rawInput: "Valid patient complaint",
        patientContext: { age: -1 },
      }).success
    ).toBe(false);

    expect(
      TriageRequestSchema.safeParse({
        rawInput: "Valid patient complaint",
        patientContext: { age: 131 },
      }).success
    ).toBe(false);
  });
});

describe("ClinicalExtractionSchema & VerifiedTriageResponseSchema", () => {
  const validExtraction = {
    chiefComplaint: "Persistent dry cough and mild fever",
    symptoms: ["dry cough", "low-grade fever"],
    extractedMedications: ["Paracetamol"],
    extractedAllergies: [],
    vitalRedFlags: [],
    esiLevel: 4,
    immediateActions: [
      {
        step: 1,
        instruction: "Monitor temperature and stay hydrated.",
        urgency: "STANDARD" as const,
      },
    ],
    emergencyDispatchScript:
      "Non-emergent respiratory symptoms; advise outpatient clinic follow-up unless breathing worsens.",
    hospitalHandoffSummary:
      "S: Mild fever and dry cough x2 days. B: No known chronic conditions. A: ESI 4 stable. R: Outpatient evaluation.",
    confidenceScore: 0.88,
  };

  it("validates structured ClinicalExtraction output", () => {
    const parsed = ClinicalExtractionSchema.safeParse(validExtraction);
    expect(parsed.success).toBe(true);
  });

  it("rejects non-integer or out-of-bounds esiLevel and invalid confidenceScore", () => {
    expect(
      ClinicalExtractionSchema.safeParse({
        ...validExtraction,
        esiLevel: 0,
      }).success
    ).toBe(false);

    expect(
      ClinicalExtractionSchema.safeParse({
        ...validExtraction,
        esiLevel: 2.5,
      }).success
    ).toBe(false);

    expect(
      ClinicalExtractionSchema.safeParse({
        ...validExtraction,
        confidenceScore: 1.2,
      }).success
    ).toBe(false);
  });

  it("validates VerifiedTriageResponseSchema with verification metadata", () => {
    const parsed = VerifiedTriageResponseSchema.safeParse({
      ...validExtraction,
      verification: {
        status: "VERIFIED",
        warnings: [],
        allergyConflicts: [],
        redFlagOverrides: [],
        verifiedAt: "2026-12-06T08:30:00.000Z",
        disclaimer:
          "Clinical decision support only. Call 108 or 112 in an emergency.",
      },
    });

    expect(parsed.success).toBe(true);
  });
});
