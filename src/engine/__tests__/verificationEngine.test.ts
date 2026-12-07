import { describe, expect, it } from "vitest";
import { verifyClinicalTriage } from "@/engine/verificationEngine";
import {
  type ClinicalExtraction,
  type TriageRequest,
  VerifiedTriageResponseSchema,
} from "@/schemas/triage";

function makeBaseExtraction(overrides: Partial<ClinicalExtraction> = {}): ClinicalExtraction {
  return {
    chiefComplaint: "Mild ankle sprain",
    symptoms: ["ankle swelling", "pain on weight bearing"],
    extractedMedications: ["Paracetamol"],
    extractedAllergies: [],
    vitalRedFlags: [],
    esiLevel: 4,
    immediateActions: [
      {
        step: 1,
        instruction: "Rest, ice, and elevate the ankle.",
        urgency: "STANDARD",
      },
    ],
    emergencyDispatchScript:
      "Stable musculoskeletal injury; no ambulance required unless neurovascular compromise develops.",
    hospitalHandoffSummary:
      "S: Ankle pain after twist. B: Healthy. A: Stable ESI 4. R: Orthopedic/urgent care X-ray.",
    confidenceScore: 0.9,
    ...overrides,
  };
}

function makeBaseRequest(overrides: Partial<TriageRequest> = {}): TriageRequest {
  return {
    rawInput: "Twisted my ankle while walking; mild swelling, able to talk comfortably.",
    ...overrides,
  };
}

