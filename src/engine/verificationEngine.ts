import type {
  ClinicalExtraction,
  TriageRequest,
  VerificationStatus,
  VerifiedTriageResponse,
} from "@/schemas/triage";

const LOW_CONFIDENCE_THRESHOLD = 0.65;

const MEDICAL_DISCLAIMER =
  "MedBridge AI provides non-diagnostic clinical structuring and decision support only—not a medical diagnosis or substitute for professional evaluation. For any life-threatening emergency, contact emergency medical services immediately (108 or 112).";

interface DrugClassEntry {
  readonly className: string;
  readonly classLabels: readonly string[];
  readonly members: readonly string[];
}

const DRUG_CLASS_CATALOG: readonly DrugClassEntry[] = [
  {
    className: "Penicillins",
    classLabels: ["penicillin", "penicillins", "beta-lactam", "beta lactam"],
    members: [
      "penicillin g",
      "penicillin v",
      "amoxicillin",
      "ampicillin",
      "augmentin",
      "amoxicillin-clavulanate",
      "piperacillin",
      "piperacillin-tazobactam",
      "nafcillin",
      "oxacillin",
      "dicloxacillin",
      "flucloxacillin",
    ],
  },
  {
    className: "Cephalosporins",
    classLabels: ["cephalosporin", "cephalosporins"],
    members: [
      "cephalexin",
      "cefazolin",
      "ceftriaxone",
      "cefixime",
      "cefuroxime",
      "cefepime",
      "cefpodoxime",
    ],
  },
  {
    className: "NSAIDs",
    classLabels: ["nsaid", "nsaids", "nonsteroidal anti-inflammatory"],
    members: [
      "aspirin",
      "acetylsalicylic acid",
      "ibuprofen",
      "advil",
      "motrin",
      "naproxen",
      "aleve",
      "diclofenac",
      "ketorolac",
      "toradol",
      "indomethacin",
      "meloxicam",
      "celecoxib",
      "piroxicam",
      "mefenamic acid",
      "aceclofenac",
    ],
  },
  {
    className: "Sulfonamides",
    classLabels: ["sulfa", "sulfonamide", "sulfonamides"],
    members: [
      "sulfamethoxazole",
      "bactrim",
      "septra",
      "cotrimoxazole",
      "trimethoprim-sulfamethoxazole",
      "sulfadiazine",
      "sulfasalazine",
    ],
  },
  {
    className: "Opioids",
    classLabels: ["opioid", "opioids", "narcotic", "narcotics"],
    members: [
      "morphine",
      "codeine",
      "oxycodone",
      "hydrocodone",
      "tramadol",
      "fentanyl",
      "hydromorphone",
    ],
  },
  {
    className: "Fluoroquinolones",
    classLabels: ["fluoroquinolone", "fluoroquinolones", "quinolone"],
    members: ["ciprofloxacin", "levofloxacin", "moxifloxacin", "ofloxacin", "norfloxacin"],
  },
  {
    className: "Macrolides",
    classLabels: ["macrolide", "macrolides"],
    members: ["azithromycin", "erythromycin", "clarithromycin"],
  },
  {
    className: "ACE Inhibitors",
    classLabels: ["ace inhibitor", "ace inhibitors"],
    members: ["lisinopril", "enalapril", "ramipril", "captopril", "perindopril"],
  },
  {
    className: "Statins",
    classLabels: ["statin", "statins"],
    members: ["atorvastatin", "rosuvastatin", "simvastatin", "pravastatin"],
  },
];

interface RedFlagRule {
  readonly id: string;
  readonly reason: string;
  readonly matches: (combinedText: string) => boolean;
}

const CHEST_PAIN_PATTERN =
  /\b(?:chest pain|chest tightness|chest pressure|substernal pain|crushing chest)\b/i;
const CARDIAC_ACCOMPANYING_PATTERN =
  /\b(?:sweat(?:ing)?|cold sweats?|diaphoresis|clammy|radiat(?:ing|es)?|left arm|jaw pain|shortness of breath|nausea|vomiting)\b/i;
const CARDIAC_ARREST_PATTERN =
  /\b(?:cardiac arrest|pulseless|(?:no|not|stopped)\s+(?:(?:[a-z-]+\s+)?(?:pulse|heartbeat)|(?:(?!difficulty\b|trouble\b|labored\b|laboured\b)[a-z-]+\s+)?(?:breathing|respiration)))\b/i;

const STROKE_FAST_PATTERN =
  /\b(?:facial droop|face drooping|arm weakness|arm drift|unilateral weakness|slurred speech|difficulty speaking|aphasia|sudden vision loss|hemiparesis)\b/i;

