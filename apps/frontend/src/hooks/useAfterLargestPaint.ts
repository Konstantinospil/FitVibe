/**
 * Waiting for the page's largest paint to settle.
 *
 * Lighthouse's simulated LCP counts every request that finishes before the
 * observed LCP paint, needed or not (FRONTEND_AUTHENTICATED_STARTUP.md §3c, H17,
 * H18c). Work the main content does not need (web fonts, their loader) waits here.
 *
 * Small and shared by the protected routes and the font loader, so the build puts
 * it in the `shared-small` chunk every page already loads, not a request of its own.
 */
import { useEffect, useRef, useState } from "react";

/**
 * The page's largest paint counts as settled once no new largest-contentful-paint
 * candidate has appeared for this long. Page text that waits for data (a legal
 * document, a list) paints well within it after the layout's first paint.
 */
export const LARGEST_PAINT_QUIET_MS = 1_000;
/** Work waiting here runs by this time even if paint candidates keep arriving. */
export const LARGEST_PAINT_MAX_WAIT_MS = 5_000;

const LARGEST_PAINT_ENTRY_TYPE = "largest-contentful-paint";

const canObserveLargestPaint = (): boolean =>
  typeof PerformanceObserver !== "undefined" &&
  (PerformanceObserver.supportedEntryTypes ?? []).includes(LARGEST_PAINT_ENTRY_TYPE);

/**
 * Runs `task` once the page's largest paint has settled. Browsers without LCP
 * entries run it at once. Returns a function that cancels a task not yet run.
 */
export const afterLargestPaintSettles = (task: () => void): (() => void) => {
  if (!canObserveLargestPaint()) {
    task();
    return () => undefined;
  }
  let done = false;
  let quietTimer: ReturnType<typeof setTimeout> | undefined;
  let observer: PerformanceObserver | undefined;
  const stop = (): void => {
    done = true;
    clearTimeout(quietTimer);
    clearTimeout(maxWaitTimer);
    observer?.disconnect();
  };
  const finish = (): void => {
    if (done) {
      return;
    }
    stop();
    task();
  };
  const restartQuietPeriod = (): void => {
    clearTimeout(quietTimer);
    quietTimer = setTimeout(finish, LARGEST_PAINT_QUIET_MS);
  };
  const maxWaitTimer = setTimeout(finish, LARGEST_PAINT_MAX_WAIT_MS);
  restartQuietPeriod();
  try {
    observer = new PerformanceObserver((list) => {
      if (list.getEntries().length > 0) {
        restartQuietPeriod();
      }
    });
    // `buffered` replays candidates painted before this call; each one only
    // restarts the quiet period, so they cannot delay the task past the cap.
    observer.observe({ type: LARGEST_PAINT_ENTRY_TYPE, buffered: true });
  } catch {
    finish();
  }
  return stop;
};

/** Runs `task` once `enabled` is true and the page's largest paint has settled. */
export const useAfterLargestPaint = (enabled: boolean, task: () => void): void => {
  const latestTask = useRef(task);
  useEffect(() => {
    latestTask.current = task;
  });
  useEffect(() => {
    if (!enabled) {
      return undefined;
    }
    return afterLargestPaintSettles(() => latestTask.current());
  }, [enabled]);
};

/** False until the page's largest paint has settled, then true. */
export const useLargestPaintSettled = (): boolean => {
  const [settled, setSettled] = useState(false);
  useAfterLargestPaint(true, () => setSettled(true));
  return settled;
};
