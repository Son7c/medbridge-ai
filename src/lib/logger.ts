import "server-only";

export type LogLevel = "info" | "warn" | "error";

export interface LogContext {
  readonly requestId: string;
  readonly stage: string;
  readonly latencyMs?: number;
  readonly [key: string]: unknown;
}

const GOOGLE_API_KEY_PATTERN = new RegExp(`${"AI"}${"za"}[0-9A-Za-z_-]{20,}`, "g");
const BEARER_TOKEN_PATTERN = /\bBearer\s+[A-Za-z0-9\-._~+/]+=*/gi;
const EMAIL_PATTERN = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const SSN_PATTERN = /\b\d{3}-\d{2}-\d{4}\b/g;
const PHONE_PATTERN =
  /(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)|\d{2,4})[\s.-]?\d{3,4}[\s.-]?\d{3,4}\b/g;

function redactString(value: string): string {
  return value
    .replace(GOOGLE_API_KEY_PATTERN, "[REDACTED_API_KEY]")
    .replace(BEARER_TOKEN_PATTERN, "Bearer [REDACTED_TOKEN]")
    .replace(EMAIL_PATTERN, "[REDACTED_EMAIL]")
    .replace(SSN_PATTERN, "[REDACTED_SSN]")
    .replace(PHONE_PATTERN, (match) => {
      const digits = match.replace(/\D/g, "");
      return digits.length >= 7 ? "[REDACTED_PHONE]" : match;
    });
}

function redactRecursive(value: unknown, seen: WeakSet<object>): unknown {
  if (typeof value === "string") {
    return redactString(value);
  }
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (value instanceof Error) {
    return {
      name: value.name,
      message: redactString(value.message),
    };
  }
  if (seen.has(value)) {
    return "[Circular]";
  }
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => redactRecursive(item, seen));
  }

  const output: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    output[key] = redactRecursive(entry, seen);
  }
  return output;
}

/**
 * Recursively scrubs API keys, Bearer tokens, email addresses, SSNs, and phone numbers
 * from strings, arrays, Errors, and plain metadata objects.
 */
export function redactSensitiveFields<T>(input: T): T {
  return redactRecursive(input, new WeakSet()) as T;
}

/**
 * Emits a structured JSON log line with PII/secret redaction and standardized telemetry fields.
 */
export function logEvent(level: LogLevel, message: string, context: LogContext): void {
  const sanitizedMessage = redactString(message);
  const { requestId, ...restContext } = context;
  const sanitizedContext = redactSensitiveFields(restContext);
  const payload = {
    timestamp: new Date().toISOString(),
    level,
    message: sanitizedMessage,
    requestId,
    ...sanitizedContext,
  };
  const serialized = JSON.stringify(payload);

  if (level === "error") {
    console.error(serialized);
    return;
  }
  if (level === "warn") {
    console.warn(serialized);
    return;
  }
  console.info(serialized);
}
