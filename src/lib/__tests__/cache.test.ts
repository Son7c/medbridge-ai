import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clearTriageCache,
  getCachedTriage,
  setCachedTriage,
} from "@/lib/cache";
import type { TriageRequest, VerifiedTriageResponse } from "@/schemas/triage";

function makeRequest(rawInput: string): TriageRequest {
  return {
    rawInput,
    patientContext: {
      age: 35,
      knownAllergies: ["Penicillin", "Sulfa"],
    },
  };
}

function makeResponse(chiefComplaint: string): VerifiedTriageResponse {
  return {
    chiefComplaint,
    symptoms: ["fever"],
    extractedMedications: [],
    extractedAllergies: [],
    vitalRedFlags: [],
    esiLevel: 4,
    immediateActions: [
      { step: 1, instruction: "Hydrate and monitor.", urgency: "STANDARD" },
    ],
    emergencyDispatchScript: "No immediate dispatch needed.",
    hospitalHandoffSummary: "S: Mild fever. B: None. A: ESI 4. R: Clinic follow-up.",
    confidenceScore: 0.9,
    verification: {
      status: "VERIFIED",
      warnings: [],
      allergyConflicts: [],
      redFlagOverrides: [],
      verifiedAt: "2026-12-06T10:00:00.000Z",
      disclaimer: "Non-diagnostic clinical support. Call 108 or 112 in emergencies.",
    },
  };
}

describe("triage cache", () => {
  afterEach(() => {
    clearTriageCache();
    vi.useRealTimers();
  });

  it("returns cached response for normalized equivalent requests and null on miss", () => {
    const req1: TriageRequest = {
      rawInput: "Mild fever and headache",
      patientContext: {
        age: 35,
        knownAllergies: ["Sulfa", "Penicillin"],
      },
    };
    const req2: TriageRequest = {
      rawInput: "Mild fever and headache",
      patientContext: {
        age: 35,
        knownAllergies: ["penicillin", "sulfa"],
      },
    };

    expect(getCachedTriage(req1)).toBeNull();

    const response = makeResponse("Mild fever and headache");
    setCachedTriage(req1, response);

    expect(getCachedTriage(req2)).toEqual(response);
  });

  it("expires entries after the 5-minute TTL", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-06T10:00:00.000Z"));

    const req = makeRequest("Persistent cough");
    const response = makeResponse("Persistent cough");
    setCachedTriage(req, response);

    vi.advanceTimersByTime(4 * 60 * 1000 + 59_000);
    expect(getCachedTriage(req)).toEqual(response);

    vi.advanceTimersByTime(2_000);
    expect(getCachedTriage(req)).toBeNull();
  });

  it("bounds cache size to 50 entries by evicting the least-recently-used entry", () => {
    for (let i = 0; i < 50; i += 1) {
      setCachedTriage(
        makeRequest(`Symptom case number ${i}`),
        makeResponse(`Complaint ${i}`)
      );
    }

    // Touch entry 0 so entry 1 becomes least recently used, then overwrite entry 0
    expect(getCachedTriage(makeRequest("Symptom case number 0"))).not.toBeNull();
    setCachedTriage(
      makeRequest("Symptom case number 0"),
      makeResponse("Complaint 0 updated")
    );

    // Adding entry 50 should now evict entry 1 while retaining entry 0
    setCachedTriage(
      makeRequest("Symptom case number 50"),
      makeResponse("Complaint 50")
    );

    expect(getCachedTriage(makeRequest("Symptom case number 1"))).toBeNull();
    expect(getCachedTriage(makeRequest("Symptom case number 0"))?.chiefComplaint).toBe(
      "Complaint 0 updated"
    );
    expect(getCachedTriage(makeRequest("Symptom case number 50"))).not.toBeNull();
  });

  it("evicts expired entries during writes and rejects stale reads after TTL", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-06T10:00:00.000Z"));
    setCachedTriage(makeRequest("Old entry"), makeResponse("Old"));
    vi.advanceTimersByTime(6 * 60 * 1000);
    setCachedTriage(makeRequest("Fresh entry"), makeResponse("Fresh"));
    expect(getCachedTriage(makeRequest("Old entry"))).toBeNull();
    expect(getCachedTriage(makeRequest("Fresh entry"))).not.toBeNull();
  });
});
