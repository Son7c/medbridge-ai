import { NextRequest, NextResponse } from "next/server";
import { verifyClinicalTriage } from "@/engine/verificationEngine";
import { getCachedTriage, setCachedTriage } from "@/lib/cache";
import { logEvent, type LogLevel } from "@/lib/logger";
import { checkRateLimit } from "@/lib/rateLimiter";
import {
  type TriageRequest,
  TriageRequestSchema,
  VerifiedTriageResponseSchema,
} from "@/schemas/triage";
import { analyzeClinicalTriage, GeminiServiceError } from "@/services/geminiService";
import { verifyMedicationsWithOpenFda } from "@/services/openFdaService";

export const maxDuration = 60;
const MAX_REQUEST_BODY_BYTES = 18 * 1024 * 1024; // ~3 x 4 MB base64 + metadata overhead

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, private",
} as const;

function jsonNoStore(
  body: unknown,
  init: {
    readonly status: number;
    readonly requestId: string;
    readonly headers?: Record<string, string>;
  }
): NextResponse {
  return NextResponse.json(body, {
    status: init.status,
    headers: {
      ...NO_STORE_HEADERS,
      "X-Request-Id": init.requestId,
      ...(init.headers ?? {}),
    },
  });
}

function logAndRespondError(params: {
  readonly level: LogLevel;
  readonly stage: string;
  readonly message: string;
  readonly requestId: string;
  readonly startedAt: number;
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;
  readonly headers?: Record<string, string>;
}): NextResponse {
  logEvent(params.level, params.message, {
    requestId: params.requestId,
    stage: params.stage,
    latencyMs: Date.now() - params.startedAt,
    status: params.status,
    code: params.code,
  });

  return jsonNoStore(
    {
      error: {
        code: params.code,
        message: params.message,
        ...(params.details !== undefined ? { details: params.details } : {}),
      },
    },
    {
      status: params.status,
      requestId: params.requestId,
      headers: params.headers,
    }
  );
}

async function readBoundedBodyText(
  request: NextRequest
): Promise<
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly reason: "TOO_LARGE" | "READ_ERROR" }
> {
  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader) {
    const declaredBytes = Number.parseInt(contentLengthHeader, 10);
    if (Number.isFinite(declaredBytes) && declaredBytes > MAX_REQUEST_BODY_BYTES) {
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
      if (!value) {
        continue;
      }
      totalBytes += value.byteLength;
      if (totalBytes > MAX_REQUEST_BODY_BYTES) {
        await reader.cancel().catch(() => undefined);
        return { ok: false, reason: "TOO_LARGE" };
      }
      parts.push(decoder.decode(value, { stream: true }));
    }
    parts.push(decoder.decode());
    return { ok: true, text: parts.join("") };
  } catch {
    return { ok: false, reason: "READ_ERROR" };
  }
}

