"use client";

import { useSyncExternalStore } from "react";

export interface DraftSnapshot {
  readonly rawInput: string;
  readonly ageInput: string;
  readonly allergiesInput: string;
  readonly medicationsInput: string;
}

const DRAFT_STORAGE_KEY = "medbridge.intake.draft.v1";

export const EMPTY_DRAFT: DraftSnapshot = {
  rawInput: "",
  ageInput: "",
  allergiesInput: "",
  medicationsInput: "",
};

let cachedRawString: string | null = null;
let cachedDraft: DraftSnapshot = EMPTY_DRAFT;
const draftListeners = new Set<() => void>();

function readDraftFromStorage(): DraftSnapshot {
  if (typeof window === "undefined") {
    return EMPTY_DRAFT;
  }
  try {
    const raw = window.sessionStorage.getItem(DRAFT_STORAGE_KEY);
    if (raw === cachedRawString) {
      return cachedDraft;
    }
    cachedRawString = raw;
    if (!raw) {
      cachedDraft = EMPTY_DRAFT;
      return cachedDraft;
    }
    const parsed = JSON.parse(raw) as Partial<DraftSnapshot>;
    cachedDraft = {
      rawInput: typeof parsed.rawInput === "string" ? parsed.rawInput : "",
      ageInput: typeof parsed.ageInput === "string" ? parsed.ageInput : "",
      allergiesInput:
        typeof parsed.allergiesInput === "string" ? parsed.allergiesInput : "",
      medicationsInput:
        typeof parsed.medicationsInput === "string"
          ? parsed.medicationsInput
          : "",
    };
  } catch {
    cachedRawString = null;
    cachedDraft = EMPTY_DRAFT;
  }
  return cachedDraft;
}

function subscribeDraft(listener: () => void): () => void {
  draftListeners.add(listener);
  return () => {
    draftListeners.delete(listener);
  };
}

function getServerDraftSnapshot(): DraftSnapshot {
  return EMPTY_DRAFT;
}

export function setDraftSnapshot(next: DraftSnapshot): void {
  cachedDraft = next;
  try {
    const hasAny =
      next.rawInput.length > 0 ||
      next.ageInput.length > 0 ||
      next.allergiesInput.length > 0 ||
      next.medicationsInput.length > 0;
    if (hasAny) {
      const serialized = JSON.stringify(next);
      cachedRawString = serialized;
      window.sessionStorage.setItem(DRAFT_STORAGE_KEY, serialized);
    } else {
      cachedRawString = null;
      window.sessionStorage.removeItem(DRAFT_STORAGE_KEY);
    }
  } catch {
    // Ignore storage restriction errors
  }
  for (const listener of draftListeners) {
    listener();
  }
}

export function validateAgeString(rawAge: string): string | null {
  const trimmed = rawAge.trim();
  if (!trimmed) {
    return null;
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 130) {
    return "Enter an age between 0 and 130.";
  }
  return null;
}

export function useIntakeDraft() {
  const draft = useSyncExternalStore(
    subscribeDraft,
    readDraftFromStorage,
    getServerDraftSnapshot
  );

  return {
    draft,
    setDraftSnapshot,
    ageError: validateAgeString(draft.ageInput),
  };
}
