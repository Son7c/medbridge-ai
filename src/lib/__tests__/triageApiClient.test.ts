import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  formatApiErrorMessage,
  submitTriageRequest,
} from "@/lib/triageApiClient";
import type { VerifiedTriageResponse } from "@/schemas/triage";

function makeValidVerified(): VerifiedTriageResponse {
  return {
    chiefComplaint: "Mild cough",
    symptoms: ["dry cough"],
    extractedMedications: [],
    extractedAllergies: [],
    vitalRedFlags: [],
    esiLevel: 5,
    immediateActions: [
      { step: 1, instruction: "Hydrate and monitor.", urgency: "STANDARD" },
    ],
    emergencyDispatchScript: "Clinically stable outpatient issue.",
    hospitalHandoffSummary: "S: Cough. B: None. A: ESI 5. R: Self-care.",
    confidenceScore: 0.9,
    verification: {
      status: "VERIFIED",
      warnings: [],
      allergyConflicts: [],
      redFlagOverrides: [],
      verifiedAt: "2026-12-07T10:00:00.000Z",
      disclaimer: "Call 108 or 112 in emergencies.",
    },
  };
}

describe("triageApiClient", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("formats status-specific error messages accurately", () => {
    expect(formatApiErrorMessage(429, "30")).toContain("30 seconds");
    expect(formatApiErrorMessage(429, null)).toMatch(/wait briefly/i);
    expect(formatApiErrorMessage(504, null)).toMatch(/timed out/i);
    expect(formatApiErrorMessage(502, null)).toMatch(/invalid response/i);
    expect(formatApiErrorMessage(500, null, "Custom message")).toBe(
      "Custom message"
    );
  });

  it("returns verified data and X-Cache status on valid 200 response", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify(makeValidVerified()), {
        status: 200,
        headers: { "Content-Type": "application/json", "X-Cache": "HIT" },
      })
    );

    const outcome = await submitTriageRequest(
      { rawInput: "Mild dry cough" },
      new AbortController().signal
    );

    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.cacheStatus).toBe("HIT");
      expect(outcome.data.esiLevel).toBe(5);
    }
  });

  it("handles schema mismatch, AbortError, and network failures cleanly", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ invalid: true }), { status: 200 })
    );
    const badSchema = await submitTriageRequest(
      { rawInput: "Mild cough" },
      new AbortController().signal
    );
    expect(badSchema).toEqual({
      ok: false,
      aborted: false,
      errorMessage:
        "Received an unexpected triage response format from the server.",
    });

    const abortErr = new Error("Aborted");
    abortErr.name = "AbortError";
    fetchMock.mockRejectedValueOnce(abortErr);
    const aborted = await submitTriageRequest(
      { rawInput: "Mild cough" },
      new AbortController().signal
    );
    expect(aborted).toEqual({ ok: false, aborted: true, errorMessage: null });

    fetchMock.mockRejectedValueOnce(new Error("ECONNREFUSED"));
    const network = await submitTriageRequest(
      { rawInput: "Mild cough" },
      new AbortController().signal
    );
    expect(network.ok).toBe(false);
    if (!network.ok) {
      expect(network.aborted).toBe(false);
      expect(network.errorMessage).toMatch(/Network error/i);
    }
  });

  it("surfaces field-level and form-level 400 validation details", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid triage request payload.",
            details: {
              formErrors: [],
              fieldErrors: {
                rawInput: [
                  "Clinical narrative must contain at least 3 characters unless media attachments are provided.",
                ],
              },
            },
          },
        }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      )
    );

    const fieldRes = await submitTriageRequest(
      { rawInput: "hi" },
      new AbortController().signal
    );
    expect(fieldRes).toEqual({
      ok: false,
      aborted: false,
      errorMessage:
        "Clinical narrative must contain at least 3 characters unless media attachments are provided.",
    });

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid triage request payload.",
            details: {
              formErrors: ["Payload failed top-level validation rule."],
              fieldErrors: {},
            },
          },
        }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      )
    );

    const formRes = await submitTriageRequest(
      { rawInput: "hi" },
      new AbortController().signal
    );
    expect(formRes).toEqual({
      ok: false,
      aborted: false,
      errorMessage: "Payload failed top-level validation rule.",
    });

    // Non-JSON error body and empty validation arrays fall back cleanly
    fetchMock.mockResolvedValueOnce(new Response("Bad Gateway", { status: 502 }));
    const nonJson502 = await submitTriageRequest(
      { rawInput: "Mild cough" },
      new AbortController().signal
    );
    expect(nonJson502).toEqual({
      ok: false,
      aborted: false,
      errorMessage:
        "Clinical AI service returned an invalid response. Please try again.",
    });

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: {
            code: "VALIDATION_ERROR",
            message: "Fallback validation error.",
            details: { formErrors: ["   "], fieldErrors: { rawInput: ["  "] } },
          },
        }),
        { status: 400 }
      )
    );
    const emptyDetailsRes = await submitTriageRequest(
      { rawInput: "Mild cough" },
      new AbortController().signal
    );
    expect(emptyDetailsRes).toEqual({
      ok: false,
      aborted: false,
      errorMessage: "Fallback validation error.",
    });
  });
});
