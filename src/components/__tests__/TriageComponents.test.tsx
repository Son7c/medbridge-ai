import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";
import { AttachmentDropzone } from "@/components/AttachmentDropzone";
import { EsiBanner, getEsiVisual } from "@/components/EsiBanner";
import { TriageResultDashboard } from "@/components/TriageResultDashboard";
import { TriageWorkspace } from "@/components/TriageWorkspace";
import type { VerifiedTriageResponse } from "@/schemas/triage";

const PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00,
]);

function makeVerifiedEsi4(): VerifiedTriageResponse {
  return {
    chiefComplaint: "Post-discharge mild orthostatic dizziness",
    symptoms: ["mild dizziness"],
    extractedMedications: ["Metformin 500mg", "Amlodipine 5mg"],
    extractedAllergies: [],
    vitalRedFlags: [],
    esiLevel: 4,
    immediateActions: [
      {
        step: 1,
        instruction: "Advise seated hydration and slow positional changes.",
        urgency: "STANDARD",
      },
    ],
    emergencyDispatchScript:
      "Clinically stable 74F post-discharge; routine primary care review.",
    hospitalHandoffSummary:
      "S: 74F mild dizziness x1d. B: Hypertension, T2DM; NKDA. A: ESI 4 stable. R: Clinic BP check.",
    confidenceScore: 0.92,
    verification: {
      status: "VERIFIED",
      warnings: [],
      allergyConflicts: [],
      redFlagOverrides: [],
      verifiedAt: "2026-12-07T10:00:00.000Z",
      disclaimer:
        "Non-diagnostic clinical decision support only. Contact 108 or 112 in emergencies.",
    },
  };
}

function makeFlaggedEsi2(): VerifiedTriageResponse {
  return {
    chiefComplaint: "Pediatric fever with hives after beta-lactam dose",
    symptoms: ["fever 101.4F", "spreading urticaria"],
    extractedMedications: ["Amoxicillin suspension"],
    extractedAllergies: ["Penicillin"],
    vitalRedFlags: ["Acute generalized hives"],
    esiLevel: 2,
    immediateActions: [
      {
        step: 1,
        instruction: "Withhold Amoxicillin immediately due to Penicillin allergy.",
        urgency: "IMMEDIATE",
      },
    ],
    emergencyDispatchScript:
      "7-year-old with acute urticaria after Amoxicillin despite Penicillin allergy.",
    hospitalHandoffSummary:
      "S: 7yo hives after Amoxicillin. B: Penicillin allergy. A: ESI 2 Emergent. R: Pediatric ED evaluation.",
    confidenceScore: 0.87,
    verification: {
      status: "FLAGGED_FOR_REVIEW",
      warnings: ["1 potential medication-allergy conflict(s) detected."],
      allergyConflicts: [
        'Medication "Amoxicillin suspension" (amoxicillin, Penicillins) conflicts with documented allergy "Penicillin".',
      ],
      redFlagOverrides: [],
      verifiedAt: "2026-12-07T10:05:00.000Z",
      disclaimer:
        "Non-diagnostic clinical decision support only. Contact 108 or 112 in emergencies.",
    },
  };
}

