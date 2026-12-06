import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PlannedStartField } from "../../src/components/composites/PlannedStartField";

describe("PlannedStartField (ADR-055)", () => {
  afterEach(() => cleanup());

  it("is a labelled date-time field that reports the raw value", () => {
    const onChange = vi.fn();
    render(<PlannedStartField label="Start" value="" onChange={onChange} />);

    const input = screen.getByLabelText("Start");
    expect(input).toHaveAttribute("type", "datetime-local");
    fireEvent.change(input, { target: { value: "2026-12-07T09:30" } });
    expect(onChange).toHaveBeenCalledWith("2026-12-07T09:30");
  });

  it("can be disabled while its form is busy", () => {
    render(<PlannedStartField label="Start" value="" onChange={vi.fn()} disabled />);
    expect(screen.getByLabelText("Start")).toBeDisabled();
  });
});