describe("verifyClinicalTriage", () => {
  it("returns VERIFIED for a clean triage without allergies, red flags, or low confidence", () => {
    const result = verifyClinicalTriage(makeBaseExtraction(), makeBaseRequest());

    expect(result.esiLevel).toBe(4);
    expect(result.verification.status).toBe("VERIFIED");
    expect(result.verification.warnings).toEqual([]);
    expect(result.verification.allergyConflicts).toEqual([]);
    expect(result.verification.redFlagOverrides).toEqual([]);
    expect(result.verification.disclaimer).toMatch(/108/);
    expect(result.verification.disclaimer).toMatch(/112/);
    expect(Date.parse(result.verification.verifiedAt)).not.toBeNaN();
  });

  it("detects drug-class allergy conflicts (Penicillin allergy vs Amoxicillin) across patientContext and immediateActions", () => {
    const extraction = makeBaseExtraction({
      extractedMedications: ["Amoxicillin 500mg"],
      immediateActions: [
        {
          step: 1,
          instruction: "Start Augmentin if fever persists.",
          urgency: "URGENT",
        },
      ],
    });
    const request = makeBaseRequest({
      rawInput: "Sore throat and ear pain for two days",
      patientContext: {
        knownAllergies: ["Penicillin"],
      },
    });

    const result = verifyClinicalTriage(extraction, request);

    expect(result.verification.allergyConflicts.length).toBeGreaterThanOrEqual(2);
    expect(
      result.verification.allergyConflicts.some(
        (c) => /penicillin/i.test(c) && /amoxicillin/i.test(c)
      )
    ).toBe(true);
    expect(
      result.verification.allergyConflicts.some(
        (c) => /penicillin/i.test(c) && /augmentin/i.test(c)
      )
    ).toBe(true);
    expect(result.verification.status).toBe("FLAGGED_FOR_REVIEW");
  });

  it("detects NSAID and Sulfa drug-class allergy conflicts from extraction.extractedAllergies", () => {
    const extraction = makeBaseExtraction({
      extractedAllergies: ["NSAIDs", "Sulfa"],
      extractedMedications: ["Ibuprofen", "Bactrim"],
    });
    const request = makeBaseRequest({
      rawInput: "UTI symptoms and joint ache",
    });

    const result = verifyClinicalTriage(extraction, request);

    expect(result.verification.allergyConflicts.some((c) => /ibuprofen/i.test(c))).toBe(true);
    expect(result.verification.allergyConflicts.some((c) => /bactrim/i.test(c))).toBe(true);
    expect(result.verification.status).toBe("FLAGGED_FOR_REVIEW");
  });

  it("deterministically overrides ESI to Level 1 with CRITICAL_OVERRIDE when AI under-triages chest pain + sweating", () => {
    const extraction = makeBaseExtraction({
      chiefComplaint: "Indigestion and chest discomfort",
      symptoms: ["chest pain", "profuse sweating"],
      esiLevel: 3,
      confidenceScore: 0.92,
    });
    const request = makeBaseRequest({
      rawInput: "Crushing chest pain radiating to left arm with cold sweats",
    });

    const result = verifyClinicalTriage(extraction, request);

    expect(result.esiLevel).toBe(1);
    expect(result.verification.status).toBe("CRITICAL_OVERRIDE");
    expect(result.verification.redFlagOverrides.length).toBeGreaterThan(0);
  });

  it("overrides ESI to Level 1 for stroke FAST signs, severe bleeding, anaphylaxis, and SpO2 < 90%", () => {
    const strokeResult = verifyClinicalTriage(
      makeBaseExtraction({ esiLevel: 2, symptoms: ["facial droop", "slurred speech"] }),
      makeBaseRequest({ rawInput: "Sudden facial droop and slurred speech" })
    );
    expect(strokeResult.esiLevel).toBe(1);
    expect(strokeResult.verification.status).toBe("CRITICAL_OVERRIDE");

    const hypoxiaResult = verifyClinicalTriage(
      makeBaseExtraction({ esiLevel: 3, vitalRedFlags: ["SpO2 84% on room air"] }),
      makeBaseRequest({ rawInput: "Short of breath, pulse ox reads 84%" })
    );
    expect(hypoxiaResult.esiLevel).toBe(1);
    expect(hypoxiaResult.verification.status).toBe("CRITICAL_OVERRIDE");

    const anaphylaxisResult = verifyClinicalTriage(
      makeBaseExtraction({ esiLevel: 2, symptoms: ["throat swelling", "hives"] }),
      makeBaseRequest({ rawInput: "Peanut exposure now has throat swelling" })
    );
    expect(anaphylaxisResult.esiLevel).toBe(1);
    expect(anaphylaxisResult.verification.status).toBe("CRITICAL_OVERRIDE");
  });

  it("flags low-confidence extractions (< 0.65) as FLAGGED_FOR_REVIEW with a warning", () => {
    const extraction = makeBaseExtraction({
      confidenceScore: 0.58,
      esiLevel: 3,
    });
    const request = makeBaseRequest({
      rawInput: "Vague abdominal discomfort since yesterday",
    });

    const result = verifyClinicalTriage(extraction, request);

    expect(result.esiLevel).toBe(3);
    expect(result.verification.status).toBe("FLAGGED_FOR_REVIEW");
    expect(result.verification.warnings.length).toBeGreaterThan(0);
  });

  it("preserves CRITICAL_OVERRIDE over FLAGGED_FOR_REVIEW when both a red flag override and low confidence occur", () => {
    const extraction = makeBaseExtraction({
      esiLevel: 3,
      confidenceScore: 0.4,
      symptoms: ["unresponsive"],
    });
    const request = makeBaseRequest({
      rawInput: "Patient collapsed and is unresponsive",
    });

    const result = verifyClinicalTriage(extraction, request);

    expect(result.esiLevel).toBe(1);
    expect(result.verification.status).toBe("CRITICAL_OVERRIDE");
    expect(result.verification.redFlagOverrides.length).toBeGreaterThan(0);
    expect(result.verification.warnings.length).toBeGreaterThan(0);
    expect(VerifiedTriageResponseSchema.safeParse(result).success).toBe(true);
  });

  it("detects direct unmapped allergy matches and keeps status VERIFIED when ESI 1 was already assigned", () => {
    const directAllergyResult = verifyClinicalTriage(
      makeBaseExtraction({
        extractedMedications: ["Lidocaine 2%"],
      }),
      makeBaseRequest({
        patientContext: { knownAllergies: ["Lidocaine allergy"] },
      })
    );
    expect(directAllergyResult.verification.allergyConflicts).toHaveLength(1);
    expect(directAllergyResult.verification.status).toBe("FLAGGED_FOR_REVIEW");
    expect(VerifiedTriageResponseSchema.safeParse(directAllergyResult).success).toBe(true);

    const alreadyEsi1Result = verifyClinicalTriage(
      makeBaseExtraction({
        esiLevel: 1,
        symptoms: ["severe bleeding"],
      }),
      makeBaseRequest({
        rawInput: "Severe bleeding from deep laceration",
      })
    );
    expect(alreadyEsi1Result.esiLevel).toBe(1);
    expect(alreadyEsi1Result.verification.status).toBe("VERIFIED");
    expect(alreadyEsi1Result.verification.redFlagOverrides).toEqual([]);
    expect(VerifiedTriageResponseSchema.safeParse(alreadyEsi1Result).success).toBe(true);
  });

  it("cross-checks patientContext.currentMedications against documented allergies even when omitted from extractedMedications", () => {
    const extraction = makeBaseExtraction({
      extractedMedications: [],
      extractedAllergies: [],
    });
    const request = makeBaseRequest({
      rawInput: "Mild sinus pressure and body ache since yesterday",
      patientContext: {
        knownAllergies: ["NSAIDs"],
        currentMedications: ["Ibuprofen 400mg"],
      },
    });

    const result = verifyClinicalTriage(extraction, request);

    expect(result.verification.status).toBe("FLAGGED_FOR_REVIEW");
    expect(
      result.verification.allergyConflicts.some((conflict) =>
        /current medication.*ibuprofen.*nsaids/i.test(conflict)
      )
    ).toBe(true);
  });

  it("ignores negated red-flag phrases while still escalating critical negative vitals and comma-separated emergencies", () => {
    const negatedResult = verifyClinicalTriage(
      makeBaseExtraction({
        esiLevel: 4,
        symptoms: ["denies chest pain", "no facial droop", "without bleeding"],
        vitalRedFlags: ["no shortness of breath"],
      }),
      makeBaseRequest({
        rawInput:
          "Follow-up visit for knee arthritis. Denies chest pain and sweating. No facial droop. No bleeding.",
      })
    );

    expect(negatedResult.esiLevel).toBe(4);
    expect(negatedResult.verification.status).toBe("VERIFIED");
    expect(negatedResult.verification.redFlagOverrides).toEqual([]);

    const commaSeparatedCritical = verifyClinicalTriage(
      makeBaseExtraction({
        esiLevel: 3,
        symptoms: ["chest pain", "arm radiation"],
        vitalRedFlags: ["SpO2 85%"],
        immediateActions: [
          {
            step: 1,
            instruction: "Monitor comfortably and check pain scale.",
            urgency: "STANDARD",
          },
        ],
        emergencyDispatchScript: "Stable chest discomfort; clinic review suggested.",
      }),
      makeBaseRequest({
        rawInput:
          "58M, no known allergies, sudden crushing chest pain radiating to left arm and SpO2 85%",
      })
    );

    expect(commaSeparatedCritical.esiLevel).toBe(1);
    expect(commaSeparatedCritical.verification.status).toBe("CRITICAL_OVERRIDE");
    expect(commaSeparatedCritical.immediateActions[0]).toEqual({
      step: 1,
      instruction:
        "CALL 108 / 112 IMMEDIATELY — Life-threatening clinical red flag detected by deterministic safety verification. Do not delay emergency medical care.",
      urgency: "IMMEDIATE",
    });
    expect(commaSeparatedCritical.immediateActions[1]?.step).toBe(2);
    expect(commaSeparatedCritical.emergencyDispatchScript).toMatch(
      /^URGENT EMS ESCALATION \(ESI 1 OVERRIDE\): /
    );

    const noBreathingResult = verifyClinicalTriage(
      makeBaseExtraction({
        esiLevel: 3,
        symptoms: ["no breathing"],
      }),
      makeBaseRequest({
        rawInput: "Patient collapsed at home, no breathing observed",
      })
    );

    expect(noBreathingResult.esiLevel).toBe(1);
    expect(noBreathingResult.verification.status).toBe("CRITICAL_OVERRIDE");

    const pulselessResult = verifyClinicalTriage(
      makeBaseExtraction({
        esiLevel: 3,
        symptoms: ["no pulse", "collapsed"],
      }),
      makeBaseRequest({
        rawInput: "Patient collapsed at home and has no pulse",
      })
    );

    expect(pulselessResult.esiLevel).toBe(1);
    expect(pulselessResult.verification.status).toBe("CRITICAL_OVERRIDE");
  });

  it("does not misflag protective contraindications while still catching mixed affirmative NSAID recommendations", () => {
    const extraction = makeBaseExtraction({
      extractedMedications: ["Paracetamol 500mg"],
      immediateActions: [
        {
          step: 1,
          instruction:
            "Do NOT administer Amoxicillin or Ibuprofen due to documented Penicillin and NSAID allergies.",
          urgency: "URGENT",
        },
      ],
    });
    const request = makeBaseRequest({
      rawInput: "Fever and ear pain since last night",
      patientContext: {
        knownAllergies: ["Penicillin", "NSAIDs"],
      },
    });

    const result = verifyClinicalTriage(extraction, request);

    expect(result.verification.allergyConflicts).toEqual([]);
    expect(result.verification.status).toBe("VERIFIED");

    const mixedResult = verifyClinicalTriage(
      makeBaseExtraction({
        extractedMedications: [],
        immediateActions: [
          {
            step: 1,
            instruction: "Avoid Aspirin, give Ibuprofen instead",
            urgency: "STANDARD",
          },
        ],
      }),
      makeBaseRequest({
        rawInput: "Joint swelling and fever",
        patientContext: { knownAllergies: ["NSAIDs"] },
      })
    );

    expect(mixedResult.verification.status).toBe("FLAGGED_FOR_REVIEW");
    expect(
      mixedResult.verification.allergyConflicts.some((conflict) => /ibuprofen/i.test(conflict))
    ).toBe(true);
  });

  it("escalates no heartbeat, no response, and negated EMS dispatch scripts to CRITICAL_OVERRIDE with URGENT EMS ESCALATION prefix", () => {
    const noHeartbeatResult = verifyClinicalTriage(
      makeBaseExtraction({
        esiLevel: 3,
        symptoms: ["no heartbeat"],
        emergencyDispatchScript: "No ambulance required; outpatient review",
      }),
      makeBaseRequest({
        rawInput: "Found collapsed at home, no heartbeat felt",
      })
    );

    expect(noHeartbeatResult.esiLevel).toBe(1);
    expect(noHeartbeatResult.verification.status).toBe("CRITICAL_OVERRIDE");
    expect(noHeartbeatResult.emergencyDispatchScript).toMatch(
      /^URGENT EMS ESCALATION \(ESI 1 OVERRIDE\): No ambulance required; outpatient review$/
    );

    const noResponseResult = verifyClinicalTriage(
      makeBaseExtraction({
        esiLevel: 2,
        symptoms: ["no response"],
        emergencyDispatchScript: "No immediate dispatch needed.",
      }),
      makeBaseRequest({
        rawInput: "Elderly patient collapsed with no response to voice or pain",
      })
    );

    expect(noResponseResult.esiLevel).toBe(1);
    expect(noResponseResult.verification.status).toBe("CRITICAL_OVERRIDE");
    expect(noResponseResult.emergencyDispatchScript).toMatch(
      /^URGENT EMS ESCALATION \(ESI 1 OVERRIDE\): No immediate dispatch needed\.$/
    );
  });

  it("does not false-positive on comma-separated avoidance lists", () => {
    const extraction = makeBaseExtraction({
      extractedMedications: ["Paracetamol 500mg"],
      immediateActions: [
        {
          step: 1,
          instruction: "Avoid Aspirin, Ibuprofen, and Naproxen due to documented NSAID allergy.",
          urgency: "URGENT",
        },
      ],
    });
    const request = makeBaseRequest({
      rawInput: "Mild headache and fever",
      patientContext: { knownAllergies: ["NSAIDs"] },
    });

    const result = verifyClinicalTriage(extraction, request);

    expect(result.verification.allergyConflicts).toEqual([]);
    expect(result.verification.status).toBe("VERIFIED");
  });

  it("enforces Step 1 108/112 action and dispatch escalation on direct esiLevel 1 extractions without changing VERIFIED status", () => {
    const extraction = makeBaseExtraction({
      esiLevel: 1,
      symptoms: ["severe bleeding"],
      immediateActions: [
        {
          step: 1,
          instruction: "Apply firm direct pressure to the wound.",
          urgency: "IMMEDIATE",
        },
      ],
      emergencyDispatchScript: "No ambulance required; monitor locally.",
    });
    const request = makeBaseRequest({
      rawInput: "Severe bleeding from deep laceration",
    });

    const result = verifyClinicalTriage(extraction, request);

    expect(result.esiLevel).toBe(1);
    expect(result.verification.status).toBe("VERIFIED");
    expect(result.verification.redFlagOverrides).toEqual([]);
    expect(result.immediateActions[0]).toEqual({
      step: 1,
      instruction:
        "CALL 108 / 112 IMMEDIATELY — Life-threatening clinical red flag detected by deterministic safety verification. Do not delay emergency medical care.",
      urgency: "IMMEDIATE",
    });
    expect(result.immediateActions[1]?.step).toBe(2);
    expect(result.emergencyDispatchScript).toMatch(/^URGENT EMS ESCALATION \(ESI 1 OVERRIDE\): /);
  });

  it("ignores negated 108/112 instructions and preserves modified negative vitals (no radial pulse, no palpable pulse, no spontaneous breathing)", () => {
    const negatedCallResult = verifyClinicalTriage(
      makeBaseExtraction({
        esiLevel: 3,
        symptoms: ["unresponsive"],
        immediateActions: [
          {
            step: 1,
            instruction: "Do not call 108 unless symptoms worsen",
            urgency: "STANDARD",
          },
        ],
        emergencyDispatchScript: "Watchful waiting at home.",
      }),
      makeBaseRequest({
        rawInput: "Collapsed and unresponsive after head injury",
      })
    );

    expect(negatedCallResult.esiLevel).toBe(1);
    expect(negatedCallResult.verification.status).toBe("CRITICAL_OVERRIDE");
    expect(negatedCallResult.immediateActions[0]).toEqual({
      step: 1,
      instruction:
        "CALL 108 / 112 IMMEDIATELY — Life-threatening clinical red flag detected by deterministic safety verification. Do not delay emergency medical care.",
      urgency: "IMMEDIATE",
    });
    expect(negatedCallResult.immediateActions[1]?.step).toBe(2);

    for (const phrase of ["no radial pulse", "no palpable pulse", "no spontaneous breathing"]) {
      const vitalResult = verifyClinicalTriage(
        makeBaseExtraction({ esiLevel: 3, symptoms: [phrase] }),
        makeBaseRequest({
          rawInput: `Collapsed patient with ${phrase} on scene`,
        })
      );
      expect(vitalResult.esiLevel).toBe(1);
      expect(vitalResult.verification.status).toBe("CRITICAL_OVERRIDE");
    }

    const benignDistressNegation = verifyClinicalTriage(
      makeBaseExtraction({ esiLevel: 4, symptoms: ["mild cough"] }),
      makeBaseRequest({
        rawInput: "Mild seasonal cold, no difficulty breathing or facial droop.",
      })
    );
    expect(benignDistressNegation.esiLevel).toBe(4);
    expect(benignDistressNegation.verification.status).toBe("VERIFIED");
  });

  it("handles SpO2 boundaries, isolated chest pain, regex meta-char allergies, longest-agent match, and action/dispatch preservation", () => {
    // SpO2 = 90% must NOT escalate; SpO2 = 0% MUST escalate; non-matching chest pain alone without autonomic signs stays VERIFIED
    const spo2Boundary = verifyClinicalTriage(
      makeBaseExtraction({ esiLevel: 3, vitalRedFlags: ["SpO2 90%"], symptoms: ["chest pain"] }),
      makeBaseRequest({ rawInput: "Mild chest pain at rest, pulse ox reads 90%" })
    );
    expect(spo2Boundary.esiLevel).toBe(3);
    expect(spo2Boundary.verification.status).toBe("VERIFIED");
    expect(spo2Boundary.symptoms).toEqual(["chest pain"]);
    expect(spo2Boundary.vitalRedFlags).toEqual(["SpO2 90%"]);
    expect(spo2Boundary.extractedMedications).toEqual(["Paracetamol"]);
    expect(spo2Boundary.extractedAllergies).toEqual([]);
    expect(spo2Boundary.immediateActions).toHaveLength(1);
    expect(spo2Boundary.emergencyDispatchScript).not.toMatch(/^URGENT EMS ESCALATION/);

    const spo2Zero = verifyClinicalTriage(
      makeBaseExtraction({ esiLevel: 3, vitalRedFlags: ["SpO2 0%"] }),
      makeBaseRequest({ rawInput: "Pulse ox reads 0%" })
    );
    expect(spo2Zero.esiLevel).toBe(1);
    expect(spo2Zero.verification.status).toBe("CRITICAL_OVERRIDE");

    // Negation stripping preserves word boundary before SpO2 pivot
    const pivotSpaceCheck = verifyClinicalTriage(
      makeBaseExtraction({ esiLevel: 3 }),
      makeBaseRequest({ rawInput: "chest no fever spo2 85%" })
    );
    expect(pivotSpaceCheck.esiLevel).toBe(1);
    expect(pivotSpaceCheck.verification.status).toBe("CRITICAL_OVERRIDE");

    // Exact confidence threshold 0.65 passes as VERIFIED; 0.64 flags review with formatted warning
    const exactConfidence = verifyClinicalTriage(
      makeBaseExtraction({ confidenceScore: 0.65, esiLevel: 3 }),
      makeBaseRequest({ rawInput: "Mild abdominal cramp" })
    );
    expect(exactConfidence.verification.status).toBe("VERIFIED");
    expect(exactConfidence.verification.warnings).toEqual([]);

    const belowConfidence = verifyClinicalTriage(
      makeBaseExtraction({ confidenceScore: 0.64, esiLevel: 3 }),
      makeBaseRequest({ rawInput: "Mild abdominal cramp" })
    );
    expect(belowConfidence.verification.warnings).toEqual([
      "Low extraction confidence (0.64 < 0.65); clinician review recommended.",
    ]);

    // Allergy normalization ("Allergic to ..."), blank allergy ignore, member-as-allergy match, longest agent match, and CRITICAL_OVERRIDE precedence over allergy conflict
    const allergyEdge = verifyClinicalTriage(
      makeBaseExtraction({
        esiLevel: 2,
        symptoms: ["anaphylaxis"],
        extractedMedications: ["Amoxicillin-clavulanate", "Cephalexin"],
        extractedAllergies: ["   ", "Allergic to Amoxicillin"],
        immediateActions: [
          {
            step: 1,
            instruction: "Monitor airway patency closely.",
            urgency: "IMMEDIATE",
          },
          {
            step: 2,
            instruction: "Call 108 immediately and monitor airway.",
            urgency: "IMMEDIATE",
          },
        ],
        emergencyDispatchScript: "Call 108 ALS ambulance now.",
      }),
      makeBaseRequest({
        rawInput: "Anaphylaxis after taking amoxicillin",
        patientContext: {
          knownAllergies: ["Drug (Test+)", "Penicillin"],
        },
      })
    );
    expect(allergyEdge.esiLevel).toBe(1);
    expect(allergyEdge.verification.status).toBe("CRITICAL_OVERRIDE");
    expect(allergyEdge.extractedAllergies).toEqual(["   ", "Allergic to Amoxicillin"]);
    expect(allergyEdge.verification.warnings).toContain(
      `${allergyEdge.verification.allergyConflicts.length} potential medication-allergy conflict(s) detected.`
    );
    expect(
      allergyEdge.verification.allergyConflicts.some((c) =>
        /amoxicillin-clavulanate, Penicillins/.test(c)
      )
    ).toBe(true);
    // Existing Call 108 in step 2 and positive non-negated dispatch script are preserved without prepending duplicate Step 1
    expect(allergyEdge.immediateActions).toHaveLength(2);
    expect(allergyEdge.immediateActions[1]?.instruction).toBe(
      "Call 108 immediately and monitor airway."
    );
    expect(allergyEdge.emergencyDispatchScript).toBe("Call 108 ALS ambulance now.");

    // Direct regex-metacharacter unmapped allergy, member-only allergy -> cross-class med, whitespace/suffix trimming, clause joining, and missing patientContext fallback guards
    const fixedDate = new Date("2026-12-08T01:00:00.000Z");
    const directRegexAllergy = verifyClinicalTriage(
      makeBaseExtraction({
        extractedMedications: ["Med.A-v2 10mg", "MedXA-v2 10mg", "Ampicillin"],
        extractedAllergies: [
          "Allergic   to   Med.A-v2   allergy",
          "Allergic to Amoxicillin reaction",
        ],
        immediateActions: [
          {
            step: 1,
            instruction: "Avoid Aspirin.. give Paracetamol;   give Cephalexin.",
            urgency: "STANDARD",
          },
        ],
      }),
      makeBaseRequest({
        rawInput: "Rash after medication",
      }),
      fixedDate
    );
    expect(directRegexAllergy.verification.verifiedAt).toBe("2026-12-08T01:00:00.000Z");
    expect(directRegexAllergy.verification.allergyConflicts).toContain(
      'Medication "Med.A-v2 10mg" conflicts with documented allergy "Allergic   to   Med.A-v2   allergy".'
    );
    expect(directRegexAllergy.verification.allergyConflicts).toContain(
      'Medication "Ampicillin" (ampicillin, Penicillins) conflicts with documented allergy "Allergic to Amoxicillin reaction".'
    );
    expect(
      directRegexAllergy.verification.allergyConflicts.some((c) =>
        /^Action step 1 \("Avoid Aspirin\.\. give Paracetamol;   give Cephalexin\."\)/.test(c)
      )
    ).toBe(false);

    // Missing patientContext fallback guards (knownAllergies ?? [] and currentMedications ?? [])
    const missingContextNoFalsePositive = verifyClinicalTriage(
      makeBaseExtraction({
        extractedMedications: ["Stryker was here"],
        extractedAllergies: [],
      }),
      makeBaseRequest({ rawInput: "Mild fever" })
    );
    expect(missingContextNoFalsePositive.verification.allergyConflicts).toEqual([]);

    const missingCurrentMedsNoFalsePositive = verifyClinicalTriage(
      makeBaseExtraction({
        extractedMedications: [],
        extractedAllergies: [],
      }),
      makeBaseRequest({
        rawInput: "Mild fever",
        patientContext: { knownAllergies: ["Stryker was here"] },
      })
    );
    expect(missingCurrentMedsNoFalsePositive.verification.allergyConflicts).toEqual([]);

    const mixedOnly = verifyClinicalTriage(
      makeBaseExtraction({
        extractedMedications: [],
        immediateActions: [
          {
            step: 1,
            instruction: "Avoid Aspirin.. give Ibuprofen; give Naproxen.",
            urgency: "STANDARD",
          },
          {
            step: 2,
            instruction: "Avoid Ibuprofen; give Aspirin.",
            urgency: "STANDARD",
          },
        ],
      }),
      makeBaseRequest({
        rawInput: "Mild fever",
        patientContext: { knownAllergies: ["NSAIDs"] },
      })
    );
    expect(mixedOnly.verification.allergyConflicts).toEqual([
      'Action step 1 ("Avoid Aspirin.. give Ibuprofen; give Naproxen.") (ibuprofen, NSAIDs) conflicts with documented allergy "NSAIDs".',
      'Action step 2 ("Avoid Ibuprofen; give Aspirin.") (aspirin, NSAIDs) conflicts with documented allergy "NSAIDs".',
    ]);

    // Verify blank allergy-only input (no actual allergen chars) yields zero conflicts even with medications
    const blankAllergyOnly = verifyClinicalTriage(
      makeBaseExtraction({
        extractedMedications: ["Amoxicillin"],
        extractedAllergies: ["   "],
      }),
      makeBaseRequest({ rawInput: "Mild fever" })
    );
    expect(blankAllergyOnly.verification.allergyConflicts).toEqual([]);

    // Verify normalizeAllergyLabel ^allergic anchor, $ suffix anchor, multi-space whitespace trimming, and comma/semicolon clause joining
    const anchorNormalization = verifyClinicalTriage(
      makeBaseExtraction({
        extractedMedications: [
          "Non allergic to NovelZ",
          "NovelZ allergy history",
          "TrimMed",
          "EdgeDrug",
        ],
        extractedAllergies: [
          "Non allergic to NovelZ",
          "NovelZ allergy history",
          "Allergic  to  TrimMed",
          "EdgeDrug  allergy",
        ],
        immediateActions: [
          {
            step: 1,
            instruction: "Avoid TrimMed , give TrimMed; Observe",
            urgency: "STANDARD",
          },
          {
            step: 2,
            instruction: "Avoid EdgeDrug,give EdgeDrug",
            urgency: "STANDARD",
          },
        ],
      }),
      makeBaseRequest({ rawInput: "Mild rash" })
    );
    expect(anchorNormalization.verification.allergyConflicts).toEqual([
      'Medication "Non allergic to NovelZ" conflicts with documented allergy "Non allergic to NovelZ".',
      'Medication "NovelZ allergy history" conflicts with documented allergy "NovelZ allergy history".',
      'Medication "TrimMed" conflicts with documented allergy "Allergic  to  TrimMed".',
      'Action step 1 ("Avoid TrimMed , give TrimMed; Observe") conflicts with documented allergy "Allergic  to  TrimMed".',
      'Medication "EdgeDrug" conflicts with documented allergy "EdgeDrug  allergy".',
      'Action step 2 ("Avoid EdgeDrug,give EdgeDrug") conflicts with documented allergy "EdgeDrug  allergy".',
    ]);
  });
});
