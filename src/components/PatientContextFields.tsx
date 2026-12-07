"use client";

import { type RefObject, useId } from "react";
import { QUICK_ALLERGY_CHIPS } from "@/data/triageConstants";

export interface PatientContextFieldsProps {
  readonly ageInput: string;
  readonly onAgeInputChange: (value: string) => void;
  readonly ageError: string | null;
  readonly ageInputRef: RefObject<HTMLInputElement | null>;
  readonly allergiesInput: string;
  readonly onAllergiesInputChange: (value: string) => void;
  readonly medicationsInput: string;
  readonly onMedicationsInputChange: (value: string) => void;
  readonly isSubmitting: boolean;
}

export function PatientContextFields({
  ageInput,
  onAgeInputChange,
  ageError,
  ageInputRef,
  allergiesInput,
  onAllergiesInputChange,
  medicationsInput,
  onMedicationsInputChange,
  isSubmitting,
}: PatientContextFieldsProps) {
  const ageId = useId();
  const ageErrorId = useId();
  const allergiesId = useId();
  const medicationsId = useId();

  const handleToggleAllergyChip = (chip: string) => {
    if (chip === "NKDA (None)") {
      onAllergiesInputChange("");
      return;
    }
    const existing = allergiesInput
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const hasChip = existing.some((item) => item.toLowerCase() === chip.toLowerCase());
    const next = hasChip
      ? existing.filter((item) => item.toLowerCase() !== chip.toLowerCase())
      : [...existing, chip];
    onAllergiesInputChange(next.join(", "));
  };

  return (
    <fieldset className="border-t border-[#D6D1C7] pt-4">
      <legend className="text-xs font-semibold uppercase tracking-[0.06em] text-[#52525B]">
        Patient Context (Optional · Improves Allergy Check)
      </legend>

      <div className="mt-2.5 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        <div>
          <label htmlFor={ageId} className="block text-xs font-semibold text-[#18181B]">
            Age (years)
          </label>
          <input
            ref={ageInputRef}
            id={ageId}
            name="age"
            type="number"
            inputMode="numeric"
            min={0}
            max={130}
            value={ageInput}
            onChange={(e) => onAgeInputChange(e.target.value)}
            aria-invalid={Boolean(ageError)}
            aria-describedby={ageError ? ageErrorId : undefined}
            placeholder="e.g. 58…"
            autoComplete="off"
            className={`mt-1 block w-full rounded-md border bg-[#F6F4EF]/75 px-3 py-2 text-sm tabular-nums text-[#18181B] placeholder:text-[#52525B] focus-visible:bg-[#FDFCF9] focus-visible:outline-none focus-visible:ring-2 ${
              ageError
                ? "border-[#991B1B] focus-visible:ring-[#991B1B]/25"
                : "border-[#D6D1C7] focus-visible:border-[#0F766E] focus-visible:ring-[#0F766E]/25"
            }`}
          />
          {ageError && (
            <p id={ageErrorId} role="alert" className="mt-1 text-xs font-medium text-[#991B1B]">
              {ageError}
            </p>
          )}
        </div>

        <div>
          <label htmlFor={medicationsId} className="block text-xs font-semibold text-[#18181B]">
            Current Medications
          </label>
          <input
            id={medicationsId}
            name="currentMedications"
            type="text"
            value={medicationsInput}
            onChange={(e) => onMedicationsInputChange(e.target.value)}
            placeholder="e.g. Metformin, Atorvastatin…"
            autoComplete="off"
            className="mt-1 block w-full rounded-md border border-[#D6D1C7] bg-[#F6F4EF]/75 px-3 py-2 text-sm text-[#18181B] placeholder:text-[#52525B] focus-visible:border-[#0F766E] focus-visible:bg-[#FDFCF9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]/25"
          />
        </div>
      </div>

      <div className="mt-3.5">
        <label htmlFor={allergiesId} className="block text-xs font-semibold text-[#18181B]">
          Known Allergies
        </label>
        <input
          id={allergiesId}
          name="knownAllergies"
          type="text"
          value={allergiesInput}
          onChange={(e) => onAllergiesInputChange(e.target.value)}
          placeholder="e.g. Penicillin, Sulfa, NSAIDs…"
          autoComplete="off"
          className="mt-1 block w-full rounded-md border border-[#D6D1C7] bg-[#F6F4EF]/75 px-3 py-2 text-sm text-[#18181B] placeholder:text-[#52525B] focus-visible:border-[#0F766E] focus-visible:bg-[#FDFCF9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]/25"
        />
        <div
          role="group"
          aria-label="Quick allergy presets"
          className="mt-2 flex flex-wrap gap-1.5"
        >
          {QUICK_ALLERGY_CHIPS.map((chip) => {
            const isActive =
              chip === "NKDA (None)"
                ? allergiesInput.trim().length === 0
                : allergiesInput
                    .toLowerCase()
                    .split(",")
                    .map((s) => s.trim())
                    .includes(chip.toLowerCase());
            return (
              <button
                key={chip}
                type="button"
                aria-pressed={isActive}
                onClick={() => handleToggleAllergyChip(chip)}
                disabled={isSubmitting}
                className={`min-h-[32px] rounded border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] disabled:opacity-50 ${
                  isActive
                    ? "border-[#0F766E] bg-[#F0FDFA] text-[#0F766E]"
                    : "border-[#D6D1C7] bg-[#F6F4EF]/75 text-[#52525B] hover:border-[#18181B]/40 hover:text-[#18181B]"
                }`}
              >
                {chip}
              </button>
            );
          })}
        </div>
      </div>
    </fieldset>
  );
}
