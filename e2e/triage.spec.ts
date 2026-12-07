import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const CRITICAL_OVERRIDE_RESPONSE = {
  chiefComplaint: "Acute central chest pain with autonomic symptoms",
  symptoms: ["chest pain", "cold sweating", "left arm radiation"],
  extractedMedications: ["Amoxicillin", "Atorvastatin 20mg"],
  extractedAllergies: ["Penicillin"],
  vitalRedFlags: ["SpO2 89%", "diaphoresis"],
  esiLevel: 1,
  immediateActions: [
    {
      step: 1,
      instruction:
        "CALL 108 / 112 IMMEDIATELY — Life-threatening clinical red flag detected by deterministic safety verification. Do not delay emergency medical care.",
      urgency: "IMMEDIATE",
    },
    {
      step: 2,
      instruction: "Withhold Amoxicillin due to documented Penicillin allergy.",
      urgency: "URGENT",
    },
  ],
  emergencyDispatchScript:
    "URGENT EMS ESCALATION (ESI 1 OVERRIDE): 58-year-old male with crushing central chest pain radiating to left arm, diaphoresis, and SpO2 89%. Dispatch ALS ambulance immediately.",
  hospitalHandoffSummary:
    "S: 58M acute crushing chest pain x25m, SpO2 89%. B: Penicillin allergy; takes Atorvastatin. A: ESI 1 Critical Override (ACS suspected). R: Immediate cath-lab ED activation.",
  confidenceScore: 0.94,
  verification: {
    status: "CRITICAL_OVERRIDE",
    warnings: ["1 potential medication-allergy conflict(s) detected."],
    allergyConflicts: [
      'Medication "Amoxicillin" (amoxicillin, Penicillins) conflicts with documented allergy "Penicillin".',
    ],
    redFlagOverrides: [
      "Potential acute coronary syndrome / cardiac arrest pattern detected (chest pain with autonomic/radiating signs or pulselessness).",
    ],
    fdaDrugAlerts: [
      {
        medication: "Atorvastatin",
        status: "VERIFIED",
        summary: "FDA label verified (ATORVASTATIN CALCIUM); no boxed warning listed.",
        sourceUrl:
          "https://api.fda.gov/drug/label.json?search=openfda.generic_name%3A%22Atorvastatin%22&limit=1",
        retrievedAt: "2026-12-08T00:00:00.000Z",
      },
    ],
    verifiedAt: "2026-12-08T00:00:00.000Z",
    disclaimer:
      "MedBridge AI provides non-diagnostic clinical structuring and decision support only. Contact 108 or 112 in any life-threatening emergency.",
  },
};

const RECOVERED_ESI4_RESPONSE = {
  chiefComplaint: "Mild acute pharyngitis",
  symptoms: ["sore throat", "mild fatigue"],
  extractedMedications: ["Paracetamol"],
  extractedAllergies: [],
  vitalRedFlags: [],
  esiLevel: 4,
  immediateActions: [
    {
      step: 1,
      instruction: "Maintain hydration and schedule routine outpatient follow-up.",
      urgency: "STANDARD",
    },
  ],
  emergencyDispatchScript:
    "Clinically stable patient; routine outpatient evaluation recommended.",
  hospitalHandoffSummary:
    "S: Mild sore throat x1d. B: No known allergies. A: ESI 4 less urgent. R: Primary care follow-up.",
  confidenceScore: 0.91,
  verification: {
    status: "VERIFIED",
    warnings: [],
    allergyConflicts: [],
    redFlagOverrides: [],
    verifiedAt: "2026-12-08T00:01:00.000Z",
    disclaimer:
      "MedBridge AI provides non-diagnostic clinical structuring and decision support only. Contact 108 or 112 in any emergency.",
  },
};

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

