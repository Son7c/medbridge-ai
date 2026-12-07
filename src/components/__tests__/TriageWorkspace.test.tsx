import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";
import { TriageWorkspace } from "@/components/TriageWorkspace";
import type { VerifiedTriageResponse } from "@/schemas/triage";

function makeCriticalResponse(): VerifiedTriageResponse {
  return {
    chiefComplaint: "Acute central chest pain with autonomic symptoms",
    symptoms: ["chest pain", "cold sweating", "left arm radiation"],
    extractedMedications: ["Amoxicillin", "Atorvastatin 20mg"],
    extractedAllergies: ["Penicillin"],
    vitalRedFlags: ["SpO2 89%", "diaphoresis"],
    esiLevel: 1,
    immediateActions: [
      {
        step: 1,
        instruction: "Call 108 / 112 immediately and keep patient at rest.",
        urgency: "IMMEDIATE",
      },
      {
        step: 2,
        instruction: "Do not administer Amoxicillin due to Penicillin allergy.",
        urgency: "URGENT",
      },
      {
        step: 3,
        instruction: "Keep medication strip ready for arriving paramedics.",
        urgency: "STANDARD",
      },
    ],
    emergencyDispatchScript:
      "58-year-old male with crushing central chest pain radiating to left arm, diaphoresis, and SpO2 89%. Request immediate ALS ambulance dispatch.",
    hospitalHandoffSummary:
      "S: 58M acute crushing chest pain x25m, SpO2 89%. B: Penicillin allergy, on Atorvastatin. A: ESI 1 Critical Override (ACS suspected). R: Immediate cath-lab capable ED activation.",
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
      verifiedAt: "2026-12-06T09:00:00.000Z",
      disclaimer:
        "MedBridge AI provides non-diagnostic clinical decision support only. Contact 108 or 112 in an emergency.",
    },
  };
}

describe("TriageWorkspace", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    window.sessionStorage.clear();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("passes WCAG 2.1 AA axe checks on initial state with zero emojis", async () => {
    const { container } = render(<TriageWorkspace />);

    expect(
      screen.getByRole("heading", { name: /clinical intake/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /Triage & Verification Readiness/i })
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Emergency Severity Index \(ESI 1–5\) Reference/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Deterministic Safety Layer/i)
    ).toBeInTheDocument();
    expect(container.textContent ?? "").not.toMatch(/\p{Extended_Pictographic}/u);

    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it("populates demo scenario, submits to /api/triage, renders CRITICAL_OVERRIDE dashboard, clears stale state on demo switch, and passes axe", async () => {
    const user = userEvent.setup();
    const criticalPayload = makeCriticalResponse();

    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify(criticalPayload), {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "X-Cache": "MISS",
        },
      })
    );

    const { container } = render(<TriageWorkspace />);

    await user.click(
      screen.getByRole("button", {
        name: /Acute Chest Pain & Handwritten Meds/i,
      })
    );

    const textarea = screen.getByLabelText(/Patient Narrative/i);
    expect((textarea as HTMLTextAreaElement).value).toContain(
      "crushing central chest pain"
    );

    await user.click(
      screen.getByRole("button", { name: /Run Triage Verification/i })
    );

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: /ESI Level 1/i })
      ).toBeInTheDocument();
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/triage",
      expect.objectContaining({
        method: "POST",
      })
    );

    // Concise assertive emergency alert announcement
    const esiAlert = screen.getByRole("alert");
    expect(esiAlert).toHaveAttribute("aria-live", "assertive");
    expect(esiAlert).toHaveTextContent(/ESI Level 1/i);

    // Hoisted red-flag overrides, allergy conflicts, steps, dispatch
    expect(screen.getAllByText("CRITICAL OVERRIDE").length).toBeGreaterThanOrEqual(1);
    expect(
      screen.getByText(/Potential acute coronary syndrome/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/conflicts with documented allergy "Penicillin"/i)
    ).toBeInTheDocument();
    expect(screen.getByText("IMMEDIATE")).toBeInTheDocument();
    expect(
      screen.getByText(/Request immediate ALS ambulance dispatch/i)
    ).toBeInTheDocument();

    // SBAR structured breakdown + Clinical JSON toggle
    expect(screen.getByText(/Immediate cath-lab capable ED/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Clinical JSON/i }));
    expect(screen.getByText(/"esiLevel": 1/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /SBAR Brief/i }));
    expect(screen.getByText(/Immediate cath-lab capable ED/i)).toBeInTheDocument();

    // Zero emojis in rendered result dashboard
    expect(container.textContent ?? "").not.toMatch(/\p{Extended_Pictographic}/u);

    // WCAG 2.1 AA axe check on populated result state
    const axeResults = await axe(container);
    expect(axeResults).toHaveNoViolations();

    // Switching demo scenarios clears previous patient result to prevent wrong-patient readback
    await user.click(
      screen.getByRole("button", {
        name: /Unstructured Elderly Discharge Summary/i,
      })
    );
    expect(
      screen.queryByRole("heading", { name: /ESI Level 1/i })
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /Triage & Verification Readiness/i })
    ).toBeInTheDocument();
  });

  it("supports inline age validation, allergy chips, and undoable form reset", async () => {
    const user = userEvent.setup();
    render(<TriageWorkspace />);

    const ageInput = screen.getByLabelText(/Age \(years\)/i);
    await user.type(ageInput, "150");
    expect(ageInput).toHaveAttribute("aria-invalid", "true");
    expect(
      screen.getByText(/Enter an age between 0 and 130/i)
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Penicillin" }));
    expect(
      (screen.getByLabelText(/Known Allergies/i) as HTMLInputElement).value
    ).toBe("Penicillin");

    await user.click(screen.getByRole("button", { name: /Clear Form/i }));
    expect(
      screen.getByText(/Clinical intake form cleared/i)
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Undo Clear/i }));
    expect(
      (screen.getByLabelText(/Known Allergies/i) as HTMLInputElement).value
    ).toBe("Penicillin");
  });

  it("renders accessible error banners on 429 rate-limit and 502 upstream errors", async () => {
    const user = userEvent.setup();

    fetchMock
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: {
              code: "RATE_LIMIT_EXCEEDED",
              message: "Too many triage requests.",
            },
          }),
          {
            status: 429,
            headers: {
              "Content-Type": "application/json",
              "Retry-After": "42",
            },
          }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: {
              code: "UPSTREAM_ERROR",
              message: "Unable to complete clinical triage analysis at this time.",
            },
          }),
          {
            status: 502,
            headers: {
              "Content-Type": "application/json",
            },
          }
        )
      );

    render(<TriageWorkspace />);

    await user.type(
      screen.getByLabelText(/Patient Narrative/i),
      "Patient has fever and cough since yesterday"
    );

    await user.click(
      screen.getByRole("button", { name: /Run Triage Verification/i })
    );

    await waitFor(() => {
      const alert = screen.getByRole("alert");
      expect(alert).toHaveAttribute("aria-live", "assertive");
      expect(alert).toHaveTextContent(/42 seconds/i);
    });

    await user.click(
      screen.getByRole("button", { name: /Run Triage Verification/i })
    );

    await waitFor(() => {
      const alert = screen.getByRole("alert");
      expect(alert).toHaveTextContent(
        /Unable to complete clinical triage analysis at this time/i
      );
    });
  });
});
