import { useRef } from "react";
import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useCompactOnOverflow } from "../../src/hooks/useCompactOnOverflow";

const AVAILABLE_WIDTH = 400;
const FULL_LAYOUT_WIDTH = 480;
const COMPACT_LAYOUT_WIDTH = 300;

/** Lays the element out like a real row: wide in full mode, narrow when compact. */
function stubLayout(element: HTMLElement, fullWidth: () => number) {
  Object.defineProperty(element, "clientWidth", { configurable: true, get: () => AVAILABLE_WIDTH });
  Object.defineProperty(element, "scrollWidth", {
    configurable: true,
    get: () => (element.dataset.compact === "true" ? COMPACT_LAYOUT_WIDTH : fullWidth()),
  });
}

let fullWidth = FULL_LAYOUT_WIDTH;
let resizeCallback: ResizeObserverCallback | null = null;

function Row({ contentKey }: { contentKey: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const compact = useCompactOnOverflow(ref, contentKey);
  return (
    <div
      data-testid="row"
      ref={(node) => {
        ref.current = node;
        if (node) {
          stubLayout(node, () => fullWidth);
        }
      }}
      data-compact={compact ? "true" : undefined}
    />
  );
}

describe("useCompactOnOverflow", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    fullWidth = FULL_LAYOUT_WIDTH;
    resizeCallback = null;
  });

  it("compacts when the full layout is wider than the element", () => {
    render(<Row contentKey="en" />);
    expect(screen.getByTestId("row")).toHaveAttribute("data-compact", "true");
  });

  it("stays in full layout when it fits", () => {
    fullWidth = AVAILABLE_WIDTH;
    render(<Row contentKey="en" />);
    expect(screen.getByTestId("row")).not.toHaveAttribute("data-compact");
  });

  it("measures the full layout while compact, so it does not flip back and forth", () => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: ResizeObserverCallback) {
          resizeCallback = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    render(<Row contentKey="en" />);
    const row = screen.getByTestId("row");
    expect(row).toHaveAttribute("data-compact", "true");

    // A resize while compact: the compact layout fits, the full one still does not.
    act(() => resizeCallback?.([], {} as ResizeObserver));
    expect(row).toHaveAttribute("data-compact", "true");

    // The window grows until the full layout fits.
    fullWidth = AVAILABLE_WIDTH;
    act(() => resizeCallback?.([], {} as ResizeObserver));
    expect(row).not.toHaveAttribute("data-compact");
  });

  it("re-measures when the content changes without a resize", () => {
    fullWidth = AVAILABLE_WIDTH;
    const { rerender } = render(<Row contentKey="en" />);
    expect(screen.getByTestId("row")).not.toHaveAttribute("data-compact");

    fullWidth = FULL_LAYOUT_WIDTH;
    rerender(<Row contentKey="fr" />);
    expect(screen.getByTestId("row")).toHaveAttribute("data-compact", "true");
  });
});
