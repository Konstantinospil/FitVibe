import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Switch } from "../../../packages/ui/src/Switch";

describe("Switch", () => {
  it("renders inactive and active positions", () => {
    const { rerender } = render(
      <Switch label="Notifications" checked={false} onChange={vi.fn()} />,
    );
    const toggle = screen.getByRole("switch", { name: "Notifications" });
    const root = toggle.closest("[data-component='switch']");

    expect(root).toHaveAttribute("data-state", "inactive");

    rerender(<Switch label="Notifications" checked onChange={vi.fn()} />);
    expect(root).toHaveAttribute("data-state", "active");
  });

  it("leaves the hover effect to CSS and keeps its state", () => {
    render(<Switch label="Notifications" checked={false} onChange={vi.fn()} />);
    const toggle = screen.getByRole("switch", { name: "Notifications" });
    const root = toggle.closest("[data-component='switch']");
    const label = screen.getByText("Notifications").closest("label");

    fireEvent.mouseEnter(label!);
    expect(root).toHaveAttribute("data-state", "inactive");
    expect(toggle).not.toBeChecked();
  });

  it("uses disabled opacity and semantics", () => {
    render(<Switch label="Notifications" checked disabled onChange={vi.fn()} />);
    const toggle = screen.getByRole("switch", { name: "Notifications" });
    const root = toggle.closest("[data-component='switch']");

    expect(toggle).toBeDisabled();
    expect(toggle).toHaveAttribute("aria-checked", "true");
    expect(root).toHaveAttribute("data-state", "disabled");
  });

  it("supports uncontrolled interaction", () => {
    render(<Switch label="Notifications" />);
    const toggle = screen.getByRole("switch", { name: "Notifications" });

    fireEvent.click(toggle);
    expect(toggle).toBeChecked();
  });
});
