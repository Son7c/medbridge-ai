import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";
import HomePage from "@/app/page";

describe("HomePage", () => {
  it("renders semantic clinical landmarks, emergency tel links, and zero emojis or axe violations", async () => {
    vi.stubGlobal("fetch", vi.fn());
    const { container } = render(<HomePage />);

    expect(
      screen.getByRole("heading", { name: /MedBridge AI/i })
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Call 108/i })).toHaveAttribute(
      "href",
      "tel:108"
    );
    expect(screen.getByRole("link", { name: /Call 112/i })).toHaveAttribute(
      "href",
      "tel:112"
    );
    expect(
      screen.getByText(/Gemini Multimodal · Deterministic Verification/i)
    ).toBeInTheDocument();
    expect(container.textContent ?? "").not.toMatch(/\p{Extended_Pictographic}/u);
    expect(await axe(container)).toHaveNoViolations();
  });
});
