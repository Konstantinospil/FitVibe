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
vi.mock("../../src/i18n/locales/de/settings.json", () => {
  requested.push("settings/de");
  return { default: { title: "Einstellungen" } };
});
vi.mock("../../src/i18n/locales/de/liveWorkout.json", () => {
  requested.push("liveWorkout/de");
  return { default: { title: "Training" } };
});

import { prefetchPageStrings } from "../../src/i18n/pageStrings";

describe("prefetchPageStrings (#634)", () => {
  afterEach(() => {
    window.localStorage.removeItem(LANGUAGE_STORAGE_KEY);
    requested.length = 0;
  });

  it("starts only the current page's strings, in the start-up language", async () => {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, "de");
    prefetchPageStrings("/terms");
    await vi.waitFor(() => expect(requested).toEqual(["terms/de"]));
    prefetchPageStrings("/Privacy/");
    await vi.waitFor(() => expect(requested).toEqual(["terms/de", "privacy/de"]));
    prefetchPageStrings("/settings");
    await vi.waitFor(() => expect(requested).toContain("settings/de"));
    // The live workout and its start page share one bundle.
    prefetchPageStrings("/start");
    prefetchPageStrings("/start/session-1");
    await vi.waitFor(() =>
      expect(requested).toEqual(["terms/de", "privacy/de", "settings/de", "liveWorkout/de"]),
    );
  });

  it("requests nothing on other pages; the cookie policy ships with the app strings", async () => {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, "de");
    for (const path of ["/cookie", "/sessions/session-1", "/dashboard", "/"]) {
      prefetchPageStrings(path);
    }
    await vi.dynamicImportSettled();
    expect(requested).toEqual([]);
  });
});
