import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC_DIR = path.join(ROOT_DIR, "src");

function resolveTypeScriptTarget(basePath) {
  for (const ext of [".ts", ".tsx", "/index.ts", "/index.tsx"]) {
    const candidate = `${basePath}${ext}`;
    if (existsSync(candidate)) {
      return pathToFileURL(candidate).href;
    }
  }
  return null;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("@/")) {
      const targetUrl = resolveTypeScriptTarget(path.join(SRC_DIR, specifier.slice(2)));
      if (targetUrl) {
        return { url: targetUrl, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.endsWith(".ts") || url.endsWith(".tsx")) {
      const filePath = fileURLToPath(url);
      const sourceText = readFileSync(filePath, "utf8");
      const transpiled = ts.transpileModule(sourceText, {
        fileName: filePath,
        compilerOptions: {
          module: ts.ModuleKind.ESNext,
          target: ts.ScriptTarget.ES2022,
          jsx: ts.JsxEmit.ReactJSX,
          esModuleInterop: true,
        },
      });
      return {
        format: "module",
        source: transpiled.outputText,
        shortCircuit: true,
      };
    }
    return nextLoad(url, context);
  },
});

const { TriageRequestSchema } = await import("@/schemas/triage");
const { verifyClinicalTriage } = await import("@/engine/verificationEngine");
const { clearTriageCache, getCachedTriage, setCachedTriage } = await import("@/lib/cache");

const ITERATIONS = 500;

const RAW_PAYLOAD = {
  rawInput:
    "58M sudden crushing substernal chest pain radiating to left arm with cold sweats and SpO2 87%.",
  patientContext: {
    age: 58,
    knownAllergies: ["Penicillin"],
    currentMedications: ["Atorvastatin 20mg"],
  },
};

const SAMPLE_EXTRACTION = {
  chiefComplaint: "Acute crushing chest pain with diaphoresis",
  symptoms: ["chest pain", "diaphoresis", "left arm radiation"],
  extractedMedications: ["Amoxicillin 500mg", "Atorvastatin 20mg"],
  extractedAllergies: ["Penicillin"],
  vitalRedFlags: ["SpO2 87%"],
  esiLevel: 3,
  immediateActions: [
    {
      step: 1,
      instruction: "Monitor patient vitals and keep resting.",
      urgency: "URGENT",
    },
  ],
  emergencyDispatchScript: "Urgent evaluation recommended.",
  hospitalHandoffSummary:
    "S: 58M chest pain. B: Penicillin allergy. A: Suspected ACS. R: Immediate ED.",
  confidenceScore: 0.92,
};

clearTriageCache();
const heapBefore = process.memoryUsage().heapUsed;
const startedAt = performance.now();

for (let i = 0; i < ITERATIONS; i += 1) {
  const request = TriageRequestSchema.parse({
    ...RAW_PAYLOAD,
    rawInput: `${RAW_PAYLOAD.rawInput} #${i}`,
  });
  const verified = verifyClinicalTriage(SAMPLE_EXTRACTION, request);
  setCachedTriage(request, verified);
  getCachedTriage(request);
}

const totalMs = Number((performance.now() - startedAt).toFixed(2));
const avgPerRunMs = Number((totalMs / ITERATIONS).toFixed(4));
const heapDeltaMB = Number(
  ((process.memoryUsage().heapUsed - heapBefore) / (1024 * 1024)).toFixed(2)
);

console.log(
  JSON.stringify({
    iterations: ITERATIONS,
    totalMs,
    avgPerRunMs,
    heapDeltaMB,
  })
);
