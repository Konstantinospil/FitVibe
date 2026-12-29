import { beforeEach, describe, expect, it, vi } from "vitest";

// #634: main.tsx starts the full bundle early and ProtectedRoutes awaits it
// later. Both must share one download and one registration.
describe("loadFullTranslations concurrency", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it("shares one in-flight load between concurrent callers", async () => {
    const config = await import("../../src/i18n/config");
    const first = config.loadFullTranslations();
    // A second caller during the download receives the same promise.
    expect(config.loadFullTranslations()).toBe(first);
    const viaEnsure = config.ensurePrivateTranslationsLoaded();

    await Promise.all([first, viaEnsure]);

    // The app's strings are registered; the legal documents are not, since only
    // the server's drafts start from them (ADR-080).
    expect(config.default.getResource("en", "translation", "homeSurface")).toBeDefined();
    expect(config.default.getResource("en", "translation", "settings")).toBeUndefined();
    const terms = config.default.getResource("en", "translation", "terms") as
      Record<string, unknown> | undefined;
    expect(terms && "section1" in terms).toBe(false);
  });

  it("loads the consent labels of the legal pages, but never the documents", async () => {
    const config = await import("../../src/i18n/config");
    await Promise.all([config.ensurePrivateTranslationsLoaded(), config.minimalTranslationsReady]);
    const get = (language: string, key: string) =>
      config.default.getResource(language, "translation", key) as unknown;
    expect(get("en", "legalConsent")).toBeUndefined();

    await config.ensurePageStringsLoaded("legalConsent");
    expect(get("en", "legalConsent.privacy.revoke")).toBe("Revoke acknowledgement");
    expect(get("en", "terms")).toEqual({ title: "Terms and Conditions" });
    expect(get("en", "privacy")).toEqual({ title: "Privacy Policy" });

    // A language switch brings the labels in use along.
    await config.loadLanguageTranslations("de");
    expect(get("de", "legalConsent.terms.accept")).toBeTruthy();
    expect(get("de", "privacy.section1")).toBeUndefined();
  });

  it("loads a page's strings with it, also in a language that was already there", async () => {
    const config = await import("../../src/i18n/config");
    await Promise.all([config.ensurePrivateTranslationsLoaded(), config.minimalTranslationsReady]);
    await config.loadLanguageTranslations("de");
    await config.default.changeLanguage("de");
    await config.ensurePageStringsLoaded("settings");
    const title = (language: string) =>
      config.default.getResource(language, "translation", "settings.title") as string | undefined;
    expect(title("de")).toBe("Einstellungen");
    expect(title("en")).toBeUndefined();

    // English was loaded before Settings was opened, so it still lacks these strings.
    await config.loadLanguageTranslations("en");
    expect(title("en")).toBe("Settings");
  });

  it("registers the full bundle even when started before the login strings finish", async () => {
    const config = await import("../../src/i18n/config");
    const early = config.ensurePrivateTranslationsLoaded();

    await Promise.all([early, config.minimalTranslationsReady]);

    // Full common strings beyond the minimal login subset must be present.
    const fullKeys = Object.keys(
      (await import("../../src/i18n/locales/en/common.json")).default as Record<string, unknown>,
    );
    const minimalKeys = Object.keys(
      (await import("../../src/i18n/locales/en/minimal-login-common.json")).default as Record<
        string,
        unknown
      >,
    );
    const fullOnly = fullKeys.find((key) => !minimalKeys.includes(key));
    expect(fullOnly).toBeDefined();
    expect(config.default.getResource("en", "translation", fullOnly!)).toBeDefined();
  });
});
