import "server-only";

import { z } from "zod";
import type { FdaDrugAlert } from "@/schemas/triage";

const OPENFDA_ENDPOINT = "https://api.fda.gov/drug/label.json";
export const OPENFDA_TIMEOUT_MS = 3_500;
const MAX_OPENFDA_MEDICATIONS = 3;

const MAX_EXCERPT_LENGTH = 220;

const OpenFdaLabelSchema = z.object({
  boxed_warning: z.array(z.string()).optional(),
  warnings: z.array(z.string()).optional(),
  openfda: z
    .object({
      generic_name: z.array(z.string()).optional(),
      brand_name: z.array(z.string()).optional(),
    })
    .optional(),
});

const OpenFdaResponseSchema = z.object({
  results: z.array(OpenFdaLabelSchema).optional(),
});

/**
 * Checks whether live OpenFDA drug-label queries are enabled via environment configuration.
 */
function isLiveFdaVerificationEnabled(): boolean {
  const raw = process.env.LIVE_FDA_VERIFICATION_ENABLED?.trim().toLowerCase();
  return raw !== "false" && raw !== "0";
}

/**
 * Strips dosage quantities, routes/frequencies, parenthetical notes, and trailing punctuation
 * so OpenFDA queries target canonical drug names.
 */
export function sanitizeMedicationName(raw: string): string {
  return raw
    .replace(/\([^)]*\)/g, " ")
    .replace(
      /\b\d+(?:\.\d+)?\s*(?:mg|mcg|ug|g|kg|ml|l|iu|meq|units?|tablets?|tabs?|caps?|capsules?|drops?|puffs?)\b/gi,
      " "
    )
    .replace(/\b\d+(?:\.\d+)?\s*%/g, " ")
    .replace(/\b\d+(?:\.\d+)?\b/g, " ")
    .replace(/\b(?:po|iv|im|sc|prn|od|bd|tds|qid|bid|tid)\b/gi, " ")
    .replace(/[^a-zA-Z0-9\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function deduplicateMedications(medications: readonly string[]): readonly string[] {
  const seen = new Set<string>();
  const unique: string[] = [];

  for (const raw of medications) {
    const cleaned = sanitizeMedicationName(raw);
    if (!cleaned) {
      continue;
    }
    const key = cleaned.toLowerCase();
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    unique.push(cleaned);
    if (unique.length >= MAX_OPENFDA_MEDICATIONS) {
      break;
    }
  }

  return unique;
}

export function buildOpenFdaSearchUrl(medication: string): string {
  const query = `openfda.generic_name:"${medication}" OR openfda.brand_name:"${medication}"`;
  return `${OPENFDA_ENDPOINT}?search=${encodeURIComponent(query)}&limit=1`;
}

function truncateExcerpt(raw: string): string {
  const compact = raw.replace(/\s+/g, " ").trim();
  if (compact.length <= MAX_EXCERPT_LENGTH) {
    return compact;
  }
  return `${compact.slice(0, MAX_EXCERPT_LENGTH - 1).trimEnd()}…`;
}

function composeOpenFdaSignal(callerSignal?: AbortSignal): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(OPENFDA_TIMEOUT_MS);
  if (!callerSignal) {
    return timeoutSignal;
  }
  if (typeof AbortSignal.any === "function") {
    return AbortSignal.any([timeoutSignal, callerSignal]);
  }
  const controller = new AbortController();
  const forwardAbort = () => controller.abort();
  timeoutSignal.addEventListener("abort", forwardAbort, { once: true });
  callerSignal.addEventListener("abort", forwardAbort, { once: true });
  if (timeoutSignal.aborted || callerSignal.aborted) {
    controller.abort();
  }
  return controller.signal;
}

function buildFallbackAlert(medication: string, summary: string, sourceUrl: string): FdaDrugAlert {
  return {
    medication,
    status: "UNVERIFIED",
    summary,
    sourceUrl,
    retrievedAt: new Date().toISOString(),
  };
}

function formatFdaLabelSummary(firstLabel: z.infer<typeof OpenFdaLabelSchema>): string {
  const genericName = firstLabel.openfda?.generic_name?.[0]?.trim();
  const boxedWarning = firstLabel.boxed_warning?.[0]?.trim();
  const standardWarning = firstLabel.warnings?.[0]?.trim();
  const genericTag = genericName ? ` (${genericName})` : "";

  if (boxedWarning) {
    return `FDA Boxed Warning${genericTag}: ${truncateExcerpt(boxedWarning)}`;
  }
  if (standardWarning) {
    return `FDA Label Warning${genericTag}: ${truncateExcerpt(standardWarning)}`;
  }
  return `FDA drug label verified${genericTag}; no boxed warning listed.`;
}

async function parseOpenFdaJson(
  response: Response,
  medication: string,
  sourceUrl: string
): Promise<FdaDrugAlert> {
  let rawJson: unknown;
  try {
    rawJson = (await response.json()) as unknown;
  } catch {
    return buildFallbackAlert(
      medication,
      "OpenFDA label verification unavailable due to malformed JSON response.",
      sourceUrl
    );
  }

  const parsed = OpenFdaResponseSchema.safeParse(rawJson);
  if (!parsed.success) {
    return buildFallbackAlert(
      medication,
      "OpenFDA label verification unavailable due to unexpected label schema.",
      sourceUrl
    );
  }

  const firstLabel = parsed.data.results?.[0];
  if (!firstLabel) {
    return buildFallbackAlert(medication, "No matching FDA drug label found.", sourceUrl);
  }

  return {
    medication,
    status: "VERIFIED",
    summary: formatFdaLabelSummary(firstLabel),
    sourceUrl,
    retrievedAt: new Date().toISOString(),
  };
}

async function querySingleMedicationLabel(
  medication: string,
  callerSignal?: AbortSignal
): Promise<FdaDrugAlert> {
  const sourceUrl = buildOpenFdaSearchUrl(medication);
  const signal = composeOpenFdaSignal(callerSignal);

  try {
    const response = await fetch(sourceUrl, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal,
    });

    if (response.status === 404) {
      return buildFallbackAlert(medication, "No matching FDA drug label found.", sourceUrl);
    }

    if (!response.ok) {
      return buildFallbackAlert(
        medication,
        `OpenFDA label verification temporarily unavailable (HTTP ${response.status}).`,
        sourceUrl
      );
    }

    return await parseOpenFdaJson(response, medication, sourceUrl);
  } catch {
    return buildFallbackAlert(
      medication,
      "OpenFDA label verification unavailable or timed out.",
      sourceUrl
    );
  }
}

/**
 * Concurrently verifies up to 3 deduplicated extracted medications against OpenFDA drug labels
 * with a strict 3.5-second timeout and graceful degradation when offline or unavailable.
 */
export async function verifyMedicationsWithOpenFda(
  medications: readonly string[],
  callerSignal?: AbortSignal
): Promise<FdaDrugAlert[]> {
  if (!isLiveFdaVerificationEnabled() || medications.length === 0) {
    return [];
  }

  const uniqueMedications = deduplicateMedications(medications);
  if (uniqueMedications.length === 0) {
    return [];
  }

  const settled = await Promise.allSettled(
    uniqueMedications.map((medication) => querySingleMedicationLabel(medication, callerSignal))
  );

  return settled.map((result, index) => {
    if (result.status === "fulfilled") {
      return result.value;
    }
    const medication = uniqueMedications[index] ?? "Unknown medication";
    return buildFallbackAlert(
      medication,
      "OpenFDA label verification unavailable.",
      buildOpenFdaSearchUrl(medication)
    );
  });
}
