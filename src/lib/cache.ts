import { createHash } from "node:crypto";
import type { TriageRequest, VerifiedTriageResponse } from "@/schemas/triage";

export const MAX_CACHE_ENTRIES = 50;
export const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

interface CacheEntry {
  readonly value: VerifiedTriageResponse;
  readonly expiresAt: number;
}

const triageCacheStore = new Map<string, CacheEntry>();

function normalizeStringList(items: readonly string[] | undefined): string[] {
  if (!items || items.length === 0) {
    return [];
  }
  return items
    .map((item) => item.trim().toLowerCase())
    .filter((item) => item.length > 0)
    .sort();
}

/**
 * Computes a deterministic SHA-256 hash key for a normalized triage request.
 */
function buildCacheKey(request: TriageRequest): string {
  const normalizedPayload = {
    rawInput: request.rawInput.trim(),
    attachments: (request.attachments ?? []).map((attachment) => ({
      mimeType: attachment.mimeType,
      base64Data: attachment.base64Data.trim(),
      fileName: attachment.fileName?.trim() ?? null,
    })),
    patientContext: {
      age: request.patientContext?.age ?? null,
      knownAllergies: normalizeStringList(
        request.patientContext?.knownAllergies
      ),
      currentMedications: normalizeStringList(
        request.patientContext?.currentMedications
      ),
    },
  };

  return createHash("sha256")
    .update(JSON.stringify(normalizedPayload))
    .digest("hex");
}

function pruneExpiredEntries(now: number): void {
  for (const [key, entry] of triageCacheStore.entries()) {
    if (now >= entry.expiresAt) {
      triageCacheStore.delete(key);
    }
  }
}

/**
 * Retrieves a cached verified triage response if present and within the 5-minute TTL.
 */
export function getCachedTriage(
  request: TriageRequest
): VerifiedTriageResponse | null {
  const key = buildCacheKey(request);
  const entry = triageCacheStore.get(key);
  if (!entry) {
    return null;
  }

  const now = Date.now();
  if (now >= entry.expiresAt) {
    triageCacheStore.delete(key);
    return null;
  }

  // Refresh LRU order on cache hit
  triageCacheStore.delete(key);
  triageCacheStore.set(key, entry);

  return structuredClone(entry.value);
}

/**
 * Stores a verified triage response in the bounded LRU + TTL cache (max 50 entries).
 */
export function setCachedTriage(
  request: TriageRequest,
  response: VerifiedTriageResponse
): void {
  const now = Date.now();
  pruneExpiredEntries(now);

  const key = buildCacheKey(request);
  if (triageCacheStore.has(key)) {
    triageCacheStore.delete(key);
  }

  while (triageCacheStore.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = triageCacheStore.keys().next().value;
    if (oldestKey === undefined) {
      break;
    }
    triageCacheStore.delete(oldestKey);
  }

  triageCacheStore.set(key, {
    value: structuredClone(response),
    expiresAt: now + CACHE_TTL_MS,
  });
}

/**
 * Clears all cached triage entries.
 */
export function clearTriageCache(): void {
  triageCacheStore.clear();
}
