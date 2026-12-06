export interface RateLimitResult {
  readonly allowed: boolean;
  readonly remaining: number;
  readonly retryAfterSeconds: number;
}

export interface RateLimitOptions {
  readonly maxRequests?: number;
  readonly windowMs?: number;
}

export const DEFAULT_RATE_LIMIT_MAX = 15;
export const DEFAULT_RATE_LIMIT_WINDOW_MS = 60_000;
const MAX_TRACKED_KEYS = 2000;

const requestLogStore = new Map<string, number[]>();
let lastPruneTimestamp = 0;

function pruneStaleEntries(now: number, windowMs: number): void {
  for (const [entryKey, timestamps] of requestLogStore.entries()) {
    const active = timestamps.filter((ts) => now - ts < windowMs);
    if (active.length === 0) {
      requestLogStore.delete(entryKey);
    } else if (active.length !== timestamps.length) {
      requestLogStore.set(entryKey, active);
    }
  }
  lastPruneTimestamp = now;
}

function evictOldestIfAtCapacity(incomingKey: string): void {
  if (
    requestLogStore.has(incomingKey) ||
    requestLogStore.size < MAX_TRACKED_KEYS
  ) {
    return;
  }
  const oldestKey = requestLogStore.keys().next().value;
  if (oldestKey !== undefined) {
    requestLogStore.delete(oldestKey);
  }
}

/**
 * Evaluates and records a request against a memory-bounded sliding-window rate limiter.
 *
 * @param key - Client identifier (typically normalized IP address).
 * @param options - Optional window size and request quota overrides.
 * @returns Quota decision including remaining allowance and Retry-After seconds.
 */
export function checkRateLimit(
  key: string,
  options: RateLimitOptions = {}
): RateLimitResult {
  const maxRequests = options.maxRequests ?? DEFAULT_RATE_LIMIT_MAX;
  const windowMs = options.windowMs ?? DEFAULT_RATE_LIMIT_WINDOW_MS;
  const now = Date.now();
  const normalizedKey = key.trim() || "anonymous";

  if (
    now - lastPruneTimestamp >= windowMs ||
    requestLogStore.size >= MAX_TRACKED_KEYS
  ) {
    pruneStaleEntries(now, windowMs);
  }

  const activeTimestamps = (requestLogStore.get(normalizedKey) ?? []).filter(
    (ts) => now - ts < windowMs
  );

  if (activeTimestamps.length >= maxRequests) {
    const oldestActive = activeTimestamps[0];
    const retryAfterMs =
      oldestActive !== undefined
        ? Math.max(1000, oldestActive + windowMs - now)
        : windowMs;

    requestLogStore.delete(normalizedKey);
    requestLogStore.set(normalizedKey, activeTimestamps);

    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
    };
  }

  evictOldestIfAtCapacity(normalizedKey);
  activeTimestamps.push(now);
  requestLogStore.delete(normalizedKey);
  requestLogStore.set(normalizedKey, activeTimestamps);

  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - activeTimestamps.length),
    retryAfterSeconds: 0,
  };
}

/**
 * Clears all tracked rate-limit buckets. Intended for deterministic unit tests.
 */
export function resetRateLimiter(): void {
  requestLogStore.clear();
  lastPruneTimestamp = 0;
}
