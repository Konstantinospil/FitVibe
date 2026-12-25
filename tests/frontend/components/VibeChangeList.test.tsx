import React from "react";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { VibeChangeList } from "../../src/components/domain/VibeChangeList";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) =>
      options && "value" in options ? `${key}=${String(options.value)}` : key,
    i18n: { language: "en" },
  }),
}));

describe("VibeChangeList", () => {
  it("lists each Vibe with its icon, new level and signed change", () => {
    render(
      <VibeChangeList
        changes={[
          { vibe: "regeneration", newLevel: 99.44, change: -1, points: 5 },
          { vibe: "strength", newLevel: 1012.5, change: 12.5, points: 25 },
          { vibe: "agility", newLevel: 0, change: 0, points: 5 },
        ]}
      />,
    );

    const rows = screen.getAllByRole("listitem");
    // Canonical Vibe order, whatever order the changes came in.
    expect(rows.map((row) => within(row).getByText(/^vibes\./).textContent)).toEqual([
      "vibes.strength.name",
      "vibes.agility.name",
      "vibes.regeneration.name",
    ]);
    expect(within(rows[0]).getByText(/^vibeChanges\.level=1,012\.5 · /)).toBeInTheDocument();
    expect(within(rows[0]).getByText("+12.5")).toBeInTheDocument();
    expect(within(rows[1]).getByText("0")).toBeInTheDocument();
    expect(within(rows[2]).getByText("-1")).toBeInTheDocument();
    // The icon is decorative; the name carries the meaning.
    expect(rows[0].querySelector('[data-slot="vibe-icon"]')).toHaveAttribute("aria-hidden", "true");
  });
});
