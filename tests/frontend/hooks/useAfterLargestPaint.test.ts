import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  afterLargestPaintSettles,
  LARGEST_PAINT_QUIET_MS,
} from "../../../apps/frontend/src/hooks/useAfterLargestPaint";

describe("afterLargestPaintSettles", () => {
  class LargestPaintObserver {
    static supportedEntryTypes = ["largest-contentful-paint"];
    static instances: LargestPaintObserver[] = [];
    disconnected = false;
    constructor() {
      LargestPaintObserver.instances.push(this);
    }
    observe() {}
    disconnect() {
      this.disconnected = true;
    }
  }

  beforeEach(() => {
    vi.useFakeTimers();
    LargestPaintObserver.instances = [];
    vi.stubGlobal("PerformanceObserver", LargestPaintObserver);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("runs the task after the quiet period", () => {
    const task = vi.fn();
    afterLargestPaintSettles(task);
    vi.advanceTimersByTime(LARGEST_PAINT_QUIET_MS - 1);
    expect(task).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(task).toHaveBeenCalledTimes(1);
  });

  it("never runs a cancelled task and stops observing", () => {
    const task = vi.fn();
    const cancel = afterLargestPaintSettles(task);
    cancel();
    vi.runAllTimers();
    expect(task).not.toHaveBeenCalled();
    expect(LargestPaintObserver.instances[0].disconnected).toBe(true);
  });

  it("runs at once where the browser reports no largest paint", () => {
    vi.unstubAllGlobals();
    vi.stubGlobal("PerformanceObserver", undefined);
    const task = vi.fn();
    afterLargestPaintSettles(task);
    expect(task).toHaveBeenCalledTimes(1);
  });
});
