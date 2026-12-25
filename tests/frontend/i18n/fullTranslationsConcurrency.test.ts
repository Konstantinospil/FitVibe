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
    // the Terms and Privacy pages need them (ensureLegalTranslationsLoaded).
    expect(config.default.getResource("en", "translation", "homeSurface")).toBeDefined();
    expect(config.default.getResource("en", "translation", "settings")).toBeUndefined();
    const terms = config.default.getResource("en", "translation", "terms") as
      Record<string, unknown> | undefined;
    expect(terms && "section1" in terms).toBe(false);
  });

  it("loads the legal documents only when a legal page asks for them", async () => {
    const config = await import("../../src/i18n/config");
    await Promise.all([config.ensurePrivateTranslationsLoaded(), config.minimalTranslationsReady]);
    await Promise.all([
      config.ensureLegalTranslationsLoaded("terms"),
      config.ensureLegalTranslationsLoaded("privacy"),
    ]);

    const terms = config.default.getResource("en", "translation", "terms") as Record<
      string,
      unknown
    >;
    const privacy = config.default.getResource("en", "translation", "privacy") as Record<
      string,
      unknown
    >;
    expect("section1" in terms).toBe(true);
    expect("consent" in privacy).toBe(true);
    // The app's own short entries for the legal pages are kept, not replaced.
    expect(terms.title).toBeTruthy();
  });

  it("loads only the asked document's strings, and none for the cookie policy", async () => {
    const config = await import("../../src/i18n/config");
    await Promise.all([config.ensurePrivateTranslationsLoaded(), config.minimalTranslationsReady]);
    const hasDocumentBody = (documentType: string) => {
      const strings = config.default.getResource("en", "translation", documentType) as
        Record<string, unknown> | undefined;
      return Boolean(strings && "section1" in strings);
    };

    // The cookie policy renders from the app strings, which are already there.
    expect(hasDocumentBody("cookie")).toBe(true);
    await config.ensureLegalTranslationsLoaded("cookie");
    expect(hasDocumentBody("terms")).toBe(false);
    expect(hasDocumentBody("privacy")).toBe(false);

    await config.ensureLegalTranslationsLoaded("terms");
    expect(hasDocumentBody("terms")).toBe(true);
    expect(hasDocumentBody("privacy")).toBe(false);
  });

  it("brings only the documents in use along on a language switch", async () => {
    const config = await import("../../src/i18n/config");
    await Promise.all([config.ensurePrivateTranslationsLoaded(), config.minimalTranslationsReady]);
    await config.ensureLegalTranslationsLoaded("privacy");
    await config.loadLanguageTranslations("de");

    const germanPrivacy = config.default.getResource("de", "translation", "privacy") as
      Record<string, unknown> | undefined;
    const germanTerms = config.default.getResource("de", "translation", "terms") as
      Record<string, unknown> | undefined;
    expect(germanPrivacy && "consent" in germanPrivacy).toBe(true);
    expect(germanTerms && "section1" in germanTerms).toBeFalsy();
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
