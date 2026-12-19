import { useLayoutEffect, useState, type RefObject } from "react";

/**
 * Reports whether an element's full layout is wider than the element itself.
 *
 * The caller renders `data-compact="true"` on the same element while this
 * returns true, and its CSS collapses content under that attribute. Each
 * measurement briefly removes the attribute so the full (non-compact) layout is
 * read; otherwise compact mode would always "fit" and flip back, oscillating.
 * The attribute is restored before the browser paints.
 *
 * `contentKey` must change whenever the content's natural width can change
 * without the element resizing, for example when the language changes.
 */
export function useCompactOnOverflow(
  ref: RefObject<HTMLElement | null>,
  contentKey: string,
): boolean {
  const [compact, setCompact] = useState(false);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) {
      return;
    }

    const measure = () => {
      const rendered = element.dataset.compact;
      delete element.dataset.compact;
      let overflows: boolean;
      try {
        overflows = element.scrollWidth > element.clientWidth;
      } finally {
        if (rendered !== undefined) {
          element.dataset.compact = rendered;
        }
      }
      setCompact(overflows);
    };

    measure();
    if (typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, contentKey]);

  return compact;
}
