import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearTriageCache } from "@/lib/cache";
import { resetRateLimiter } from "@/lib/rateLimiter";
import type { ClinicalExtraction } from "@/schemas/triage";

const { generateContentMock } = vi.hoisted(() => ({
  generateContentMock: vi.fn(),
}));

vi.mock("@google/genai", () => ({
  ThinkingLevel: {
    LOW: "LOW",
  },
  GoogleGenAI: class MockGoogleGenAI {
    models = {
      generateContent: generateContentMock,
    };
  },
}));

import { GET as healthGet } from "@/app/api/health/route";
import { POST as triagePost } from "@/app/api/triage/route";

function makeJsonRequest(
  body: unknown,
  headers: Record<string, string> = {}
): NextRequest {
  return new NextRequest("http://localhost:3000/api/triage", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": "203.0.113.42",
      ...headers,
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

function makeExtraction(
  overrides: Partial<ClinicalExtraction> = {}
): ClinicalExtraction {
  return {
    chiefComplaint: "Mild sore throat",
    symptoms: ["sore throat", "mild fatigue"],
    extractedMedications: ["Paracetamol"],
    extractedAllergies: [],
    vitalRedFlags: [],
    esiLevel: 4,
    immediateActions: [
      {
        step: 1,
        instruction: "Warm saline gargles and hydration.",
        urgency: "STANDARD",
      },
    ],
    emergencyDispatchScript:
      "Stable upper respiratory complaint; outpatient clinic evaluation recommended.",
    hospitalHandoffSummary:
      "S: Sore throat x1d. B: No known allergies. A: ESI 4 stable. R: Outpatient care.",
    confidenceScore: 0.91,
    ...overrides,
  };
}

describe("GET /api/health", () => {
  it("returns 200 with service status payload", async () => {
    const res = await healthGet();
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      status: string;
      service: string;
      timestamp: string;
    };
    expect(json.status).toBe("ok");
    expect(json.service).toBe("medbridge-ai");
    expect(Date.parse(json.timestamp)).not.toBeNaN();
  });
});

describe("POST /api/triage", () => {
  const originalApiKey = process.env.GEMINI_API_KEY;

  beforeEach(() => {
    process.env.GEMINI_API_KEY = "test-gemini-key-placeholder";
    clearTriageCache();
    resetRateLimiter();
    generateContentMock.mockReset();
  });

  afterEach(() => {
    if (originalApiKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = originalApiKey;
    }
    vi.useRealTimers();
  });

  it("returns 200 with X-Cache: MISS then X-Cache: HIT on repeated identical request", async () => {
    generateContentMock.mockResolvedValueOnce({
      text: JSON.stringify(makeExtraction()),
    });

    const payload = { rawInput: "Sore throat and mild fatigue since morning" };

    const firstRes = await triagePost(makeJsonRequest(payload));
    expect(firstRes.status).toBe(200);
    expect(firstRes.headers.get("X-Cache")).toBe("MISS");
    const firstBody = (await firstRes.json()) as {
      esiLevel: number;
      verification: { status: string };
    };
    expect(firstBody.esiLevel).toBe(4);
    expect(firstBody.verification.status).toBe("VERIFIED");

    const secondRes = await triagePost(makeJsonRequest(payload));
    expect(secondRes.status).toBe(200);
    expect(secondRes.headers.get("X-Cache")).toBe("HIT");
    expect(generateContentMock).toHaveBeenCalledTimes(1);
  });

  it("returns 200 with deterministic CRITICAL_OVERRIDE when mocked AI under-triages a red flag", async () => {
    generateContentMock.mockResolvedValueOnce({
      text: JSON.stringify(
        makeExtraction({
          chiefComplaint: "Chest tightness",
          symptoms: ["chest pain", "sweating"],
          esiLevel: 3,
          confidenceScore: 0.9,
        })
      ),
    });

    const res = await triagePost(
      makeJsonRequest({
        rawInput: "Severe chest pain radiating to left arm and cold sweating",
      })
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      esiLevel: number;
      verification: { status: string; redFlagOverrides: string[] };
    };
    expect(body.esiLevel).toBe(1);
    expect(body.verification.status).toBe("CRITICAL_OVERRIDE");
    expect(body.verification.redFlagOverrides.length).toBeGreaterThan(0);
  });

  it("returns 400 for malformed JSON, invalid payload, and disallowed attachment MIME type", async () => {
    const badJsonRes = await triagePost(makeJsonRequest("{invalid-json"));
    expect(badJsonRes.status).toBe(400);

    const shortInputRes = await triagePost(makeJsonRequest({ rawInput: "hi" }));
    expect(shortInputRes.status).toBe(400);

    const badMimeRes = await triagePost(
      makeJsonRequest({
        rawInput: "Attached an executable script",
        attachments: [
          {
            mimeType: "application/javascript",
            base64Data: Buffer.from("alert(1)").toString("base64"),
          },
        ],
      })
    );
    expect(badMimeRes.status).toBe(400);
    expect(generateContentMock).not.toHaveBeenCalled();
  });

  it("returns 429 with Retry-After header when client IP exceeds rate limit", async () => {
    generateContentMock.mockResolvedValue({
      text: JSON.stringify(makeExtraction()),
    });

    for (let i = 0; i < 15; i += 1) {
      const res = await triagePost(
        makeJsonRequest({ rawInput: `Patient symptom check ${i}` })
      );
      expect(res.status).toBe(200);
    }

    const throttled = await triagePost(
      makeJsonRequest({ rawInput: "16th request should be rate limited" })
    );
    expect(throttled.status).toBe(429);
    const retryAfter = Number(throttled.headers.get("Retry-After"));
    expect(Number.isFinite(retryAfter)).toBe(true);
    expect(retryAfter).toBeGreaterThanOrEqual(1);
  });

  it("returns 502 on upstream AI failure and never exposes secrets", async () => {
    generateContentMock.mockRejectedValueOnce(
      new Error("Upstream failure with key test-gemini-key-placeholder")
    );

    const res = await triagePost(
      makeJsonRequest({ rawInput: "Fever and body aches since yesterday" })
    );
    expect(res.status).toBe(502);
    const bodyText = await res.text();
    expect(bodyText).not.toContain("test-gemini-key-placeholder");
  });

  it("returns 504 when Gemini request times out", async () => {
    vi.useFakeTimers();
    generateContentMock.mockImplementationOnce(
      ({ config }: { config?: { abortSignal?: AbortSignal } }) =>
        new Promise((_resolve, reject) => {
          config?.abortSignal?.addEventListener("abort", () => {
            const abortError = new Error("Aborted");
            abortError.name = "AbortError";
            reject(abortError);
          });
        })
    );

    const responsePromise = triagePost(
      makeJsonRequest({ rawInput: "Headache and dizziness for two hours" })
    );
    await vi.advanceTimersByTimeAsync(60_005);

    const res = await responsePromise;
    expect(res.status).toBe(504);
  });

  it("passes multimodal inlineData attachments, JSON schema config, and default gemini-3.5-flash-lite model", async () => {
    delete process.env.GEMINI_MODEL;
    generateContentMock.mockResolvedValueOnce({
      text: JSON.stringify(makeExtraction()),
    });

    const sampleBase64 = Buffer.from("prescription-scan").toString("base64");
    const res = await triagePost(
      makeJsonRequest({
        rawInput: "Attached prescription image and mild cough",
        attachments: [
          {
            mimeType: "image/png",
            base64Data: sampleBase64,
            fileName: "rx.png",
          },
        ],
      })
    );

    expect(res.status).toBe(200);
    expect(generateContentMock).toHaveBeenCalledTimes(1);
    const callArg = generateContentMock.mock.calls[0]?.[0] as {
      model: string;
      contents: Array<{ parts: Array<Record<string, unknown>> }>;
      config: { responseMimeType: string; responseJsonSchema: unknown };
    };
    expect(callArg.model).toBe("gemini-3.5-flash-lite");
    expect(callArg.config.responseMimeType).toBe("application/json");
    expect(callArg.config.responseJsonSchema).toBeDefined();
    expect(callArg.contents[0]?.parts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          inlineData: { mimeType: "image/png", data: sampleBase64 },
        }),
      ])
    );
  });

  it("returns 502 when Gemini returns malformed or schema-invalid JSON", async () => {
    generateContentMock.mockResolvedValueOnce({
      text: '{"chiefComplaint": "Incomplete"}',
    });

    const res = await triagePost(
      makeJsonRequest({ rawInput: "Mild rash on forearm since morning" })
    );
    expect(res.status).toBe(502);
  });

  it("returns 500 configuration error without leaking details when GEMINI_API_KEY is missing", async () => {
    delete process.env.GEMINI_API_KEY;

    const res = await triagePost(
      makeJsonRequest({ rawInput: "Mild headache since noon" })
    );
    expect(res.status).toBe(500);
    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe("CONFIGURATION_ERROR");
  });

  it("returns 413 Payload Too Large when Content-Length exceeds the 18 MB body guard", async () => {
    const res = await triagePost(
      makeJsonRequest(
        { rawInput: "Short note" },
        { "content-length": String(20 * 1024 * 1024) }
      )
    );
    expect(res.status).toBe(413);
    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe("PAYLOAD_TOO_LARGE");
    expect(generateContentMock).not.toHaveBeenCalled();
  });
});