function extractClientIp(request: NextRequest): string {
  const trustedHeaders = ["x-vercel-forwarded-for", "cf-connecting-ip", "x-real-ip"] as const;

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

function isOriginInAllowlist(parsedOrigin: URL): boolean {
  const rawAllowlist = process.env.ALLOWED_ORIGINS?.trim();
  if (!rawAllowlist) {
    return false;
  }
  return rawAllowlist.split(",").some((candidate) => {
    const normalized = parseNormalizedOrigin(candidate.trim());
    return normalized?.origin === parsedOrigin.origin;
  });
}

function resolveRequestHost(request: NextRequest): string {
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwardedHost || request.headers.get("host")?.trim() || request.nextUrl.host;
  return host.toLowerCase();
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

  if (isOriginInAllowlist(parsedOrigin)) {
    return true;
  }

  const requestHost = resolveRequestHost(request);
  return Boolean(requestHost) && parsedOrigin.host.toLowerCase() === requestHost;
}

async function parseValidatedRequest(
  request: NextRequest,
  requestId: string,
  startedAt: number
): Promise<
  | { readonly ok: true; readonly data: TriageRequest }
  | { readonly ok: false; readonly response: NextResponse }
> {
  const bodyResult = await readBoundedBodyText(request);
  if (!bodyResult.ok) {
    const isTooLarge = bodyResult.reason === "TOO_LARGE";
    return {
      ok: false,
      response: logAndRespondError({
        level: "warn",
        stage: isTooLarge ? "triage.body_too_large" : "triage.body_read_error",
        message: isTooLarge
          ? "Request body exceeds the maximum allowed payload size."
          : "Request body must be valid JSON.",
        requestId,
        startedAt,
        status: isTooLarge ? 413 : 400,
        code: isTooLarge ? "PAYLOAD_TOO_LARGE" : "INVALID_JSON",
      }),
    };
  }

  let rawBody: unknown;
  try {
    rawBody = JSON.parse(bodyResult.text) as unknown;
  } catch {
    return {
      ok: false,
      response: logAndRespondError({
        level: "warn",
        stage: "triage.json_parse_error",
        message: "Request body must be valid JSON.",
        requestId,
        startedAt,
        status: 400,
        code: "INVALID_JSON",
      }),
    };
  }

  const parsedRequest = TriageRequestSchema.safeParse(rawBody);
  if (!parsedRequest.success) {
    return {
      ok: false,
      response: logAndRespondError({
        level: "warn",
        stage: "triage.validation_error",
        message: "Invalid triage request payload.",
        requestId,
        startedAt,
        status: 400,
        code: "VALIDATION_ERROR",
        details: parsedRequest.error.flatten(),
      }),
    };
  }

  return { ok: true, data: parsedRequest.data };
}

/**
 * Processes multimodal clinical triage requests through Origin check, Content-Type verification,
 * rate limiting, schema validation, bounded response caching, Gemini extraction, and deterministic verification.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const requestId = crypto.randomUUID();
  const startedAt = Date.now();

  if (!isAllowedOrigin(request)) {
    return logAndRespondError({
      level: "warn",
      stage: "triage.origin_rejected",
      message: "Cross-origin triage requests are not permitted.",
      requestId,
      startedAt,
      status: 403,
      code: "FORBIDDEN",
    });
  }

  const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";
  if (!contentType.includes("application/json")) {
    return logAndRespondError({
      level: "warn",
      stage: "triage.unsupported_media_type",
      message: "Content-Type must be application/json.",
      requestId,
      startedAt,
      status: 415,
      code: "UNSUPPORTED_MEDIA_TYPE",
    });
  }

  const clientIp = extractClientIp(request);
  const rateLimit = checkRateLimit(clientIp);
  if (!rateLimit.allowed) {
    return logAndRespondError({
      level: "warn",
      stage: "triage.rate_limited",
      message: "Too many triage requests. Please wait before trying again.",
      requestId,
      startedAt,
      status: 429,
      code: "RATE_LIMIT_EXCEEDED",
      headers: {
        "Retry-After": String(rateLimit.retryAfterSeconds),
        "X-RateLimit-Remaining": "0",
      },
    });
  }

  const parsed = await parseValidatedRequest(request, requestId, startedAt);
  if (!parsed.ok) {
    return parsed.response;
  }

  const validatedRequest = parsed.data;
  const cachedResponse = getCachedTriage(validatedRequest);
  if (cachedResponse) {
    logEvent("info", "Triage served from verified cache", {
      requestId,
      stage: "triage.cache_hit",
      latencyMs: Date.now() - startedAt,
      esiLevel: cachedResponse.esiLevel,
      verificationStatus: cachedResponse.verification.status,
    });
    return jsonNoStore(cachedResponse, {
      status: 200,
      requestId,
      headers: {
        "X-Cache": "HIT",
        "X-RateLimit-Remaining": String(rateLimit.remaining),
      },
    });
  }

  try {
    const extraction = await analyzeClinicalTriage(validatedRequest, request.signal);
    const verified = verifyClinicalTriage(extraction, validatedRequest);
    const fdaDrugAlerts = await verifyMedicationsWithOpenFda(
      extraction.extractedMedications,
      request.signal
    );
    const enrichedVerified =
      fdaDrugAlerts.length > 0
        ? {
            ...verified,
            verification: { ...verified.verification, fdaDrugAlerts },
          }
        : verified;
    const validatedResponse = VerifiedTriageResponseSchema.parse(enrichedVerified);

    setCachedTriage(validatedRequest, validatedResponse);

    logEvent("info", "Triage completed and verified", {
      requestId,
      stage: "triage.complete",
      latencyMs: Date.now() - startedAt,
      esiLevel: validatedResponse.esiLevel,
      verificationStatus: validatedResponse.verification.status,
      fdaAlertsCount: fdaDrugAlerts.length,
    });

    return jsonNoStore(validatedResponse, {
      status: 200,
      requestId,
      headers: {
        "X-Cache": "MISS",
        "X-RateLimit-Remaining": String(rateLimit.remaining),
      },
    });
  } catch (error) {
    if (error instanceof GeminiServiceError) {
      return logAndRespondError({
        level: error.statusCode === 499 ? "warn" : "error",
        stage: "triage.gemini_error",
        message: error.message,
        requestId,
        startedAt,
        status: error.statusCode,
        code: error.code,
      });
    }

    return logAndRespondError({
      level: "error",
      stage: "triage.internal_error",
      message: "An unexpected error occurred while processing the triage request.",
      requestId,
      startedAt,
      status: 500,
      code: "INTERNAL_ERROR",
    });
  }
}
