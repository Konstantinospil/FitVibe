import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { VibeBadge } from "../../src/components/domain/VibeBadge";
import { VIBE_KEYS } from "../../src/constants/vibes";

describe("VibeBadge", () => {
  it("writes out the Vibe, its level and points without a click", () => {
    render(<VibeBadge vibe="strength" label="Strength" level="Level 12.4" points="340 points" />);

    const badge = screen.getByRole("button", { name: "Strength, Level 12.4, 340 points" });
    expect(badge).toHaveTextContent("Strength");
    expect(screen.getByText("Level 12.4")).toBeVisible();
    expect(screen.getByText("340 points")).toBeVisible();
    expect(badge).toHaveAttribute("aria-pressed", "false");
  });

  it("reports its selection and shows it as pressed", () => {
    const onSelect = vi.fn();
    render(<VibeBadge vibe="endurance" label="Endurance" selected onSelect={onSelect} />);

    const badge = screen.getByRole("button", { name: "Endurance", pressed: true });
    fireEvent.click(badge);
    expect(onSelect).toHaveBeenCalledWith("endurance");
  });

  it("supports all six Vibe glyphs", () => {
    for (const vibe of VIBE_KEYS) {
      const { unmount, container } = render(<VibeBadge vibe={vibe} label={vibe} />);
      expect(
        container.querySelector(`[data-slot="vibe-icon"][data-vibe="${vibe}"]`),
      ).not.toBeNull();
      unmount();
    }
  });
});
