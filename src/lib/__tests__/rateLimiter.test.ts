import { afterEach, describe, expect, it, vi } from "vitest";
import { checkRateLimit, resetRateLimiter } from "@/lib/rateLimiter";

describe("rateLimiter", () => {
  afterEach(() => {
    resetRateLimiter();
    vi.useRealTimers();
  });

  it("allows up to 15 requests per 60 seconds and blocks the 16th with retryAfterSeconds", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-06T10:00:00.000Z"));

    for (let i = 1; i <= 15; i += 1) {
      const result = checkRateLimit("198.51.100.10");
      expect(result.allowed).toBe(true);
      expect(result.remaining).toBe(15 - i);
      expect(result.retryAfterSeconds).toBe(0);
    }

    const blocked = checkRateLimit("198.51.100.10");
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(1);
    expect(blocked.retryAfterSeconds).toBeLessThanOrEqual(60);
  });

  it("resets allowance after the sliding window expires", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-06T10:00:00.000Z"));

    for (let i = 0; i < 15; i += 1) {
      expect(checkRateLimit("198.51.100.20").allowed).toBe(true);
    }
    expect(checkRateLimit("198.51.100.20").allowed).toBe(false);

    vi.advanceTimersByTime(60_001);

    const afterWindow = checkRateLimit("198.51.100.20");
    expect(afterWindow.allowed).toBe(true);
    expect(afterWindow.remaining).toBe(14);
  });

  it("isolates rate limits across distinct client keys and prunes stale entries", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-06T10:00:00.000Z"));

    for (let i = 0; i < 15; i += 1) {
      checkRateLimit("198.51.100.1");
    }
    expect(checkRateLimit("198.51.100.1").allowed).toBe(false);
    expect(checkRateLimit("198.51.100.2").allowed).toBe(true);

    vi.advanceTimersByTime(61_000);
    // Trigger stale pruning with new keys
    expect(checkRateLimit("198.51.100.3").allowed).toBe(true);
    expect(checkRateLimit("198.51.100.1").allowed).toBe(true);
  });

  it("normalizes blank keys to anonymous and bounds total tracked keys to 2000", () => {
    const anon = checkRateLimit("   ");
    expect(anon.allowed).toBe(true);
    expect(anon.remaining).toBe(14);

    for (let i = 0; i < 2005; i += 1) {
      expect(checkRateLimit(`client-ip-${i}`).allowed).toBe(true);
    }
    // Evicted key restarts cleanly with full allowance
    expect(checkRateLimit("client-ip-0").remaining).toBe(14);
  });
});
