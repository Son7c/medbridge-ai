import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildOpenFdaSearchUrl,
  OPENFDA_TIMEOUT_MS,
  sanitizeMedicationName,
  verifyMedicationsWithOpenFda,
} from "@/services/openFdaService";

describe("openFdaService", () => {
  const originalFlag = process.env.LIVE_FDA_VERIFICATION_ENABLED;
  const fetchMock = vi.fn();

  beforeEach(() => {
    delete process.env.LIVE_FDA_VERIFICATION_ENABLED;
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    if (originalFlag === undefined) {
      delete process.env.LIVE_FDA_VERIFICATION_ENABLED;
    } else {
      process.env.LIVE_FDA_VERIFICATION_ENABLED = originalFlag;
    }
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("sanitizes dosage units, routes, and punctuation into clean drug names", () => {
    expect(sanitizeMedicationName("Amoxicillin 500mg")).toBe("Amoxicillin");
    expect(sanitizeMedicationName("Paracetamol 650 mg PO BID!")).toBe(
      "Paracetamol"
    );
    expect(sanitizeMedicationName("Lisinopril (10mg daily)")).toBe("Lisinopril");
    expect(sanitizeMedicationName("Lidocaine 2%")).toBe("Lidocaine");
    expect(sanitizeMedicationName("123 mg")).toBe("");
  });

  it("deduplicates and caps medication lookups to at most 3 drugs", async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            results: [
              {
                openfda: { generic_name: ["GENERIC"] },
              },
            ],
          }),
          { status: 200 }
        )
      )
    );

    const alerts = await verifyMedicationsWithOpenFda([
      "Amoxicillin 500mg",
      "amoxicillin 250mg!",
      "Paracetamol 500 mg",
      "Metformin 500mg",
      "Atorvastatin 20mg",
    ]);

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(alerts.map((a) => a.medication)).toEqual([
      "Amoxicillin",
      "Paracetamol",
      "Metformin",
    ]);
    expect(alerts.every((a) => a.status === "VERIFIED")).toBe(true);
    expect(alerts[0]?.sourceUrl).toBe(buildOpenFdaSearchUrl("Amoxicillin"));
  });

  it("extracts boxed warnings and standard label warnings cleanly", async () => {
    fetchMock
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            results: [
              {
                openfda: { generic_name: ["WARFARIN SODIUM"] },
                boxed_warning: ["WARNING: BLEEDING RISK can cause major hemorrhage."],
              },
            ],
          }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            results: [
              {
                openfda: { generic_name: ["IBUPROFEN"] },
                warnings: ["GI bleeding and cardiovascular thrombotic risk."],
              },
            ],
          }),
          { status: 200 }
        )
      );

    const alerts = await verifyMedicationsWithOpenFda(["Warfarin 5mg", "Ibuprofen 400mg"]);

    expect(alerts).toHaveLength(2);
    expect(alerts[0]).toMatchObject({
      medication: "Warfarin",
      status: "VERIFIED",
      summary: expect.stringMatching(/FDA Boxed Warning \(WARFARIN SODIUM\): WARNING: BLEEDING RISK/i),
    });
    expect(alerts[1]).toMatchObject({
      medication: "Ibuprofen",
      status: "VERIFIED",
      summary: expect.stringMatching(/FDA Label Warning \(IBUPROFEN\): GI bleeding/i),
    });
  });

  it("gracefully falls back to UNVERIFIED on empty results, 404, 503, malformed JSON, and timeout", async () => {
    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({ results: [] }), { status: 200 }))
      .mockResolvedValueOnce(new Response("Not found", { status: 404 }))
      .mockResolvedValueOnce(new Response("Busy", { status: 503 }))
      .mockResolvedValueOnce(new Response("{invalid-json", { status: 200 }))
      .mockRejectedValueOnce(new Error("Request timed out"));

    const batch1 = await verifyMedicationsWithOpenFda([
      "DrugEmpty",
      "Drug404",
      "Drug503",
    ]);
    expect(batch1.map((a) => a.status)).toEqual([
      "UNVERIFIED",
      "UNVERIFIED",
      "UNVERIFIED",
    ]);
    expect(batch1[0]?.summary).toMatch(/No matching FDA/i);
    expect(batch1[1]?.summary).toMatch(/No matching FDA/i);
    expect(batch1[2]?.summary).toMatch(/HTTP 503/i);

    const batch2 = await verifyMedicationsWithOpenFda(["DrugBadJson", "DrugTimeout"]);
    expect(batch2.map((a) => a.status)).toEqual(["UNVERIFIED", "UNVERIFIED"]);
    expect(batch2[0]?.summary).toMatch(/malformed JSON/i);
    expect(batch2[1]?.summary).toMatch(/unavailable or timed out/i);
  });

  it("skips queries when LIVE_FDA_VERIFICATION_ENABLED is false or inputs yield no drug names", async () => {
    process.env.LIVE_FDA_VERIFICATION_ENABLED = "false";
    expect(await verifyMedicationsWithOpenFda(["Aspirin 81mg"])).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();

    delete process.env.LIVE_FDA_VERIFICATION_ENABLED;
    expect(await verifyMedicationsWithOpenFda([])).toEqual([]);
    expect(await verifyMedicationsWithOpenFda(["500 mg"])).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("passes an AbortSignal composed with OPENFDA_TIMEOUT_MS and callerSignal", async () => {
    const controller = new AbortController();
    fetchMock.mockImplementationOnce(
      (_url: string, init?: RequestInit) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new Error("Aborted"));
          });
        })
    );

    const pending = verifyMedicationsWithOpenFda(["Aspirin"], controller.signal);
    controller.abort();
    const alerts = await pending;
    expect(alerts[0]?.status).toBe("UNVERIFIED");
    expect(OPENFDA_TIMEOUT_MS).toBe(3_500);
  });

  it("truncates long boxed warnings, handles unexpected response schemas, and works without AbortSignal.any", async () => {
    const originalAny = AbortSignal.any;
    Object.defineProperty(AbortSignal, "any", {
      value: undefined,
      configurable: true,
    });

    try {
      const longWarning = "CRITICAL RISK: ".repeat(25);
      fetchMock
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              results: [{ boxed_warning: [longWarning] }],
            }),
            { status: 200 }
          )
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              results: "unexpected-string",
            }),
            { status: 200 }
          )
        );

      const controller = new AbortController();
      const alerts = await verifyMedicationsWithOpenFda(
        ["LongWarningDrug", "SchemaErrorDrug"],
        controller.signal
      );

      expect(alerts[0]?.status).toBe("VERIFIED");
      expect(alerts[0]?.summary.endsWith("…")).toBe(true);
      expect(alerts[1]?.status).toBe("UNVERIFIED");
      expect(alerts[1]?.summary).toMatch(/unexpected label schema/i);
    } finally {
      Object.defineProperty(AbortSignal, "any", {
        value: originalAny,
        configurable: true,
      });
    }
  });
});
