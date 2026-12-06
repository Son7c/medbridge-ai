import { describe, expect, it } from "vitest";
import {
  ClinicalExtractionSchema,
  TriageRequestSchema,
  VerifiedTriageResponseSchema,
} from "@/schemas/triage";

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
    const sampleBase64 = Buffer.from("clinical-note-image").toString("base64");
    const result = TriageRequestSchema.safeParse({
      rawInput: "Fever and rash after taking prescribed medication",
      attachments: [
        {
          mimeType: "image/jpeg",
          base64Data: sampleBase64,
          fileName: "rash.jpg",
        },
        {
          mimeType: "application/pdf",
          base64Data: sampleBase64,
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

  it("rejects empty or whitespace-only rawInput and inputs under 3 chars", () => {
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

  it("rejects disallowed attachment MIME types", () => {
    const sampleBase64 = Buffer.from("<script>alert(1)</script>").toString(
      "base64"
    );
    const result = TriageRequestSchema.safeParse({
      rawInput: "Attached an invalid file",
      attachments: [
        {
          mimeType: "text/html",
          base64Data: sampleBase64,
          fileName: "payload.html",
        },
      ],
    });

    expect(result.success).toBe(false);
  });

  it("rejects more than 3 attachments", () => {
    const sampleBase64 = Buffer.from("ok").toString("base64");
    const result = TriageRequestSchema.safeParse({
      rawInput: "Multiple attachments provided",
      attachments: [
        { mimeType: "image/png", base64Data: sampleBase64 },
        { mimeType: "image/png", base64Data: sampleBase64 },
        { mimeType: "image/png", base64Data: sampleBase64 },
        { mimeType: "image/png", base64Data: sampleBase64 },
      ],
    });

    expect(result.success).toBe(false);
  });

  it("accepts attachments up to 4 MB and rejects attachments over 4 MB", () => {
    const exactFourMb = Buffer.alloc(4 * 1024 * 1024, 1).toString("base64");
    const overFourMb = Buffer.alloc(4 * 1024 * 1024 + 1, 1).toString("base64");

    expect(
      TriageRequestSchema.safeParse({
        rawInput: "Valid 4MB file",
        attachments: [{ mimeType: "image/webp", base64Data: exactFourMb }],
      }).success
    ).toBe(true);

    expect(
      TriageRequestSchema.safeParse({
        rawInput: "Oversized >4MB file",
        attachments: [{ mimeType: "image/webp", base64Data: overFourMb }],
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
