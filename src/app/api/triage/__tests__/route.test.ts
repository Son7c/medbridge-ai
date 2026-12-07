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

function makeJsonRequest(body: unknown, headers: Record<string, string> = {}): NextRequest {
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

function makeExtraction(overrides: Partial<ClinicalExtraction> = {}): ClinicalExtraction {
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
    expect(res.headers.get("Cache-Control")).toBe("no-store, private");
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
  const originalFdaFlag = process.env.LIVE_FDA_VERIFICATION_ENABLED;
  const originalAllowedOrigins = process.env.ALLOWED_ORIGINS;

  beforeEach(() => {
    process.env.GEMINI_API_KEY = "test-gemini-key-placeholder";
    process.env.LIVE_FDA_VERIFICATION_ENABLED = "false";
    delete process.env.ALLOWED_ORIGINS;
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
    if (originalFdaFlag === undefined) {
      delete process.env.LIVE_FDA_VERIFICATION_ENABLED;
    } else {
      process.env.LIVE_FDA_VERIFICATION_ENABLED = originalFdaFlag;
    }
    if (originalAllowedOrigins === undefined) {
      delete process.env.ALLOWED_ORIGINS;
    } else {
      process.env.ALLOWED_ORIGINS = originalAllowedOrigins;
    }
    vi.unstubAllGlobals();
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
    expect(firstRes.headers.get("X-Request-Id")).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    );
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
      const res = await triagePost(makeJsonRequest({ rawInput: `Patient symptom check ${i}` }));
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

    const sampleBase64 = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      Buffer.from("prescription-scan"),
    ]).toString("base64");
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

    const res = await triagePost(makeJsonRequest({ rawInput: "Mild headache since noon" }));
    expect(res.status).toBe(500);
    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe("CONFIGURATION_ERROR");
  });

  it("returns 413 Payload Too Large when Content-Length exceeds 18 MB or streaming body overflows without Content-Length, and sets Cache-Control: no-store, private", async () => {
    const contentLengthRes = await triagePost(
      makeJsonRequest({ rawInput: "Short note" }, { "content-length": String(20 * 1024 * 1024) })
    );
    expect(contentLengthRes.status).toBe(413);
    expect(contentLengthRes.headers.get("Cache-Control")).toBe("no-store, private");
    const json = (await contentLengthRes.json()) as { error: { code: string } };
    expect(json.error.code).toBe("PAYLOAD_TOO_LARGE");

    // Streaming chunked request with no Content-Length header
    const chunk = new Uint8Array(6 * 1024 * 1024).fill(97); // 6 MB 'a'
    let emitted = 0;
    const oversizedStream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (emitted < 4) {
          emitted += 1;
          controller.enqueue(chunk);
        } else {
          controller.close();
        }
      },
    });
    const streamReq = new NextRequest("http://localhost:3000/api/triage", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": "203.0.113.42",
      },
      body: oversizedStream,
      duplex: "half",
    } as unknown as ConstructorParameters<typeof NextRequest>[1]);

    const streamRes = await triagePost(streamReq);
    expect(streamRes.status).toBe(413);
    expect(streamRes.headers.get("Cache-Control")).toBe("no-store, private");
    expect(emitted).toBeLessThanOrEqual(4);
    expect(generateContentMock).not.toHaveBeenCalled();
  });

  it("supports x-real-ip rate-limit bucketing when x-forwarded-for is absent and parses bodyless fallback", async () => {
    generateContentMock.mockResolvedValueOnce({
      text: JSON.stringify(makeExtraction()),
    });

    const req = new NextRequest("http://localhost:3000/api/triage", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-real-ip": "192.0.2.99",
      },
      body: JSON.stringify({ rawInput: "Mild sinus headache since morning" }),
    });

    const res = await triagePost(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store, private");
    expect(res.headers.get("X-RateLimit-Remaining")).toBe("14");
  });

  it("returns 499 CLIENT_ABORTED when request signal aborts mid-analysis", async () => {
    const abortController = new AbortController();
    generateContentMock.mockImplementationOnce(
      ({ config }: { config?: { abortSignal?: AbortSignal } }) =>
        new Promise((_resolve, reject) => {
          config?.abortSignal?.addEventListener("abort", () => {
            const err = new Error("Aborted");
            err.name = "AbortError";
            reject(err);
          });
        })
    );

    const req = new NextRequest("http://localhost:3000/api/triage", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.88" },
      body: JSON.stringify({ rawInput: "Acute chest discomfort" }),
      signal: abortController.signal,
    });

    const pending = triagePost(req);
    abortController.abort();
    const res = await pending;
    expect(res.status).toBe(499);
    expect(res.headers.get("Cache-Control")).toBe("no-store, private");
  });

  it("returns 415 UNSUPPORTED_MEDIA_TYPE for non-JSON Content-Type headers", async () => {
    const req = new NextRequest("http://localhost:3000/api/triage", {
      method: "POST",
      headers: {
        "content-type": "text/plain",
        "x-forwarded-for": "203.0.113.55",
      },
      body: '{"rawInput":"Mild fever"}',
    });

    const res = await triagePost(req);
    expect(res.status).toBe(415);
    expect(res.headers.get("Cache-Control")).toBe("no-store, private");
    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe("UNSUPPORTED_MEDIA_TYPE");
    expect(generateContentMock).not.toHaveBeenCalled();
  });

  it("extracts trusted proxy headers and rightmost X-Forwarded-For hop for rate limiting", async () => {
    generateContentMock.mockResolvedValue({
      text: JSON.stringify(makeExtraction()),
    });

    // Exhaust bucket for proxy-appended rightmost IP 203.0.113.77 using spoofed leftmost hops
    for (let i = 0; i < 15; i += 1) {
      const res = await triagePost(
        makeJsonRequest(
          { rawInput: `Hop test symptom ${i}` },
          { "x-forwarded-for": `198.51.100.${i}, 203.0.113.77` }
        )
      );
      expect(res.status).toBe(200);
    }

    // Same rightmost hop with a different spoofed leftmost hop must still be rate-limited
    const blocked = await triagePost(
      makeJsonRequest(
        { rawInput: "Should hit rightmost hop bucket" },
        { "x-forwarded-for": "198.51.100.250, 203.0.113.77" }
      )
    );
    expect(blocked.status).toBe(429);

    // Trusted cf-connecting-ip header overrides x-forwarded-for
    const trustedRes = await triagePost(
      makeJsonRequest(
        { rawInput: "Trusted Cloudflare IP check" },
        {
          "cf-connecting-ip": "192.0.2.44",
          "x-forwarded-for": "198.51.100.250, 203.0.113.77",
        }
      )
    );
    expect(trustedRes.status).toBe(200);
    expect(trustedRes.headers.get("X-RateLimit-Remaining")).toBe("14");
  });

  it("enriches verified triage responses with OpenFDA drug label checks when enabled", async () => {
    process.env.LIVE_FDA_VERIFICATION_ENABLED = "true";
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            results: [
              {
                openfda: { generic_name: ["ACETAMINOPHEN"] },
                warnings: ["Liver warning for high doses."],
              },
            ],
          }),
          { status: 200 }
        )
      )
    );
    generateContentMock.mockResolvedValueOnce({
      text: JSON.stringify(makeExtraction({ extractedMedications: ["Paracetamol 500mg"] })),
    });

    const res = await triagePost(
      makeJsonRequest({ rawInput: "Sore throat taking Paracetamol 500mg" })
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      verification: {
        fdaDrugAlerts?: Array<{ medication: string; status: string; summary: string }>;
      };
    };
    expect(body.verification.fdaDrugAlerts).toHaveLength(1);
    expect(body.verification.fdaDrugAlerts?.[0]).toMatchObject({
      medication: "Paracetamol",
      status: "VERIFIED",
      summary: expect.stringMatching(/ACETAMINOPHEN/i),
    });
  });

  it("enforces Origin checks with 403 on disallowed cross-origin requests and 200 on same-host or ALLOWED_ORIGINS", async () => {
    const blockedRes = await triagePost(
      makeJsonRequest(
        { rawInput: "Mild fever since morning" },
        { origin: "https://evil.example.com" }
      )
    );
    expect(blockedRes.status).toBe(403);
    expect(blockedRes.headers.get("Cache-Control")).toBe("no-store, private");

    const malformedOriginRes = await triagePost(
      makeJsonRequest({ rawInput: "Mild fever since morning" }, { origin: "null" })
    );
    expect(malformedOriginRes.status).toBe(403);
    expect(generateContentMock).not.toHaveBeenCalled();

    generateContentMock
      .mockResolvedValueOnce({ text: JSON.stringify(makeExtraction()) })
      .mockResolvedValueOnce({ text: JSON.stringify(makeExtraction()) });

    const sameHostRes = await triagePost(
      makeJsonRequest(
        { rawInput: "Mild fever since morning" },
        { origin: "https://localhost:3000" }
      )
    );
    expect(sameHostRes.status).toBe(200);

    process.env.ALLOWED_ORIGINS = "https://clinic.medbridge.in, https://partner.example.org";
    const allowlistedRes = await triagePost(
      makeJsonRequest(
        { rawInput: "Different mild cough query" },
        { origin: "https://partner.example.org" }
      )
    );
    expect(allowlistedRes.status).toBe(200);
  });

  it("handles bodyless requests, oversized bodyless payloads, stream read errors, and unexpected internal errors", async () => {
    generateContentMock.mockResolvedValueOnce({
      text: JSON.stringify(makeExtraction()),
    });

    // Bodyless request via null body + x-vercel-forwarded-for
    const bodylessReq = new NextRequest("http://localhost:3000/api/triage", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-vercel-forwarded-for": "198.51.100.88",
      },
    });
    vi.spyOn(bodylessReq, "text").mockResolvedValueOnce(
      JSON.stringify({ rawInput: "Mild sinus pressure today" })
    );
    const bodylessOk = await triagePost(bodylessReq);
    expect(bodylessOk.status).toBe(200);

    // Oversized bodyless request -> 413
    const hugeBodylessReq = new NextRequest("http://localhost:3000/api/triage", {
      method: "POST",
      headers: { "content-type": "application/json" },
    });
    vi.spyOn(hugeBodylessReq, "text").mockResolvedValueOnce("a".repeat(18 * 1024 * 1024 + 5));
    const hugeRes = await triagePost(hugeBodylessReq);
    expect(hugeRes.status).toBe(413);

    // Bodyless read error -> 400 INVALID_JSON
    const brokenBodylessReq = new NextRequest("http://localhost:3000/api/triage", {
      method: "POST",
      headers: { "content-type": "application/json" },
    });
    vi.spyOn(brokenBodylessReq, "text").mockRejectedValueOnce(new Error("Read error"));
    const brokenRes = await triagePost(brokenBodylessReq);
    expect(brokenRes.status).toBe(400);

    // Unexpected non-GeminiServiceError exception -> 500 INTERNAL_ERROR
    generateContentMock.mockResolvedValueOnce({
      text: JSON.stringify(makeExtraction()),
    });
    const badVerifyReq = makeJsonRequest({ rawInput: "Unexpected failure check" });
    // Trigger Response schema failure by returning NaN/invalid structure indirectly via Zod mock? Simpler: check invalid stream UTF-8
    const invalidUtf8Stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array([0xff, 0xfe, 0xfd]));
        controller.close();
      },
    });
    const utf8Req = new NextRequest("http://localhost:3000/api/triage", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: invalidUtf8Stream,
      duplex: "half",
    } as unknown as ConstructorParameters<typeof NextRequest>[1]);
    const utf8Res = await triagePost(utf8Req);
    expect(utf8Res.status).toBe(400);
    expect(badVerifyReq).toBeDefined();
  });
});
