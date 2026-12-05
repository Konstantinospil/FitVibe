/**
 * Font Loader tests
 * Faces are registered through the CSS Font Loading API (#650): an injected
 * <style> is blocked by the production CSP, FontFace objects are not.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  APP_FONT_MARKER_ID,
  FONT_IDLE_FALLBACK_DELAY_MS,
  FONT_IDLE_TIMEOUT_MS,
  LARGEST_PAINT_MAX_WAIT_MS,
  LARGEST_PAINT_QUIET_MS,
  PUBLIC_FONT_MARKER_ID,
  PUBLIC_FONT_FACES,
  loadAppFonts,
  loadFontsAsync,
  loadPublicFonts,
} from "../../src/utils/fontLoader.js";
import { APP_FONT_FACES } from "../../src/utils/appFontLoader.js";

interface RecordedFace {
  family: string;
  source: string;
  descriptors: FontFaceDescriptors;
}

class FakeFontFace {
  constructor(
    readonly family: string,
    readonly source: string,
    readonly descriptors: FontFaceDescriptors,
  ) {}
}

const idleNow = () => {
  window.requestIdleCallback = vi.fn((callback: IdleRequestCallback) => {
    setTimeout(() => callback({ didTimeout: false, timeRemaining: () => 16.67 }), 0);
    return 1;
  });
};

describe("fontLoader", () => {
  let added: RecordedFace[];
  let originalRequestIdleCallback: typeof window.requestIdleCallback | undefined;
  let originalRequestAnimationFrame: typeof window.requestAnimationFrame;
  let originalFonts: PropertyDescriptor | undefined;

  const clearMarkers = () => {
    document.getElementById(PUBLIC_FONT_MARKER_ID)?.remove();
    document.getElementById(APP_FONT_MARKER_ID)?.remove();
    document.body.classList.remove("fonts-loaded");
  };

  beforeEach(() => {
    vi.useFakeTimers();
    clearMarkers();
    added = [];
    vi.stubGlobal("FontFace", FakeFontFace);
    originalFonts = Object.getOwnPropertyDescriptor(document, "fonts");
    Object.defineProperty(document, "fonts", {
      configurable: true,
      value: { add: vi.fn((face: RecordedFace) => added.push(face)) },
    });
    originalRequestIdleCallback = window.requestIdleCallback;
    originalRequestAnimationFrame = window.requestAnimationFrame;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    clearMarkers();
    if (originalFonts) {
      Object.defineProperty(document, "fonts", originalFonts);
    } else {
      // @ts-expect-error - remove the test stub when jsdom had no FontFaceSet
      delete document.fonts;
    }
    if (originalRequestIdleCallback) {
      window.requestIdleCallback = originalRequestIdleCallback;
    }
    window.requestAnimationFrame = originalRequestAnimationFrame;
  });

  it("should return early when window is undefined (SSR)", () => {
    const originalWindow = global.window;
    // @ts-expect-error - intentionally setting window to undefined for SSR test
    global.window = undefined;

    try {
      expect(() => loadFontsAsync()).not.toThrow();
      expect(added).toHaveLength(0);
    } finally {
      global.window = originalWindow;
    }
  });

  it("should do nothing when the Font Loading API is unavailable", () => {
    idleNow();
    vi.stubGlobal("FontFace", undefined);

    loadPublicFonts();
    vi.advanceTimersByTime(1);

    expect(added).toHaveLength(0);
    expect(document.getElementById(PUBLIC_FONT_MARKER_ID)).toBeNull();
  });

  it("should use requestIdleCallback when available", () => {
    idleNow();

    loadFontsAsync();

    expect(window.requestIdleCallback).toHaveBeenCalledWith(expect.any(Function), {
      timeout: FONT_IDLE_TIMEOUT_MS,
    });
    vi.advanceTimersByTime(1);
    expect(added.map((face) => face.family)).toEqual(["Inter", "Inter", "Inter"]);
  });

  it("should fallback to setTimeout when requestIdleCallback is not available", () => {
    // @ts-expect-error - intentionally removing requestIdleCallback
    delete window.requestIdleCallback;

    loadFontsAsync();
    vi.advanceTimersByTime(FONT_IDLE_FALLBACK_DELAY_MS - 1);
    expect(added).toHaveLength(0);

    vi.advanceTimersByTime(1);
    expect(added).toHaveLength(3);
  });

  it("should register faces with the Font Loading API instead of an inline <style>", () => {
    idleNow();

    loadPublicFonts();
    vi.advanceTimersByTime(1);

    expect(document.querySelector("style")).toBeNull();
    for (const face of added) {
      expect(face).toBeInstanceOf(FakeFontFace);
      expect(face.source).toMatch(/^url\(".+\.woff2"\) format\("woff2-variations"\)$/);
      expect(face.descriptors.unicodeRange).toBeTruthy();
      expect(face.descriptors.weight).toBe("100 900");
    }
    expect(added.map((face) => face.descriptors.unicodeRange)).toEqual(
      PUBLIC_FONT_FACES.map((face) => face.unicodeRange),
    );
  });

  it("should register Inter only on public pages", () => {
    idleNow();

    loadPublicFonts();
    vi.advanceTimersByTime(1);

    expect(added.every((face) => face.family === "Inter")).toBe(true);
    expect(added.some((face) => face.source.includes(".ttf"))).toBe(false);
  });

  it("should not register fonts twice", () => {
    idleNow();

    loadFontsAsync();
    vi.advanceTimersByTime(1);
    loadFontsAsync();
    vi.advanceTimersByTime(1);

    expect(added).toHaveLength(3);
    expect(document.querySelectorAll(`#${PUBLIC_FONT_MARKER_ID}`)).toHaveLength(1);
  });

  it("should record the registered faces on a CSP-neutral <meta> marker", () => {
    idleNow();

    loadPublicFonts();
    vi.advanceTimersByTime(1);

    const marker = document.getElementById(PUBLIC_FONT_MARKER_ID);
    expect(marker?.tagName).toBe("META");
    expect(marker?.parentElement).toBe(document.head);
    expect(JSON.parse(marker?.getAttribute("content") ?? "[]")).toEqual(PUBLIC_FONT_FACES);
  });

  it("should add fonts-loaded class to body after registration", () => {
    idleNow();
    const mockRequestAnimationFrame = vi.fn((callback: FrameRequestCallback) => {
      setTimeout(callback, 0);
      return 1;
    });
    window.requestAnimationFrame = mockRequestAnimationFrame;

    loadFontsAsync();
    vi.advanceTimersByTime(1);
    expect(mockRequestAnimationFrame).toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(document.body.classList.contains("fonts-loaded")).toBe(true);
  });

  it("should register Roboto Flex only via loadAppFonts", async () => {
    idleNow();

    loadAppFonts();
    await vi.runAllTimersAsync();

    expect(added.map((face) => face.family)).toEqual(["Roboto Flex", "Roboto Flex", "Roboto Flex"]);
    expect(added.every((face) => face.descriptors.display === "swap")).toBe(true);
    expect(added.every((face) => face.descriptors.weight === "100 1000")).toBe(true);
    expect(document.getElementById(APP_FONT_MARKER_ID)?.tagName).toBe("META");
    expect(APP_FONT_FACES.every((face) => face.family === "Roboto Flex")).toBe(true);
  });

  it("should handle requestIdleCallback timeout", () => {
    window.requestIdleCallback = vi.fn((callback: IdleRequestCallback) => {
      setTimeout(() => callback({ didTimeout: true, timeRemaining: () => 0 }), 3000);
      return 1;
    });

    loadFontsAsync();
    vi.advanceTimersByTime(3000);

    expect(added).toHaveLength(3);
  });

  describe("after the largest paint settles (H17)", () => {
    // Stands in for the browser's PerformanceObserver with LCP entries.
    class FakeLargestPaintObserver {
      static supportedEntryTypes = ["largest-contentful-paint"];
      static instances: FakeLargestPaintObserver[] = [];
      observed: PerformanceObserverInit | undefined;
      disconnected = false;
      constructor(readonly callback: PerformanceObserverCallback) {
        FakeLargestPaintObserver.instances.push(this);
      }
      observe(options: PerformanceObserverInit) {
        this.observed = options;
      }
      disconnect() {
        this.disconnected = true;
      }
      paint() {
        const list = { getEntries: () => [{}] } as unknown as PerformanceObserverEntryList;
        this.callback(list, this as unknown as PerformanceObserver);
      }
    }

    beforeEach(() => {
      FakeLargestPaintObserver.instances = [];
      vi.stubGlobal("PerformanceObserver", FakeLargestPaintObserver);
      idleNow();
    });

    it("waits for a quiet period after the last paint candidate, buffered from page start", () => {
      loadPublicFonts();
      const [observer] = FakeLargestPaintObserver.instances;
      expect(observer.observed).toEqual({ type: "largest-contentful-paint", buffered: true });

      vi.advanceTimersByTime(LARGEST_PAINT_QUIET_MS - 1);
      // Data-driven page text (e.g. a legal document) paints: wait again.
      observer.paint();
      vi.advanceTimersByTime(LARGEST_PAINT_QUIET_MS - 1);
      expect(window.requestIdleCallback).not.toHaveBeenCalled();
      expect(added).toHaveLength(0);

      vi.advanceTimersByTime(1);
      expect(observer.disconnected).toBe(true);
      vi.advanceTimersByTime(1);
      expect(added).toHaveLength(PUBLIC_FONT_FACES.length);
    });

    it("registers faces by the cap even if paint candidates keep arriving", () => {
      loadPublicFonts();
      const [observer] = FakeLargestPaintObserver.instances;
      const step = LARGEST_PAINT_QUIET_MS / 2;
      for (let elapsed = 0; elapsed < LARGEST_PAINT_MAX_WAIT_MS - step; elapsed += step) {
        vi.advanceTimersByTime(step);
        observer.paint();
      }
      expect(added).toHaveLength(0);

      vi.advanceTimersByTime(step);
      vi.advanceTimersByTime(1);
      expect(added).toHaveLength(PUBLIC_FONT_FACES.length);
      expect(observer.disconnected).toBe(true);
    });

    it("registers each font group once when paints arrive after the faces", () => {
      loadPublicFonts();
      const [observer] = FakeLargestPaintObserver.instances;
      vi.advanceTimersByTime(LARGEST_PAINT_QUIET_MS + 1);
      observer.paint();
      vi.advanceTimersByTime(LARGEST_PAINT_MAX_WAIT_MS);

      expect(added).toHaveLength(PUBLIC_FONT_FACES.length);
      expect(window.requestIdleCallback).toHaveBeenCalledTimes(1);
    });

    it("falls back to registering at once when observing LCP throws", () => {
      class ThrowingObserver extends FakeLargestPaintObserver {
        override observe(): void {
          throw new Error("unsupported");
        }
      }
      vi.stubGlobal("PerformanceObserver", ThrowingObserver);

      loadPublicFonts();
      vi.advanceTimersByTime(1);

      expect(added).toHaveLength(PUBLIC_FONT_FACES.length);
    });

    it("does not wait where the browser has no LCP entries", () => {
      FakeLargestPaintObserver.supportedEntryTypes = [];
      try {
        loadPublicFonts();
        vi.advanceTimersByTime(1);
        expect(added).toHaveLength(PUBLIC_FONT_FACES.length);
        expect(FakeLargestPaintObserver.instances).toHaveLength(0);
      } finally {
        FakeLargestPaintObserver.supportedEntryTypes = ["largest-contentful-paint"];
      }
    });
  });

  it("should use font-display optional so late Inter cannot become LCP", () => {
    idleNow();

    loadFontsAsync();
    vi.advanceTimersByTime(1);

    expect(added.every((face) => face.descriptors.display === "optional")).toBe(true);
  });
});
