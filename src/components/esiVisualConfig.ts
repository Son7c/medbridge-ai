export interface EsiVisualConfig {
  readonly tierBadge: string;
  readonly label: string;
  readonly summary: string;
  readonly containerClass: string;
  readonly headerStripClass: string;
  readonly badgeClass: string;
  readonly headingClass: string;
  readonly bodyClass: string;
  readonly dividerClass: string;
}

const DEFAULT_ESI_VISUAL: EsiVisualConfig = {
  tierBadge: "URGENT CARE",
  label: "ESI Level 3 — Urgent",
  summary:
    "Urgent clinical evaluation recommended with multiple diagnostic or therapeutic resources.",
  containerClass: "border-[#B45309]/40 bg-[#FFFBEB]",
  headerStripClass: "",
  badgeClass: "bg-[#B45309] text-[#FDFCF9]",
  headingClass: "text-[#78350F]",
  bodyClass: "text-[#92400E]",
  dividerClass: "border-[#B45309]/20",
};

const ESI_VISUAL_MAP: Record<number, EsiVisualConfig> = {
  1: {
    tierBadge: "IMMEDIATE RESUSCITATION",
    label: "ESI Level 1 — Immediate Life-Saving Care",
    summary:
      "Immediate life-saving intervention required. Contact emergency medical services (108 / 112) without delay.",
    containerClass: "border-[#991B1B]/60 bg-[#FEF2F2]",
    headerStripClass: "bg-[#991B1B] text-[#FDFCF9]",
    badgeClass: "bg-[#991B1B] text-[#FDFCF9]",
    headingClass: "text-[#7F1D1D]",
    bodyClass: "text-[#991B1B]",
    dividerClass: "border-[#991B1B]/20",
  },
  2: {
    tierBadge: "HIGH-RISK EMERGENT",
    label: "ESI Level 2 — High-Risk / Emergent",
    summary:
      "High-risk clinical presentation or severe distress. Urgent emergency department evaluation is required.",
    containerClass: "border-[#C2410C]/45 bg-[#FFF7ED]",
    headerStripClass: "bg-[#C2410C] text-[#FDFCF9]",
    badgeClass: "bg-[#C2410C] text-[#FDFCF9]",
    headingClass: "text-[#7C2D12]",
    bodyClass: "text-[#9A3412]",
    dividerClass: "border-[#C2410C]/20",
  },
  3: DEFAULT_ESI_VISUAL,
  4: {
    tierBadge: "LESS URGENT",
    label: "ESI Level 4 — Less Urgent",
    summary:
      "Clinically stable presentation likely requiring single-resource outpatient or urgent care.",
    containerClass: "border-[#0F766E]/35 bg-[#F0FDFA]",
    headerStripClass: "",
    badgeClass: "bg-[#0F766E] text-[#FDFCF9]",
    headingClass: "text-[#134E4A]",
    bodyClass: "text-[#115E59]",
    dividerClass: "border-[#0F766E]/20",
  },
  5: {
    tierBadge: "NON-URGENT",
    label: "ESI Level 5 — Non-Urgent",
    summary:
      "Stable low-acuity complaint suitable for routine primary care or self-monitoring guidance.",
    containerClass: "border-[#D6D1C7] bg-[#FDFCF9]",
    headerStripClass: "",
    badgeClass: "bg-[#18181B] text-[#FDFCF9]",
    headingClass: "text-[#18181B]",
    bodyClass: "text-[#52525B]",
    dividerClass: "border-[#D6D1C7]",
  },
};

export function getEsiVisual(esiLevel: number): EsiVisualConfig {
  return ESI_VISUAL_MAP[esiLevel] ?? DEFAULT_ESI_VISUAL;
}
