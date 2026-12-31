import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BodyMapDialog } from "../../src/components/composites/BodyMapDialog";
import type { BodyArea } from "../../src/constants/bodyAreas";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const name = (area: BodyArea) => `calendarSurface.marks.areas.${area}.name`;
const onClose = vi.fn();

function Dialog({ initial = null }: { initial?: BodyArea | null }) {
  const [area, setArea] = useState<BodyArea | null>(initial);
  return <BodyMapDialog value={area} onChange={setArea} onClose={onClose} />;
}

const part = (side: "front" | "back", area: BodyArea) =>
  document.querySelector(`[data-side="${side}"] [data-area="${area}"]`);
const button = (area: BodyArea) => screen.getByRole("button", { name: name(area) });

describe("BodyMapDialog (US-2.11-AC03)", () => {
  it("shows the chest only in front and the back only behind", () => {
    render(<Dialog />);
    expect(part("front", "chest")).not.toBeNull();
    expect(part("back", "chest")).toBeNull();
    expect(part("back", "back")).not.toBeNull();
    expect(part("front", "back")).toBeNull();
  });

  it("marks a tapped area in both views and in the list, and clears it when tapped again", () => {
    render(<Dialog />);
    fireEvent.click(part("front", "legs")!);
    expect(part("front", "legs")).toHaveAttribute("data-selected", "true");
    expect(part("back", "legs")).toHaveAttribute("data-selected", "true");
    expect(button("legs")).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(part("back", "legs")!);
    expect(part("front", "legs")).toHaveAttribute("data-selected", "false");
    expect(button("legs")).toHaveAttribute("aria-pressed", "false");
  });

  it("offers every area of the drawing as a button, for keyboard and screen reader", () => {
    render(<Dialog />);
    document
      .querySelectorAll<SVGElement>("[data-area]")
      .forEach(({ dataset }) => expect(button(dataset.area as BodyArea)).toBeEnabled());
    document
      .querySelectorAll("[data-side]")
      .forEach((view) => expect(view).toHaveAttribute("aria-hidden", "true"));
  });

  it("marks every part for the whole body, which only the list offers", () => {
    render(<Dialog />);
    fireEvent.click(button("full_body"));
    const parts = document.querySelectorAll("[data-area]");
    expect(parts.length).toBeGreaterThan(0);
    parts.forEach((shown) => expect(shown).toHaveAttribute("data-selected", "true"));
    expect(document.querySelector('[data-area="full_body"]')).toBeNull();
  });

  it("closes with the button", () => {
    render(<Dialog initial="core" />);
    fireEvent.click(screen.getByRole("button", { name: "bodyMap.done" }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});
