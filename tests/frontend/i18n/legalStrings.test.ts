import { afterEach, describe, expect, it, vi } from "vitest";
import { LANGUAGE_STORAGE_KEY } from "../../src/i18n/language";

const { requested } = vi.hoisted(() => ({ requested: [] as string[] }));
vi.mock("../../src/i18n/locales/de/terms.json", () => {
  requested.push("terms/de");
  return { default: { title: "AGB" } };
});
vi.mock("../../src/i18n/locales/de/privacy.json", () => {
  requested.push("privacy/de");
  return { default: { title: "Datenschutz" } };
});

import { prefetchLegalStrings } from "../../src/i18n/legalStrings";

describe("prefetchLegalStrings (#634)", () => {
  afterEach(() => {
    window.localStorage.removeItem(LANGUAGE_STORAGE_KEY);
    requested.length = 0;
  });

  it("starts only the current legal page's strings, in the start-up language", async () => {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, "de");
    prefetchLegalStrings("/terms");
    await vi.waitFor(() => expect(requested).toEqual(["terms/de"]));
    prefetchLegalStrings("/Privacy/");
    await vi.waitFor(() => expect(requested).toEqual(["terms/de", "privacy/de"]));
  });

  it("requests nothing on other pages; the cookie policy ships with the app strings", async () => {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, "de");
    for (const path of ["/cookie", "/settings", "/dashboard", "/"]) {
      prefetchLegalStrings(path);
    }
    await vi.dynamicImportSettled();
    expect(requested).toEqual([]);
  });
});
