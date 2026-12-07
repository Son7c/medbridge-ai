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

export const maxDuration = 60;
export const MAX_REQUEST_BODY_BYTES = 18 * 1024 * 1024; // ~3 x 4 MB base64 + metadata overhead

function extractClientIp(request: NextRequest): string {
  const forwardedFor = request.headers.get("x-forwarded-for");
  if (forwardedFor) {
    const firstHop = forwardedFor.split(",")[0]?.trim();
    if (firstHop) {
      return firstHop;
    }
  }

  const realIp = request.headers.get("x-real-ip")?.trim();
  return realIp || "anonymous";
}

/**
 * Processes multimodal clinical triage requests through rate limiting, schema validation,
 * bounded response caching, Gemini structured extraction, and deterministic verification.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const clientIp = extractClientIp(request);
  const rateLimit = checkRateLimit(clientIp);

  if (!rateLimit.allowed) {
    return NextResponse.json(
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

  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader) {
    const declaredBytes = Number.parseInt(contentLengthHeader, 10);
    if (Number.isFinite(declaredBytes) && declaredBytes > MAX_REQUEST_BODY_BYTES) {
      return NextResponse.json(
        {
          error: {
            code: "PAYLOAD_TOO_LARGE",
            message: "Request body exceeds the maximum allowed payload size.",
          },
        },
        { status: 413 }
      );
    }
  }

  let rawBody: unknown;
  try {
    const rawText = await request.text();
    if (Buffer.byteLength(rawText, "utf8") > MAX_REQUEST_BODY_BYTES) {
      return NextResponse.json(
        {
          error: {
            code: "PAYLOAD_TOO_LARGE",
            message: "Request body exceeds the maximum allowed payload size.",
          },
        },
        { status: 413 }
      );
    }
    rawBody = JSON.parse(rawText) as unknown;
  } catch {
    return NextResponse.json(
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
    return NextResponse.json(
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
    return NextResponse.json(cachedResponse, {
      status: 200,
      headers: {
        "X-Cache": "HIT",
        "X-RateLimit-Remaining": String(rateLimit.remaining),
      },
    });
  }

  try {
    const extraction = await analyzeClinicalTriage(validatedRequest);
    const verified = verifyClinicalTriage(extraction, validatedRequest);
    const validatedResponse = VerifiedTriageResponseSchema.parse(verified);

    setCachedTriage(validatedRequest, validatedResponse);

    return NextResponse.json(validatedResponse, {
      status: 200,
      headers: {
        "X-Cache": "MISS",
        "X-RateLimit-Remaining": String(rateLimit.remaining),
      },
    });
  } catch (error) {
    if (error instanceof GeminiServiceError) {
      return NextResponse.json(
        {
          error: {
            code: error.code,
            message: error.message,
          },
        },
        { status: error.statusCode }
      );
    }

    return NextResponse.json(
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
