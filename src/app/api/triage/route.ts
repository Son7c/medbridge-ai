import { NextRequest, NextResponse } from "next/server";
import { verifyClinicalTriage } from "@/engine/verificationEngine";
import { getCachedTriage, setCachedTriage } from "@/lib/cache";
import { checkRateLimit } from "@/lib/rateLimiter";
import {
  TriageRequestSchema,
  VerifiedTriageResponseSchema,
} from "@/schemas/triage";
import {
  analyzeClinicalTriage,
  GeminiServiceError,
} from "@/services/geminiService";
import { verifyMedicationsWithOpenFda } from "@/services/openFdaService";

export const maxDuration = 60;
export const MAX_REQUEST_BODY_BYTES = 18 * 1024 * 1024; // ~3 x 4 MB base64 + metadata overhead

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, private",
} as const;

function jsonNoStore(
  body: unknown,
  init: { readonly status: number; readonly headers?: Record<string, string> }
): NextResponse {
  return NextResponse.json(body, {
    status: init.status,
    headers: {
      ...NO_STORE_HEADERS,
      ...(init.headers ?? {}),
    },
  });
}

async function readBoundedBodyText(
  request: NextRequest
): Promise<{ readonly ok: true; readonly text: string } | { readonly ok: false; readonly reason: "TOO_LARGE" | "READ_ERROR" }> {
  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader) {
    const declaredBytes = Number.parseInt(contentLengthHeader, 10);
    if (
      Number.isFinite(declaredBytes) &&
      declaredBytes > MAX_REQUEST_BODY_BYTES
    ) {
      return { ok: false, reason: "TOO_LARGE" };
    }
  }

  if (!request.body) {
    try {
      const text = await request.text();
      if (Buffer.byteLength(text, "utf8") > MAX_REQUEST_BODY_BYTES) {
        return { ok: false, reason: "TOO_LARGE" };
      }
      return { ok: true, text };
    } catch {
      return { ok: false, reason: "READ_ERROR" };
    }
  }

  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const parts: string[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      if (value) {
        totalBytes += value.byteLength;
        if (totalBytes > MAX_REQUEST_BODY_BYTES) {
          await reader.cancel().catch(() => undefined);
          return { ok: false, reason: "TOO_LARGE" };
        }
        parts.push(decoder.decode(value, { stream: true }));
      }
    }
    parts.push(decoder.decode());
    return { ok: true, text: parts.join("") };
  } catch {
    return { ok: false, reason: "READ_ERROR" };
  }
}

function extractClientIp(request: NextRequest): string {
  const trustedHeaders = [
    "x-vercel-forwarded-for",
    "cf-connecting-ip",
    "x-real-ip",
  ] as const;

  for (const headerName of trustedHeaders) {
    const value = request.headers.get(headerName)?.trim();
    if (value) {
      const firstValue = value.split(",")[0]?.trim();
      if (firstValue) {
        return firstValue;
      }
    }
  }

  const forwardedFor = request.headers.get("x-forwarded-for");
  if (forwardedFor) {
    const hops = forwardedFor
      .split(",")
      .map((hop) => hop.trim())
      .filter((hop) => hop.length > 0);
    const rightmostHop = hops[hops.length - 1];
    if (rightmostHop) {
      return rightmostHop;
    }
  }

  return "anonymous";
}

function parseNormalizedOrigin(raw: string): URL | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function isAllowedOrigin(request: NextRequest): boolean {
  const originHeader = request.headers.get("origin")?.trim();
  if (!originHeader) {
    return true;
  }

  const parsedOrigin = parseNormalizedOrigin(originHeader);
  if (!parsedOrigin) {
    return false;
  }

  const rawAllowlist = process.env.ALLOWED_ORIGINS?.trim();
  if (rawAllowlist) {
    for (const candidate of rawAllowlist.split(",")) {
      const normalized = parseNormalizedOrigin(candidate.trim());
      if (normalized && normalized.origin === parsedOrigin.origin) {
        return true;
      }
    }
  }

  const requestHost = (
    request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
    request.headers.get("host")?.trim() ||
    request.nextUrl.host
  ).toLowerCase();

  return Boolean(requestHost) && parsedOrigin.host.toLowerCase() === requestHost;
}