const UNRESPONSIVE_PATTERN =
  /\b(?:unresponsive|unconscious|comatose|loss of consciousness|status epilepticus|no\s+(?:[a-z-]+\s+)?response)\b/i;

const SEVERE_BLEEDING_PATTERN =
  /\b(?:severe bleeding|uncontrolled bleeding|massive bleeding|profuse bleeding|arterial bleeding|bleeding won't stop|hemorrhage|haemorrhag(?:e|ing))\b/i;

const ANAPHYLAXIS_AIRWAY_PATTERN =
  /\b(?:anaphylaxis|anaphylactic|throat swelling|swollen throat|tongue swelling|swollen tongue|airway obstruction|stridor|unable to swallow)\b/i;

const SEVERE_RESPIRATORY_PATTERN =
  /\b(?:severe breathing difficulty|severe shortness of breath|unable to breathe|can't breathe|cannot breathe|gasping for air|respiratory arrest|respiratory failure|cyanosis|blue lips|spo2\s*(?:<|below|under)\s*90)\b/i;

const SPO2_NUMERIC_PATTERN =
  /\b(?:spo2|o2\s*sat|oxygen\s*saturation|pulse\s*ox(?:\s*reads?)?)\s*(?:is|of|:|=)?\s*(\d{1,3})\s*%?/gi;

/**
 * Checks whether any reported SpO2 / pulse oximetry value in text is strictly below 90%.
 */
function hasLowSpO2Reading(text: string): boolean {
  SPO2_NUMERIC_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null = SPO2_NUMERIC_PATTERN.exec(text);
  while (match !== null) {
    const rawValue = match[1];
    if (rawValue !== undefined) {
      const parsed = Number.parseInt(rawValue, 10);
      if (!Number.isNaN(parsed) && parsed >= 0 && parsed < 90) {
        return true;
      }
    }
    match = SPO2_NUMERIC_PATTERN.exec(text);
  }
  return false;
}

const RED_FLAG_RULES: readonly RedFlagRule[] = [
  {
    id: "cardiac-acs",
    reason:
      "Potential acute coronary syndrome / cardiac arrest pattern detected (chest pain with autonomic/radiating signs or pulselessness).",
    matches: (text) =>
      CARDIAC_ARREST_PATTERN.test(text) ||
      (CHEST_PAIN_PATTERN.test(text) && CARDIAC_ACCOMPANYING_PATTERN.test(text)),
  },
  {
    id: "stroke-fast",
    reason:
      "Potential acute stroke (FAST) warning signs detected (facial droop, focal weakness, or speech deficit).",
    matches: (text) => STROKE_FAST_PATTERN.test(text),
  },
  {
    id: "unresponsive",
    reason:
      "Altered level of consciousness / unresponsiveness detected requiring immediate airway and resuscitation assessment.",
    matches: (text) => UNRESPONSIVE_PATTERN.test(text),
  },
  {
    id: "severe-bleeding",
    reason:
      "Severe or uncontrolled hemorrhage detected requiring immediate hemostatic intervention.",
    matches: (text) => SEVERE_BLEEDING_PATTERN.test(text),
  },
  {
    id: "anaphylaxis-airway",
    reason:
      "Potential anaphylaxis or acute upper-airway compromise detected (throat/tongue swelling or stridor).",
    matches: (text) => ANAPHYLAXIS_AIRWAY_PATTERN.test(text),
  },
  {
    id: "severe-respiratory-hypoxia",
    reason: "Severe respiratory distress or critical hypoxia (SpO2 < 90%) detected.",
    matches: (text) => SEVERE_RESPIRATORY_PATTERN.test(text) || hasLowSpO2Reading(text),
  },
];

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function containsWholeTerm(haystack: string, term: string): boolean {
  const trimmed = term.trim();
  if (trimmed.length === 0) {
    return false;
  }
  const pattern = new RegExp(`\\b${escapeRegExp(trimmed)}\\b`, "i");
  return pattern.test(haystack);
}

function normalizeAllergyLabel(allergy: string): string {
  return allergy
    .trim()
    .replace(/^allergic\s+to\s+/i, "")
    .replace(/\s+(?:allergy|allergies|reaction|intolerance)$/i, "")
    .trim();
}

function findDrugClassMatches(normalizedAllergy: string): readonly DrugClassEntry[] {
  return DRUG_CLASS_CATALOG.filter(
    (entry) =>
      entry.classLabels.some((label) => containsWholeTerm(normalizedAllergy, label)) ||
      entry.members.some((member) => containsWholeTerm(normalizedAllergy, member))
  );
}

const ACTION_CONTRAINDICATION_PATTERN =
  /\b(?:do not|don't|avoid|hold|withhold|stop|discontinue|never\s+(?:give|administer|take)|contraindicated)\b/i;

const NEGATED_CLINICAL_CLAUSE_PATTERN =
  /\b(?:denies|denied|without|negative\s+for|ruled\s+out|absent|no(?!\s+(?:(?:[a-z-]+\s+)?(?:pulse|heartbeat|response)|(?:(?!difficulty\b|trouble\b|labored\b|laboured\b)[a-z-]+\s+)?(?:breathing|respiration))\b))\b[\s\S]*?(?=[.,;|\n]|$|\b(?:but|however|yet|now|currently|presents|complains|experiencing|developed|with|spo2)\b)/gi;

function extractAffirmativeActionClauses(instruction: string): string {
  return instruction
    .split(
      /[.;]+|\b(?:but|however|instead)\b|\s*,\s*(?=(?:give|administer|start|take|use|prescribe|offer|switch)\b)/i
    )
    .map((clause) => clause.trim())
    .filter((clause) => clause.length > 0 && !ACTION_CONTRAINDICATION_PATTERN.test(clause))
    .join("; ");
}

function stripNegatedClinicalClauses(text: string): string {
  return text.replace(NEGATED_CLINICAL_CLAUSE_PATTERN, " ");
}

function matchCandidateAgainstClass(
  candidate: { readonly label: string; readonly text: string },
  drugClass: DrugClassEntry,
  rawAllergy: string
): string | null {
  const matchedAgents = [...drugClass.members, ...drugClass.classLabels].filter((agent) =>
    containsWholeTerm(candidate.text, agent)
  );
  const primaryAgent = matchedAgents.sort((a, b) => b.length - a.length)[0];
  if (primaryAgent === undefined) {
    return null;
  }
  return `${candidate.label} (${primaryAgent}, ${drugClass.className}) conflicts with documented allergy "${rawAllergy}".`;
}

function collectConflictsForAllergy(
  rawAllergy: string,
  candidateTexts: readonly { readonly label: string; readonly text: string }[],
  conflicts: Set<string>
): void {
  const normalizedAllergy = normalizeAllergyLabel(rawAllergy);
  if (normalizedAllergy.length === 0) {
    return;
  }

  const matchingClasses = findDrugClassMatches(normalizedAllergy);
  if (matchingClasses.length === 0) {
    for (const candidate of candidateTexts) {
      if (containsWholeTerm(candidate.text, normalizedAllergy)) {
        conflicts.add(`${candidate.label} conflicts with documented allergy "${rawAllergy}".`);
      }
    }
    return;
  }

  for (const candidate of candidateTexts) {
    for (const drugClass of matchingClasses) {
      const conflict = matchCandidateAgainstClass(candidate, drugClass, rawAllergy);
      if (conflict !== null) {
        conflicts.add(conflict);
      }
    }
  }
}

/**
 * Cross-checks documented allergies (from patient context and extracted allergies)
 * against extracted medications, patient-reported current medications, and non-contraindicated
 * immediate action instructions using deterministic drug-class mappings and direct allergen matching.
 */
function detectAllergyConflicts(extraction: ClinicalExtraction, request: TriageRequest): string[] {
  const allergies = [
    ...(request.patientContext?.knownAllergies ?? []),
    ...extraction.extractedAllergies,
  ];
  if (allergies.length === 0) {
    return [];
  }

  const candidateTexts: readonly { label: string; text: string }[] = [
    ...extraction.extractedMedications.map((med) => ({
      label: `Medication "${med}"`,
      text: med,
    })),
    ...(request.patientContext?.currentMedications ?? []).map((med) => ({
      label: `Current medication "${med}"`,
      text: med,
    })),
    ...extraction.immediateActions
      .map((action) => ({
        label: `Action step ${action.step} ("${action.instruction}")`,
        text: extractAffirmativeActionClauses(action.instruction),
      }))
      .filter((entry) => entry.text.length > 0),
  ];

  const conflicts = new Set<string>();
  for (const rawAllergy of allergies) {
    collectConflictsForAllergy(rawAllergy, candidateTexts, conflicts);
  }

  return Array.from(conflicts);
}

/**
 * Evaluates raw input, extracted symptoms, and vital red flags for life-threatening
 * emergencies that require an ESI Level 1 override.
 */
function evaluateCriticalRedFlags(
  extraction: ClinicalExtraction,
  request: TriageRequest
): string[] {
  const combinedText = [
    stripNegatedClinicalClauses(request.rawInput),
    ...extraction.symptoms.map(stripNegatedClinicalClauses),
    ...extraction.vitalRedFlags.map(stripNegatedClinicalClauses),
  ].join(" | ");

  return RED_FLAG_RULES.filter((rule) => rule.matches(combinedText)).map((rule) => rule.reason);
}

const NEGATED_EMS_TERMS_PATTERN =
  /\b(?:no|not|don't|never|avoid|without)\s+(?:(?:immediate|need\s+to)\s+)?(?:(?:call(?:ing)?|dial(?:ing)?|contact(?:ing)?)\s+)?(?:108|112|ambulance|ems|emergency|dispatch)\b/i;

function normalizeCriticalActions(extraction: ClinicalExtraction, finalEsiLevel: number) {
  const baseActions = extraction.immediateActions.map((action) => ({
    ...action,
  }));
  const hasEmergencyCallAction = baseActions.some(
    (action) =>
      /\b(?:108|112)\b/.test(action.instruction) &&
      !NEGATED_EMS_TERMS_PATTERN.test(action.instruction)
  );
  if (finalEsiLevel !== 1 || hasEmergencyCallAction) {
    return baseActions;
  }

  return [
    {
      step: 1,
      instruction:
        "CALL 108 / 112 IMMEDIATELY — Life-threatening clinical red flag detected by deterministic safety verification. Do not delay emergency medical care.",
      urgency: "IMMEDIATE" as const,
    },
    ...baseActions,
  ].map((action, index) => ({
    ...action,
    step: index + 1,
  }));
}

function normalizeEmergencyDispatch(script: string, finalEsiLevel: number): string {
  const hasNegatedEmsDispatch = NEGATED_EMS_TERMS_PATTERN.test(script);
  const hasPositiveEmsTerm = /\b(?:108|112|ambulance|ems|emergency)\b/i.test(script);
  if (finalEsiLevel === 1 && (!hasPositiveEmsTerm || hasNegatedEmsDispatch)) {
    return `URGENT EMS ESCALATION (ESI 1 OVERRIDE): ${script}`;
  }
  return script;
}

/**
 * Deterministically verifies an AI-generated clinical triage extraction against
 * patient context, drug-class allergy rules, life-threatening red-flag patterns,
 * and minimum confidence thresholds.
 *
 * @param extraction - Structured clinical triage output produced by the LLM.
 * @param request - Validated inbound triage request containing raw input and patient context.
 * @param verifiedAtDate - Optional clock timestamp for deterministic verification metadata.
 * @returns Verified triage response with deterministic ESI overrides, warnings, and disclaimer.
 */
export function verifyClinicalTriage(
  extraction: ClinicalExtraction,
  request: TriageRequest,
  verifiedAtDate: Date = new Date()
): VerifiedTriageResponse {
  const allergyConflicts = detectAllergyConflicts(extraction, request);
  const matchedRedFlags = evaluateCriticalRedFlags(extraction, request);

  const warnings: string[] = [];
  const redFlagOverrides: string[] = [];
  const hasCriticalOverride = matchedRedFlags.length > 0 && extraction.esiLevel > 1;
  const finalEsiLevel = hasCriticalOverride ? 1 : extraction.esiLevel;
  let status: VerificationStatus = hasCriticalOverride ? "CRITICAL_OVERRIDE" : "VERIFIED";

  if (hasCriticalOverride) {
    redFlagOverrides.push(...matchedRedFlags);
  }

  if (allergyConflicts.length > 0) {
    warnings.push(`${allergyConflicts.length} potential medication-allergy conflict(s) detected.`);
    if (!hasCriticalOverride) {
      status = "FLAGGED_FOR_REVIEW";
    }
  }

  if (extraction.confidenceScore < LOW_CONFIDENCE_THRESHOLD) {
    warnings.push(
      `Low extraction confidence (${extraction.confidenceScore.toFixed(2)} < ${LOW_CONFIDENCE_THRESHOLD}); clinician review recommended.`
    );
    if (!hasCriticalOverride) {
      status = "FLAGGED_FOR_REVIEW";
    }
  }

  return {
    ...extraction,
    symptoms: [...extraction.symptoms],
    extractedMedications: [...extraction.extractedMedications],
    extractedAllergies: [...extraction.extractedAllergies],
    vitalRedFlags: [...extraction.vitalRedFlags],
    immediateActions: normalizeCriticalActions(extraction, finalEsiLevel),
    emergencyDispatchScript: normalizeEmergencyDispatch(
      extraction.emergencyDispatchScript,
      finalEsiLevel
    ),
    esiLevel: finalEsiLevel,
    verification: {
      status,
      warnings,
      allergyConflicts,
      redFlagOverrides,
      verifiedAt: verifiedAtDate.toISOString(),
      disclaimer: MEDICAL_DISCLAIMER,
    },
  };
}