test.describe("MedBridge AI Clinical Triage E2E & WCAG 2.2 AA", () => {
  test("initial intake passes keyboard skip-link focus, layout bounds, and WCAG 2.2 AA scan", async ({
    page,
  }) => {
    await page.goto("/");

    await expect(
      page.getByRole("heading", { name: "MedBridge AI" })
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Clinical Intake" })
    ).toBeVisible();

    await page.keyboard.press("Tab");
    const skipLink = page.getByRole("link", { name: /Skip to main content/i });
    await expect(skipLink).toBeFocused();

    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(hasHorizontalOverflow).toBe(false);

    const axeResults = await new AxeBuilder({ page })
      .withTags(WCAG_TAGS)
      .analyze();
    expect(axeResults.violations).toEqual([]);
  });

  test("submits Acute Chest Pain demo, renders CRITICAL_OVERRIDE ESI 1 dashboard, toggles SBAR/JSON, and passes WCAG 2.2 AA scan", async ({
    page,
  }) => {
    await page.route("**/api/triage", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        headers: { "X-Cache": "MISS" },
        body: JSON.stringify(CRITICAL_OVERRIDE_RESPONSE),
      });
    });

    await page.goto("/");

    await page
      .getByRole("button", { name: /Acute Chest Pain & Handwritten Meds/i })
      .click();
    await page
      .getByRole("button", { name: /Run Triage Verification/i })
      .click();

    await expect(
      page.getByRole("heading", { name: /ESI Level 1/i })
    ).toBeVisible();
    await expect(page.getByText("CRITICAL OVERRIDE").first()).toBeVisible();

    const call108Links = page.locator('a[href="tel:108"]');
    const call112Links = page.locator('a[href="tel:112"]');
    expect(await call108Links.count()).toBeGreaterThanOrEqual(2);
    expect(await call112Links.count()).toBeGreaterThanOrEqual(2);
    await expect(call108Links.first()).toBeVisible();
    await expect(call112Links.first()).toBeVisible();

    await expect(
      page.getByText(/FDA Drug-Label Checks \(OpenFDA\)/i)
    ).toBeVisible();

    await page.getByRole("button", { name: /Clinical JSON/i }).click();
    await expect(page.getByText(/"esiLevel": 1/)).toBeVisible();
    await page.getByRole("button", { name: /SBAR Brief/i }).click();
    await expect(
      page.getByText(/Immediate cath-lab ED activation/i)
    ).toBeVisible();

    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(hasHorizontalOverflow).toBe(false);

    const axeResults = await new AxeBuilder({ page })
      .withTags(WCAG_TAGS)
      .analyze();
    expect(axeResults.violations).toEqual([]);
  });

  test("renders accessible error banner on 502/503 demand failure and recovers on retry", async ({
    page,
  }) => {
    let attemptCount = 0;
    await page.route("**/api/triage", async (route) => {
      attemptCount += 1;
      if (attemptCount === 1) {
        await route.fulfill({
          status: 502,
          contentType: "application/json",
          body: JSON.stringify({
            error: {
              code: "UPSTREAM_ERROR",
              message:
                "Clinical AI model is temporarily experiencing high demand. Please retry in a few seconds.",
            },
          }),
        });
        return;
      }

      await route.fulfill({
        status: 200,
        contentType: "application/json",
        headers: { "X-Cache": "MISS" },
        body: JSON.stringify(RECOVERED_ESI4_RESPONSE),
      });
    });

    await page.goto("/");

    await page
      .getByLabel(/Patient Narrative/i)
      .fill("Sore throat and mild fatigue since yesterday");
    await page
      .getByRole("button", { name: /Run Triage Verification/i })
      .click();

    const errorAlert = page
      .getByRole("alert")
      .filter({ hasText: /Triage Request Notice/i });
    await expect(errorAlert).toBeVisible();
    await expect(errorAlert).toContainText(/temporarily experiencing high demand/i);

    await page
      .getByRole("button", { name: /Run Triage Verification/i })
      .click();

    await expect(
      page.getByRole("heading", { name: /ESI Level 4/i })
    ).toBeVisible();
  });
});