/**
 * Processes multimodal clinical triage requests through Origin check, Content-Type verification,
 * rate limiting, schema validation, bounded response caching, Gemini extraction, and deterministic verification.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!isAllowedOrigin(request)) {
    return jsonNoStore(
      {
        error: {
          code: "FORBIDDEN",
          message: "Cross-origin triage requests are not permitted.",
        },
      },
      { status: 403 }
    );
  }

  const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";
  if (!contentType.includes("application/json")) {
    return jsonNoStore(
      {
        error: {
          code: "UNSUPPORTED_MEDIA_TYPE",
          message: "Content-Type must be application/json.",
        },
      },
      { status: 415 }
    );
  }

  const clientIp = extractClientIp(request);
  const rateLimit = checkRateLimit(clientIp);

  if (!rateLimit.allowed) {
    return jsonNoStore(
      {
        error: {
          code: "RATE_LIMIT_EXCEEDED",
          message:
            "Too many triage requests. Please wait before trying again.",
        },
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(rateLimit.retryAfterSeconds),
          "X-RateLimit-Remaining": "0",
        },
      }
    );
  }

  const bodyResult = await readBoundedBodyText(request);
  if (!bodyResult.ok) {
    if (bodyResult.reason === "TOO_LARGE") {
      return jsonNoStore(
        {
          error: {
            code: "PAYLOAD_TOO_LARGE",
            message: "Request body exceeds the maximum allowed payload size.",
          },
        },
        { status: 413 }
      );
    }
    return jsonNoStore(
      {
        error: {
          code: "INVALID_JSON",
          message: "Request body must be valid JSON.",
        },
      },
      { status: 400 }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = JSON.parse(bodyResult.text) as unknown;
  } catch {
    return jsonNoStore(
      {
        error: {
          code: "INVALID_JSON",
          message: "Request body must be valid JSON.",
        },
      },
      { status: 400 }
    );
  }

  const parsedRequest = TriageRequestSchema.safeParse(rawBody);
  if (!parsedRequest.success) {
    return jsonNoStore(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid triage request payload.",
          details: parsedRequest.error.flatten(),
        },
      },
      { status: 400 }
    );
  }

  const validatedRequest = parsedRequest.data;
  const cachedResponse = getCachedTriage(validatedRequest);
  if (cachedResponse) {
    return jsonNoStore(cachedResponse, {
      status: 200,
      headers: {
        "X-Cache": "HIT",
        "X-RateLimit-Remaining": String(rateLimit.remaining),
      },
    });
  }

  try {
    const extraction = await analyzeClinicalTriage(
      validatedRequest,
      request.signal
    );
    const verified = verifyClinicalTriage(extraction, validatedRequest);
    const fdaDrugAlerts = await verifyMedicationsWithOpenFda(
      extraction.extractedMedications,
      request.signal
    );
    const enrichedVerified =
      fdaDrugAlerts.length > 0
        ? {
            ...verified,
            verification: {
              ...verified.verification,
              fdaDrugAlerts,
            },
          }
        : verified;
    const validatedResponse = VerifiedTriageResponseSchema.parse(enrichedVerified);

    setCachedTriage(validatedRequest, validatedResponse);

    return jsonNoStore(validatedResponse, {
      status: 200,
      headers: {
        "X-Cache": "MISS",
        "X-RateLimit-Remaining": String(rateLimit.remaining),
      },
    });
  } catch (error) {
    if (error instanceof GeminiServiceError) {
      return jsonNoStore(
        {
          error: {
            code: error.code,
            message: error.message,
          },
        },
        { status: error.statusCode }
      );
    }

    return jsonNoStore(
      {
        error: {
          code: "INTERNAL_ERROR",
          message:
            "An unexpected error occurred while processing the triage request.",
        },
      },
      { status: 500 }
    );
  }
}
