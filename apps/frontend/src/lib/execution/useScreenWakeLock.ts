import { useEffect } from "react";

/**
 * Keeps the screen on while `active`, so a phone doesn't lock during timed rounds
 * (ADR-069). The browser drops the lock whenever the page is hidden; it is taken again
 * when the page returns. Without support, or if the device refuses (battery saver), the
 * screen turns off as usual and the rounds are caught up later.
 */
export function useScreenWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) {
      return undefined;
    }
    let ended = false;
    let lock: WakeLockSentinel | null = null;
    const acquire = async () => {
      if (document.visibilityState !== "visible") {
        return;
      }
      try {
        const granted = await navigator.wakeLock.request("screen");
        if (ended) {
          await granted.release();
        } else {
          lock = granted;
        }
      } catch {
        lock = null;
      }
    };
    const onVisible = () => void acquire();
    void acquire();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      ended = true;
      document.removeEventListener("visibilitychange", onVisible);
      void lock?.release().catch(() => undefined);
    };
  }, [active]);
}
