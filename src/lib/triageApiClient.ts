import {
  type TriageRequest,
  VerifiedTriageResponseSchema,
  type VerifiedTriageResponse,
} from "@/schemas/triage";

interface ApiErrorDetails {
  readonly formErrors?: readonly string[];
  readonly fieldErrors?: Readonly<Record<string, readonly string[] | undefined>>;
}

interface ApiErrorShape {
  readonly error?: {
    readonly code?: string;
    readonly message?: string;
    readonly details?: ApiErrorDetails;
  };
}

function extractValidationDetail(errorBody: ApiErrorShape | null): string | undefined {
  const details = errorBody?.error?.details;
  if (!details) {
    return undefined;
  }
  const formError = details.formErrors?.find((msg) => msg.trim().length > 0)?.trim();
  if (formError) {
    return formError;
  }
  if (details.fieldErrors) {
    for (const messages of Object.values(details.fieldErrors)) {
      const fieldError = messages?.find((msg) => msg.trim().length > 0)?.trim();
      if (fieldError) {
        return fieldError;
      }
    }
  }
  return undefined;
}

export interface SubmitTriageResult {
  readonly ok: true;
  readonly data: VerifiedTriageResponse;
  readonly cacheStatus: "HIT" | "MISS" | null;
}

export interface SubmitTriageFailure {
  readonly ok: false;
  readonly aborted: boolean;
  readonly errorMessage: string | null;
}

export function formatApiErrorMessage(
  status: number,
  retryAfterHeader: string | null,
  parsedMessage?: string
): string {
  if (status === 429) {
    return retryAfterHeader
      ? `Rate limit exceeded. Please wait ${retryAfterHeader} seconds before retrying.`
      : "Rate limit exceeded. Please wait briefly before retrying.";
  }
  if (status === 504) {
    return (
      parsedMessage ??
      "Clinical analysis timed out. Please retry or call 108 / 112 if this is an emergency."
    );
  }
  if (status === 502) {
    return (
      parsedMessage ??
      "Clinical AI service returned an invalid response. Please try again."
    );
  }
  return (
    parsedMessage ??
    "Unable to process triage request. Check your input and retry."
  );
}

export async function submitTriageRequest(
  payload: TriageRequest,
  signal: AbortSignal
): Promise<SubmitTriageResult | SubmitTriageFailure> {
  try {
    const response = await fetch("/api/triage", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal,
    });

    if (!response.ok) {
      let errorBody: ApiErrorShape | null = null;
      try {
        errorBody = (await response.json()) as ApiErrorShape;
      } catch {
        errorBody = null;
      }
      const parsedReason =
        response.status === 400
          ? (extractValidationDetail(errorBody) ?? errorBody?.error?.message)
          : errorBody?.error?.message;
      return {
        ok: false,
        aborted: false,
        errorMessage: formatApiErrorMessage(
          response.status,
          response.headers.get("Retry-After"),
          parsedReason
        ),
      };
    }

    const validated = VerifiedTriageResponseSchema.safeParse(await response.json());
    if (!validated.success) {
      return {
        ok: false,
        aborted: false,
        errorMessage: "Received an unexpected triage response format from the server.",
      };
    }

    const headerCache = response.headers.get("X-Cache");
    return {
      ok: true,
      data: validated.data,
      cacheStatus: headerCache === "HIT" || headerCache === "MISS" ? headerCache : null,
    };
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      return { ok: false, aborted: true, errorMessage: null };
    }
    return {
      ok: false,
      aborted: false,
      errorMessage:
        "Network error while contacting the triage verification service. Please retry.",
    };
  }
}
