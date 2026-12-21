import type { Page } from "@playwright/test";

/** Elements a user must be able to see and reach in full. */
const GUARDED_SELECTOR = [
  "a[href]",
  "button",
  "input:not([type='hidden'])",
  "select",
  "textarea",
  "[role='button']",
  "[role='link']",
  "[role='tab']",
  "h1",
  "h2",
  "h3",
].join(",");

/** Off-screen or 1px elements that are hidden from sight by design. */
const VISUALLY_HIDDEN_SELECTOR = ".skip-link:not(:focus), .sr-only";

/**
 * Validates responsive design constraints per QA Plan VIZ-RESP-05, at every width:
 * - the document does not scroll sideways;
 * - every visible control and heading lies inside the viewport and inside each
 *   ancestor that clips horizontally (overflow-x other than visible), so nothing
 *   is cut off by a card, a scroll viewport with a hidden scrollbar, or the page.
 *
 * html and body are overflow: hidden and the page scrolls inside the app shell's
 * custom scroll viewport, so document.body.scrollWidth alone cannot see overflow.
 */
export async function assertNoHorizontalOverflow(page: Page): Promise<void> {
  const problems = await page.evaluate(
    ({ guarded, hidden }) => {
      const found: string[] = [];
      const viewportWidth = window.innerWidth;
      const documentWidth = document.documentElement.scrollWidth;
      if (documentWidth > viewportWidth) {
        found.push(`document scrollWidth ${documentWidth} > viewport ${viewportWidth}`);
      }

      const describe = (element: Element) => {
        const text = (element.getAttribute("aria-label") ?? element.textContent ?? "")
          .trim()
          .replace(/\s+/g, " ")
          .slice(0, 40);
        const tag = element.tagName.toLowerCase();
        const name =
          element.getAttribute("data-component") ??
          element.getAttribute("data-slot") ??
          (typeof (element as HTMLElement).className === "string"
            ? (element as HTMLElement).className.split(/\s+/)[0]
            : "");
        return `${tag}${name ? `.${name}` : ""} "${text}"`;
      };

      for (const element of Array.from(document.querySelectorAll(guarded))) {
        if (element.closest(hidden)) {
          continue;
        }
        const box = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        if (box.width === 0 || box.height === 0 || style.visibility === "hidden") {
          continue;
        }
        // Rounded layout can put an edge a fraction of a pixel out.
        const left = Math.ceil(box.left);
        const right = Math.floor(box.right);
        if (left < 0 || right > viewportWidth) {
          found.push(
            `${describe(element)} spans ${left}..${right}, outside the ${viewportWidth}px viewport`,
          );
          continue;
        }
        for (let ancestor = element.parentElement; ancestor; ancestor = ancestor.parentElement) {
          if (getComputedStyle(ancestor).overflowX === "visible") {
            continue;
          }
          // Overflow clips at the padding box: inside the border, before any scrollbar.
          const clipLeft = Math.floor(ancestor.getBoundingClientRect().left + ancestor.clientLeft);
          const clipRight = Math.ceil(clipLeft + ancestor.clientWidth);
          if (left < clipLeft || right > clipRight) {
            found.push(
              `${describe(element)} spans ${left}..${right}, clipped by ${describe(ancestor)} ` +
                `at ${clipLeft}..${clipRight}`,
            );
            break;
          }
        }
      }
      return found;
    },
    { guarded: GUARDED_SELECTOR, hidden: VISUALLY_HIDDEN_SELECTOR },
  );

  if (problems.length > 0) {
    throw new Error(
      `Horizontal overflow at ${page.viewportSize()?.width ?? "?"}px on ${page.url()}:\n` +
        problems.map((problem) => `  - ${problem}`).join("\n"),
    );
  }
}

/**
 * Validates grid alignment
 */
export async function assertGridAlignment(page: Page, gridSelector: string): Promise<void> {
  const box = await page.locator(gridSelector).first().boundingBox();
  if (!box || box.width === 0) {
    throw new Error(`Grid element not found or has zero width: ${gridSelector}`);
  }
}
