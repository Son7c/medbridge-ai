import type { TriageAttachment } from "@/schemas/triage";

export interface UploadedAttachment extends TriageAttachment {
  readonly id: string;
  readonly sizeBytes: number;
}

export interface DemoScenario {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly rawInput: string;
  readonly age: string;
  readonly allergies: string;
  readonly medications: string;
}

export const DEMO_SCENARIOS: readonly DemoScenario[] = [
  {
    id: "chest-pain-override",
    title: "Acute Chest Pain & Handwritten Meds",
    summary: "ESI 1 critical override scenario",
    rawInput:
      "58-year-old male with sudden crushing central chest pain for 25 minutes radiating to left arm and jaw. Profuse cold sweating, mild dizziness, SpO2 89% on home oximeter. Family says he took an unknown white tablet from a handwritten strip labeled sorbitrate 10 minutes ago.",
    age: "58",
    allergies: "",
    medications: "Atorvastatin 20mg",
  },
  {
    id: "pediatric-allergy-conflict",
    title: "Pediatric Rash & Penicillin Allergy Conflict",
    summary: "Drug-class allergy conflict flag",
    rawInput:
      "7-year-old child with fever 101.4 F, right earache, and spreading red blotchy rash on trunk after parent gave one dose of leftover Amoxicillin suspension from an earlier prescription. Alert, crying, drinking fluids, no lip or throat swelling.",
    age: "7",
    allergies: "Penicillin",
    medications: "Amoxicillin suspension, Paracetamol syrup",
  },
  {
    id: "elderly-discharge-summary",
    title: "Unstructured Elderly Discharge Summary",
    summary: "Standard SBAR structuring",
    rawInput:
      "Discharge note snippet: 74F discharged yesterday after brief observation for mild knee osteoarthritis flare and controlled hypertension. Alert, comfortable at rest, BP 132/78, HR 76, SpO2 97% on room air. Needs structured med reconciliation for Metformin 500mg twice daily and Amlodipine 5mg once daily plus clinic follow-up in 5 days.",
    age: "74",
    allergies: "",
    medications: "Metformin 500mg, Amlodipine 5mg",
  },
];

export const QUICK_ALLERGY_CHIPS = [
  "NKDA (None)",
  "Penicillin",
  "NSAIDs",
  "Sulfa",
] as const;

export const PROCESSING_STEPS = [
  "Structuring clinical narrative and multimodal attachments",
  "Scoring Emergency Severity Index (ESI 1–5) and immediate actions",
  "Running deterministic red-flag and drug-class allergy cross-checks",
  "Preparing 108 / 112 dispatch script and SBAR hospital handoff",
] as const;

export const ESI_GUIDE = [
  {
    level: "ESI 1",
    label: "Resuscitation",
    tone: "border-[#991B1B]/35 bg-[#FEF2F2] text-[#991B1B]",
  },
  {
    level: "ESI 2",
    label: "Emergent",
    tone: "border-[#C2410C]/35 bg-[#FFF7ED] text-[#9A3412]",
  },
  {
    level: "ESI 3",
    label: "Urgent",
    tone: "border-[#B45309]/35 bg-[#FFFBEB] text-[#92400E]",
  },
  {
    level: "ESI 4",
    label: "Less Urgent",
    tone: "border-[#0F766E]/35 bg-[#F0FDFA] text-[#115E59]",
  },
  {
    level: "ESI 5",
    label: "Non-Urgent",
    tone: "border-[#D6D1C7] bg-[#F6F4EF] text-[#52525B]",
  },
] as const;