describe("MedBridge Component Flows & Accessibility", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    window.sessionStorage.clear();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("validates attachment limits/MIME types, allows attachment-only submission, and removes files cleanly", async () => {
    const user = userEvent.setup();
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:rx-preview");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);

    class MockImage {
      naturalWidth = 600;
      naturalHeight = 400;
      onload: (() => void) | null = null;
      set src(_v: string) {
        this.onload?.();
      }
    }
    vi.stubGlobal("Image", MockImage);

    // Fallback path when canvas context is null triggers FileReader -> File base64
    class MockReader {
      result = `data:image/png;base64,${Buffer.from(PNG_BYTES).toString("base64")}`;
      onload: (() => void) | null = null;
      readAsDataURL() {
        this.onload?.();
      }
    }
    vi.stubGlobal("FileReader", MockReader);

    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify(makeVerifiedEsi4()), {
        status: 200,
        headers: { "Content-Type": "application/json", "X-Cache": "MISS" },
      })
    );

    const { container } = render(<TriageWorkspace />);
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;

    // Invalid MIME rejected
    const badFile = new File(["plain"], "notes.txt", { type: "text/plain" });
    fireEvent.change(fileInput, { target: { files: [badFile] } });
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/Unsupported file type/i);
    });

    // Attach 3 PNGs; 4th file triggers limit error
    const f1 = new File([PNG_BYTES], "rx1.png", { type: "image/png" });
    const f2 = new File([PNG_BYTES], "rx2.png", { type: "image/png" });
    const f3 = new File([PNG_BYTES], "rx3.png", { type: "image/png" });
    const f4 = new File([PNG_BYTES], "rx4.png", { type: "image/png" });
    fireEvent.change(fileInput, { target: { files: [f1, f2, f3, f4] } });

    await waitFor(() => {
      expect(screen.getByText("3 / 3 files")).toBeInTheDocument();
      expect(screen.getByRole("alert")).toHaveTextContent(/Only 3 more file/i);
    });

    // Attachment-only submission succeeds with empty rawInput
    expect(
      screen.getByText(/Ready for triage \(attachment provided\)/i)
    ).toBeInTheDocument();

    // Remove 1 attachment -> count drops to 2 / 3
    await user.click(screen.getByRole("button", { name: /Remove rx1\.png/i }));
    expect(screen.getByText("2 / 3 files")).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: /Run Triage Verification/i })
    );
    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: /ESI Level 4/i })
      ).toBeInTheDocument();
    });
  });

  it("handles unavailable SpeechRecognition fallback and supports mocked speech dictation", async () => {
    const user = userEvent.setup();
    render(<TriageWorkspace />);

    await user.click(screen.getByRole("button", { name: /Voice Input/i }));
    expect(
      screen.getByText(/Live browser voice recognition is unavailable here/i)
    ).toBeInTheDocument();

    let latestRecognition: {
      lang: string;
      onresult: ((e: unknown) => void) | null;
      start: () => void;
      stop: () => void;
    } | null = null;

    class MockSpeechRecognition {
      continuous = false;
      interimResults = false;
      lang = "";
      onresult: ((e: unknown) => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      start = vi.fn(() => {
        // eslint-disable-next-line @typescript-eslint/no-this-alias
        latestRecognition = this;
      });
      stop = vi.fn();
    }

    (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition =
      MockSpeechRecognition;

    await user.click(screen.getByRole("button", { name: /Voice Input/i }));
    expect(screen.getByText(/Listening \(en-IN\)/i)).toBeInTheDocument();

    act(() => {
      latestRecognition!.onresult?.({
        resultIndex: 0,
        results: [{ isFinal: true, 0: { transcript: "Patient has chest tightness" } }],
      });
      latestRecognition!.onresult?.({
        resultIndex: 0,
        results: [{ isFinal: true, 0: { transcript: "and sweating" } }],
      });
    });

    await waitFor(() => {
      expect(
        (screen.getByLabelText(/Patient Narrative/i) as HTMLTextAreaElement).value
      ).toContain("Patient has chest tightness and sweating");
    });

    await user.click(screen.getByRole("button", { name: /Stop Dictation/i }));
    expect(screen.getByText(/Voice recording stopped/i)).toBeInTheDocument();
    delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
  });

  it("supports Cancel Analysis mid-flight while preserving draft notes", async () => {
    const user = userEvent.setup();
    fetchMock.mockImplementationOnce(
      (_url: string, init?: RequestInit) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            const err = new Error("Aborted");
            err.name = "AbortError";
            reject(err);
          });
        })
    );

    render(<TriageWorkspace />);
    await user.type(
      screen.getByLabelText(/Patient Narrative/i),
      "Patient complains of severe migraine since 6am"
    );
    await user.click(
      screen.getByRole("button", { name: /Run Triage Verification/i })
    );

    expect(
      screen.getByRole("heading", { name: /Processing Clinical Intake/i })
    ).toBeInTheDocument();

    const cancelButtons = screen.getAllByRole("button", {
      name: /Cancel Analysis/i,
    });
    await user.click(cancelButtons[0]!);

    expect(
      screen.getByText(/Clinical analysis cancelled\. Your intake notes are preserved\./i)
    ).toBeInTheDocument();
    expect(
      (screen.getByLabelText(/Patient Narrative/i) as HTMLTextAreaElement).value
    ).toContain("severe migraine");
  });

  it("renders VERIFIED and FLAGGED_FOR_REVIEW dashboards, handles clipboard copy & failures, and passes axe", async () => {
    const user = userEvent.setup();
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: writeTextMock },
      configurable: true,
    });

    const onEditSpy = vi.fn();
    const { container, rerender } = render(
      <TriageResultDashboard
        result={makeVerifiedEsi4()}
        cacheStatus="HIT"
        onEditInputs={onEditSpy}
      />
    );

    // Polite announcement for ESI 4 (assertive alert container mounted but empty)
    expect(screen.getByRole("alert")).toBeEmptyDOMElement();
    const statuses = screen.getAllByRole("status");
    expect(statuses.some((el) => /ESI Level 4/i.test(el.textContent ?? ""))).toBe(
      true
    );
    expect(screen.getByText(/Cached verification/i)).toBeInTheDocument();

    // Test clipboard copy success on Dispatch Script and Handoff Brief
    await user.click(screen.getByRole("button", { name: /Copy Script/i }));
    expect(writeTextMock).toHaveBeenCalledWith(
      expect.stringContaining("Clinically stable 74F")
    );
    expect(
      screen.getByText(/Emergency dispatch script copied to clipboard/i)
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Edit Intake Notes/i }));
    expect(onEditSpy).toHaveBeenCalledTimes(1);

    expect(await axe(container)).toHaveNoViolations();

    // Test clipboard failure notice and ESI 2 FLAGGED_FOR_REVIEW assertive alert
    writeTextMock.mockRejectedValueOnce(new Error("Permission denied"));
    rerender(<TriageResultDashboard result={makeFlaggedEsi2()} cacheStatus="MISS" />);

    expect(screen.getByRole("alert")).toHaveTextContent(/ESI Level 2/i);
    expect(screen.getByText(/HIGH-RISK EMERGENT/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Copy SBAR/i }));
    await waitFor(() => {
      expect(
        screen.getByText(/Clipboard access unavailable/i)
      ).toBeInTheDocument();
    });

    const printMock = vi.spyOn(window, "print").mockImplementation(() => undefined);
    await user.click(screen.getByRole("button", { name: /Print Brief/i }));
    expect(printMock).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: /Clinical JSON/i }));
    expect(screen.getByRole("button", { name: /Copy JSON/i })).toBeInTheDocument();

    expect(await axe(container)).toHaveNoViolations();
  });

  it("handles voice permission errors and inline empty-submission focus guard", async () => {
    const user = userEvent.setup();

    let capturedOnError: ((e: { error: string }) => void) | null = null;
    class FailingSpeechRecognition {
      continuous = false;
      interimResults = false;
      lang = "";
      onresult = null;
      onerror: ((e: { error: string }) => void) | null = null;
      onend = null;
      start() {
        capturedOnError = this.onerror;
      }
      stop = vi.fn();
    }
    (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition =
      FailingSpeechRecognition;

    render(<TriageWorkspace />);

    // Empty form submit shows accessible inline validation prompt and focuses textarea
    await user.click(
      screen.getByRole("button", { name: /Run Triage Verification/i })
    );
    expect(screen.getByRole("alert")).toHaveTextContent(
      /Enter at least 3 characters/i
    );
    expect(screen.getByLabelText(/Patient Narrative/i)).toHaveFocus();

    await user.click(screen.getByRole("button", { name: /Voice Input/i }));
    act(() => {
      capturedOnError?.({ error: "not-allowed" });
    });
    expect(
      screen.getByText(/Microphone permission was denied/i)
    ).toBeInTheDocument();

    delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
  });

  it("supports drag-and-drop non-image thumbnails, sessionStorage draft hydration, context inputs, and Ctrl+Enter submit", async () => {
    const user = userEvent.setup();

    // Hydrate saved draft from sessionStorage on initial mount
    window.sessionStorage.setItem(
      "medbridge.intake.draft.v1",
      JSON.stringify({
        rawInput: "Saved headache note",
        ageInput: "45",
        allergiesInput: "Penicillin",
        medicationsInput: "Metformin",
      })
    );

    class PdfReader {
      result = `data:application/pdf;base64,${Buffer.from("%PDF-1.7").toString("base64")}`;
      onload: (() => void) | null = null;
      readAsDataURL() {
        this.onload?.();
      }
    }
    vi.stubGlobal("FileReader", PdfReader);

    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify(makeVerifiedEsi4()), {
        status: 200,
        headers: { "Content-Type": "application/json", "X-Cache": "MISS" },
      })
    );

    const { container } = render(<TriageWorkspace />);

    expect(
      (screen.getByLabelText(/Age \(years\)/i) as HTMLInputElement).value
    ).toBe("45");

    // Change dictation language, type medications/allergies, toggle chips including NKDA
    await user.selectOptions(
      screen.getByLabelText(/Dictation language/i),
      "en-US"
    );
    const medsInput = screen.getByLabelText(/Current Medications/i);
    await user.clear(medsInput);
    await user.type(medsInput, "Lisinopril");

    await user.click(screen.getByRole("button", { name: "Penicillin" })); // toggles off
    await user.click(screen.getByRole("button", { name: "Sulfa" })); // toggles on
    await user.click(screen.getByRole("button", { name: "NKDA (None)" })); // resets to empty
    expect(
      (screen.getByLabelText(/Known Allergies/i) as HTMLInputElement).value
    ).toBe("");

    // Drop a PDF and an audio file onto dropzone
    const dropzone = container.querySelector(".border-dashed") as HTMLElement;
    fireEvent.dragOver(dropzone);
    fireEvent.dragLeave(dropzone);
    const pdfFile = new File(["%PDF-1.7"], "summary.pdf", {
      type: "application/pdf",
    });
    const audioFile = new File(["ID3"], "voice.mp3", { type: "audio/mpeg" });
    fireEvent.drop(dropzone, { dataTransfer: { files: [pdfFile, audioFile] } });

    await waitFor(() => {
      expect(screen.getByText("summary.pdf")).toBeInTheDocument();
      expect(screen.getByText("voice.mp3")).toBeInTheDocument();
    });

    // Submit with Ctrl+Enter inside Patient Narrative
    const narrative = screen.getByLabelText(/Patient Narrative/i);
    await user.click(narrative);
    await user.keyboard("{Control>}{Enter}{/Control}");

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: /ESI Level 4/i })
      ).toBeInTheDocument();
    });
  });

  it("renders minimal ESI 5 fallback strings when arrays and SBAR colons are absent", () => {
    const base = makeVerifiedEsi4();
    const withFdaResult: VerifiedTriageResponse = {
      ...base,
      verification: {
        ...base.verification,
        fdaDrugAlerts: [
          {
            medication: "Warfarin",
            status: "VERIFIED",
            summary: "FDA Boxed Warning (WARFARIN): Bleeding risk.",
            sourceUrl: "https://api.fda.gov/drug/label.json?search=Warfarin&limit=1",
            retrievedAt: "2026-12-07T10:01:00.000Z",
          },
          {
            medication: "Herbal Supplement",
            status: "UNVERIFIED",
            summary: "No matching FDA drug label found.",
            sourceUrl: "https://api.fda.gov/drug/label.json?search=Herbal&limit=1",
            retrievedAt: "2026-12-07T10:01:00.000Z",
          },
        ],
      },
    };
    const { rerender } = render(<TriageResultDashboard result={withFdaResult} />);
    expect(
      screen.getByText(/FDA Drug-Label Checks \(OpenFDA\)/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/FDA Boxed Warning \(WARFARIN\)/i)
    ).toBeInTheDocument();

    const plainResult: VerifiedTriageResponse = {
      chiefComplaint: "Mild seasonal sneezing",
      symptoms: [],
      extractedMedications: [],
      extractedAllergies: [],
      vitalRedFlags: [],
      esiLevel: 5,
      immediateActions: [
        { step: 1, instruction: "Monitor at home.", urgency: "STANDARD" },
      ],
      emergencyDispatchScript: "No EMS required.",
      hospitalHandoffSummary: "Plain narrative handoff without SBAR tags.",
      confidenceScore: 0.85,
      verification: {
        status: "VERIFIED",
        warnings: [],
        allergyConflicts: [],
        redFlagOverrides: [],
        verifiedAt: "not-a-valid-date",
        disclaimer: "Decision support only.",
      },
    };

    rerender(<TriageResultDashboard result={plainResult} />);

    expect(screen.getByText(/No distinct symptoms listed/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Plain narrative handoff without SBAR tags/i)
    ).toBeInTheDocument();
    expect(screen.getByText(/Verified not-a-valid-date/i)).toBeInTheDocument();
  });

  it("parses full-word SBAR prefixes and binds narrative error via aria-describedby", async () => {
    const user = userEvent.setup();
    const fullWordSbar = makeVerifiedEsi4();
    const { rerender } = render(
      <TriageResultDashboard
        result={{
          ...fullWordSbar,
          hospitalHandoffSummary:
            "Situation: 74F mild dizziness. Background: Hypertension. Assessment: ESI 4 stable. Recommendation: Clinic BP review.",
        }}
      />
    );
    expect(screen.getByText("S · Situation")).toBeInTheDocument();
    expect(screen.getByText("R · Recommendation")).toBeInTheDocument();

    rerender(<TriageWorkspace />);
    await user.click(
      screen.getByRole("button", { name: /Run Triage Verification/i })
    );
    const narrative = screen.getByLabelText(/Patient Narrative/i);
    const describedBy = narrative.getAttribute("aria-describedby") ?? "";
    const errorEl = screen.getByRole("alert");
    expect(errorEl.id).not.toBe("");
    expect(describedBy.split(" ")).toContain(errorEl.id);
  });

  it("handles voice permission/generic errors, speech throw, hi-IN language, dropzone sizes, and EsiBanner edge states", async () => {
    const user = userEvent.setup();

    let capturedOnError: ((e: { error: string }) => void) | null = null;
    let capturedOnEnd: (() => void) | null = null;
    class ControllableSpeechRecognition {
      continuous = false;
      interimResults = false;
      lang = "";
      onresult: ((e: unknown) => void) | null = null;
      onerror: ((e: { error: string }) => void) | null = null;
      onend: (() => void) | null = null;
      start() {
        capturedOnError = this.onerror;
        capturedOnEnd = this.onend;
      }
      stop = vi.fn();
    }
    (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition =
      ControllableSpeechRecognition;

    const { unmount } = render(<TriageWorkspace />);

    await user.selectOptions(
      screen.getByLabelText(/Dictation language/i),
      "hi-IN"
    );
    expect(
      (screen.getByLabelText(/Dictation language/i) as HTMLSelectElement).value
    ).toBe("hi-IN");

    await user.click(screen.getByRole("button", { name: /Voice Input/i }));
    act(() => {
      capturedOnError?.({ error: "network" });
      capturedOnEnd?.();
    });
    expect(screen.getByText(/Voice input interrupted/i)).toBeInTheDocument();

    class ThrowingSpeechRecognition {
      continuous = false;
      interimResults = false;
      lang = "";
      onresult = null;
      onerror = null;
      onend = null;
      start() {
        throw new Error("Microphone busy");
      }
      stop = vi.fn();
    }
    (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition =
      ThrowingSpeechRecognition;

    await user.click(screen.getByRole("button", { name: /Voice Input/i }));
    expect(
      screen.getByText(/Unable to start microphone dictation/i)
    ).toBeInTheDocument();
    delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
    unmount();

    // AttachmentDropzone KB/MB formatting + missing fileName fallback
    const onRemove = vi.fn();
    const { unmount: unmountDrop } = render(
      <AttachmentDropzone
        attachments={[
          {
            id: "a1",
            mimeType: "audio/webm",
            base64Data: "GkXf",
            sizeBytes: 2048,
          },
          {
            id: "a2",
            mimeType: "application/pdf",
            base64Data: "JVBERi0=",
            fileName: "report.pdf",
            sizeBytes: 2 * 1024 * 1024,
          },
          {
            id: "a3",
            mimeType: "audio/mpeg",
            base64Data: "SUQz",
            fileName: "clip.mp3",
            sizeBytes: 512,
          },
        ]}
        onAddAttachments={vi.fn().mockResolvedValue(undefined)}
        onRemoveAttachment={onRemove}
        attachmentError={null}
        isProcessingFiles={false}
        isSubmitting={false}
      />
    );
    expect(screen.getByText(/2\.0 KB/i)).toBeInTheDocument();
    expect(screen.getByText(/2\.00 MB/i)).toBeInTheDocument();
    expect(screen.getByText(/512 B/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Remove attachment/i }));
    expect(onRemove).toHaveBeenCalledWith("a1");
    unmountDrop();

    // EsiBanner empty medications with vitals + DEFAULT_ESI_VISUAL fallback + single SBAR tag fallback
    expect(getEsiVisual(99).label).toMatch(/ESI Level 3/i);
    const singleSbarResult: VerifiedTriageResponse = {
      ...makeVerifiedEsi4(),
      extractedMedications: [],
      vitalRedFlags: ["BP 165/95"],
      hospitalHandoffSummary: "S: Only one section.",
    };
    const { container: bannerContainer } = render(
      <EsiBanner
        result={singleSbarResult}
        verificationBadgeLabel="VERIFIED"
        verificationBadgeClass="border-[#047857]"
        resultsHeadingRef={{ current: null }}
      />
    );
    expect(bannerContainer.textContent).toContain("None identified");

    render(<TriageResultDashboard result={singleSbarResult} />);
    expect(screen.getByText("S: Only one section.")).toBeInTheDocument();
  });
});
