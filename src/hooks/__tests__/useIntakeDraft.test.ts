import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  EMPTY_DRAFT,
  setDraftSnapshot,
  useIntakeDraft,
  validateAgeString,
} from "@/hooks/useIntakeDraft";

describe("useIntakeDraft", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    setDraftSnapshot(EMPTY_DRAFT);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("validates age strings across empty, valid, out-of-range, and non-numeric values", () => {
    expect(validateAgeString("")).toBeNull();
    expect(validateAgeString("0")).toBeNull();
    expect(validateAgeString("130")).toBeNull();
    expect(validateAgeString("-1")).toMatch(/between 0 and 130/i);
    expect(validateAgeString("131")).toMatch(/between 0 and 130/i);
    expect(validateAgeString("abc")).toMatch(/between 0 and 130/i);
  });

  it("handles corrupt sessionStorage JSON and storage write errors gracefully", () => {
    window.sessionStorage.setItem("medbridge.intake.draft.v1", "{bad-json");
    const { result, unmount } = renderHook(() => useIntakeDraft());
    expect(result.current.draft).toEqual(EMPTY_DRAFT);

    window.sessionStorage.setItem(
      "medbridge.intake.draft.v1",
      JSON.stringify({ rawInput: 123, ageInput: "45" })
    );
    act(() => {
      setDraftSnapshot({
        rawInput: "Mild cough",
        ageInput: "45",
        allergiesInput: "",
        medicationsInput: "",
      });
    });
    expect(result.current.draft.rawInput).toBe("Mild cough");

    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    act(() => {
      setDraftSnapshot({
        rawInput: "Still updates memory snapshot",
        ageInput: "46",
        allergiesInput: "",
        medicationsInput: "",
      });
    });
    expect(result.current.draft.rawInput).toBe("Still updates memory snapshot");
    unmount();
  });

  it("reads partial JSON fields safely via fallback defaults", () => {
    window.sessionStorage.setItem(
      "medbridge.intake.draft.v1",
      JSON.stringify({ rawInput: "Partial note" })
    );
    const { result } = renderHook(() => useIntakeDraft());
    expect(result.current.draft).toEqual({
      rawInput: "Partial note",
      ageInput: "",
      allergiesInput: "",
      medicationsInput: "",
    });
  });
});
