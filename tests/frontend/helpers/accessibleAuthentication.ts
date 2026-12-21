import { createEvent, fireEvent } from "@testing-library/react";
import { expect } from "vitest";

/**
 * WCAG 2.2 SC 3.3.8 Accessible Authentication (US-13.7-AC01).
 *
 * A sign-in field must let password managers and the clipboard fill it in, so
 * nobody has to remember or retype a secret: it carries the expected
 * `autocomplete` token, and pasting into it is not blocked.
 */
export function expectAccessibleAuthField(field: HTMLElement, autocompleteToken: string): void {
  expect(field).toHaveAttribute("autocomplete", autocompleteToken);
  const paste = createEvent.paste(field);
  fireEvent(field, paste);
  expect(paste.defaultPrevented).toBe(false);
}
