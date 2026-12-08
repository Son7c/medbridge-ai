import { afterEach, describe, expect, it, vi } from "vitest";
import { logEvent, redactSensitiveFields } from "@/lib/logger";

describe("logger and PII redaction", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("scrubs API keys, Bearer tokens, emails, phone numbers, and SSNs across nested payloads", () => {
    const fakeKey = `${"AI"}zaSyTestKey1234567890ABCDEFGHIJKLM`;
    const input = {
      note: `Key=${fakeKey} auth=Bearer tok_secret_123456 email=doc@clinic.org phone=+91-9876543210 ssn=123-45-6789`,
      nested: [{ contact: "nurse@hospital.in", mobile: "(415) 555-0199" }],
      err: new Error(`Upstream failed with ${fakeKey}`),
      safeNumber: 108,
    };

    const redacted = redactSensitiveFields(input);

    expect(redacted.note).not.toContain(fakeKey);
    expect(redacted.note).not.toContain("tok_secret_123456");
    expect(redacted.note).not.toContain("doc@clinic.org");
    expect(redacted.note).not.toContain("9876543210");
    expect(redacted.note).not.toContain("123-45-6789");
    expect(redacted.note).toContain("[REDACTED_API_KEY]");
    expect(redacted.note).toContain("Bearer [REDACTED_TOKEN]");
    expect(redacted.note).toContain("[REDACTED_EMAIL]");
    expect(redacted.note).toContain("[REDACTED_PHONE]");
    expect(redacted.note).toContain("[REDACTED_SSN]");
    expect(redacted.nested[0]?.contact).toBe("[REDACTED_EMAIL]");
    expect(redacted.nested[0]?.mobile).toBe("[REDACTED_PHONE]");
    expect((redacted.err as { message: string }).message).toContain("[REDACTED_API_KEY]");
    expect(redacted.safeNumber).toBe(108);
  });

  it("handles circular references and preserves short non-phone numbers", () => {
    const circular: Record<string, unknown> = {
      code: 415,
      hint: "Call 108",
      empty: null,
    };
    circular.self = circular;

    const redacted = redactSensitiveFields(circular);
    expect(redacted.self).toBe("[Circular]");
    expect(redacted.hint).toBe("Call 108");
    expect(redacted.empty).toBeNull();
  });

  it("emits structured JSON logs with timestamp, requestId, stage, and latencyMs", () => {
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    logEvent("info", "Triage completed for user@test.com", {
      requestId: "req-123",
      stage: "triage.complete",
      latencyMs: 42,
      status: 200,
    });
    const numericUuid = "6808e9ae-7125-4add-a000-f5a987654321";
    logEvent("warn", "Rate limit hit from 555-123-4567", {
      requestId: numericUuid,
      stage: "triage.rate_limit",
      latencyMs: 1,
    });
    logEvent("error", "Upstream error Bearer secretToken123456", {
      requestId: "req-125",
      stage: "triage.error",
      latencyMs: 150,
    });

    expect(infoSpy).toHaveBeenCalledTimes(1);
    const infoParsed = JSON.parse(String(infoSpy.mock.calls[0]?.[0])) as Record<string, unknown>;
    expect(infoParsed).toMatchObject({
      level: "info",
      message: "Triage completed for [REDACTED_EMAIL]",
      requestId: "req-123",
      stage: "triage.complete",
      latencyMs: 42,
      status: 200,
    });
    expect(Date.parse(String(infoParsed.timestamp))).not.toBeNaN();

    expect(warnSpy).toHaveBeenCalledTimes(1);
    const warnParsed = JSON.parse(String(warnSpy.mock.calls[0]?.[0])) as Record<string, unknown>;
    expect(warnParsed.requestId).toBe(numericUuid);
    expect(warnParsed.message).toBe("Rate limit hit from [REDACTED_PHONE]");

    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(String(errorSpy.mock.calls[0]?.[0])).toContain("Bearer [REDACTED_TOKEN]");
  });
});
