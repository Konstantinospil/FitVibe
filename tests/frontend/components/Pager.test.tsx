import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Pager } from "../../src/components/composites/Pager";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

describe("Pager (ADR-055)", () => {
  afterEach(() => cleanup());

  it("disables Previous on the first page and moves forward by one page", () => {
    const onChange = vi.fn();
    render(<Pager offset={0} pageSize={20} hasNext onChange={onChange} />);

    expect(screen.getByRole("button", { name: "actions.previous" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "actions.next" }));
    expect(onChange).toHaveBeenCalledWith(20);
  });

  it("disables Next on the last page and never goes below the first record", () => {
    const onChange = vi.fn();
    render(<Pager offset={10} pageSize={20} hasNext={false} onChange={onChange} />);

    expect(screen.getByRole("button", { name: "actions.next" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "actions.previous" }));
    expect(onChange).toHaveBeenCalledWith(0);
  });
});
