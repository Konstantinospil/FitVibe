import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearAuthenticatedPrefetch,
  hasStoredSession,
  startAuthenticatedPrefetch,
  startGuestLegalDocumentPrefetch,
  takePrefetched,
  takePrefetchedLegalDocument,
} from "../../../apps/frontend/src/utils/authenticatedPrefetch";
import { useAuthStore } from "../../../apps/frontend/src/store/auth.store";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("authenticatedPrefetch", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    clearAuthenticatedPrefetch();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    clearAuthenticatedPrefetch();
    vi.unstubAllGlobals();
  });

  it("starts the three reads once, as credentialed GETs", () => {
    fetchMock.mockResolvedValue(jsonResponse({}));

    startAuthenticatedPrefetch();
    startAuthenticatedPrefetch();

    expect(fetchMock).toHaveBeenCalledTimes(3);
    const urls = fetchMock.mock.calls.map(([url]) => String(url));
    expect(urls).toEqual([
      "/api/v1/users/me/preferences",
      "/api/v1/auth/legal-documents/status",
      "/api/v1/auth/admin-password/status",
    ]);
    for (const [, init] of fetchMock.mock.calls) {
      expect(init).toMatchObject({ method: "GET", credentials: "include" });
    }
  });

  it("serves an early result once, then uses the normal request", async () => {
    fetchMock.mockImplementation((url) =>
      Promise.resolve(jsonResponse({ language: "de", from: String(url) })),
    );
    startAuthenticatedPrefetch();
    const load = vi.fn().mockResolvedValue({ language: "en", from: "api-client" });

    await expect(takePrefetched("preferences", load)).resolves.toEqual({
      language: "de",
      from: "/api/v1/users/me/preferences",
    });
    expect(load).not.toHaveBeenCalled();

    await expect(takePrefetched("preferences", load)).resolves.toEqual({
      language: "en",
      from: "api-client",
    });
    expect(load).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["an error status", () => Promise.resolve(jsonResponse({ error: "expired" }, 401))],
    ["a network failure", () => Promise.reject(new TypeError("Failed to fetch"))],
    ["a body that is not JSON", () => Promise.resolve(new Response("<html>", { status: 200 }))],
  ])("leaves %s to the API client", async (_case, respond) => {
    fetchMock.mockImplementation(respond);
    startAuthenticatedPrefetch();
    const load = vi.fn().mockResolvedValue({ terms: { needsAcceptance: false } });

    await expect(takePrefetched("legalDocumentsStatus", load)).resolves.toEqual({
      terms: { needsAcceptance: false },
    });
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("discards unused results when the session changes", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ passwordChangeRequired: false }));
    startAuthenticatedPrefetch();
    clearAuthenticatedPrefetch();
    const load = vi.fn().mockResolvedValue({ passwordChangeRequired: true });

    await expect(takePrefetched("adminPasswordStatus", load)).resolves.toEqual({
      passwordChangeRequired: true,
    });
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("uses the normal request when no prefetch was started", async () => {
    const load = vi.fn().mockResolvedValue({ language: "fr" });
    await expect(takePrefetched("preferences", load)).resolves.toEqual({ language: "fr" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reads the same session flag the auth store writes", () => {
    window.sessionStorage.clear();
    expect(hasStoredSession()).toBe(false);
    useAuthStore.getState().signIn({ id: "user-1", username: "runner" } as never);
    expect(hasStoredSession()).toBe(true);
    window.sessionStorage.clear();
    useAuthStore.setState({ isAuthenticated: false, user: null });
  });

  describe("published legal document on a legal page", () => {
    const originalPath = window.location.pathname;
    afterEach(() => window.history.replaceState(null, "", originalPath));

    it("reads the document in the account language and serves only a matching request", async () => {
      window.history.replaceState(null, "", "/privacy");
      fetchMock.mockImplementation((url) =>
        Promise.resolve(
          String(url).startsWith("/api/v1/users/me/preferences")
            ? jsonResponse({ language: "de-CH" })
            : jsonResponse({ url: String(url) }),
        ),
      );
      startAuthenticatedPrefetch();
      const load = vi.fn().mockResolvedValue({ url: "api-client" });

      // Another document or language is not served from the early read.
      await expect(takePrefetchedLegalDocument("privacy", "en", load)).resolves.toEqual({
        url: "api-client",
      });
      expect(fetchMock.mock.calls.map(([url]) => String(url))).toContain(
        "/api/v1/legal/documents/privacy?language=de",
      );

      clearAuthenticatedPrefetch();
      startAuthenticatedPrefetch();
      await expect(takePrefetchedLegalDocument("privacy", "de", load)).resolves.toEqual({
        url: "/api/v1/legal/documents/privacy?language=de",
      });
      // Consumed: the next call uses the normal request.
      await expect(takePrefetchedLegalDocument("privacy", "de", load)).resolves.toEqual({
        url: "api-client",
      });
    });

    it("reads the document early for a guest, in the language the app will use", async () => {
      window.history.replaceState(null, "", "/privacy");
      window.localStorage.setItem("fitvibe:language", "fr");
      fetchMock.mockImplementation((url) => Promise.resolve(jsonResponse({ url: String(url) })));
      startGuestLegalDocumentPrefetch();
      startGuestLegalDocumentPrefetch();
      window.localStorage.removeItem("fitvibe:language");

      const url = "/api/v1/legal/documents/privacy?language=fr";
      expect(fetchMock.mock.calls.map(([called]) => String(called))).toEqual([url]);
      const load = vi.fn();
      await expect(takePrefetchedLegalDocument("privacy", "fr", load)).resolves.toEqual({ url });
      expect(load).not.toHaveBeenCalled();
    });

    it("serves the server's English answer for a language the app doesn't have", async () => {
      window.history.replaceState(null, "", "/terms");
      const language = vi.spyOn(window.navigator, "language", "get").mockReturnValue("it-IT");
      fetchMock.mockResolvedValue(jsonResponse({ language: "en" }));
      startGuestLegalDocumentPrefetch();
      language.mockRestore();

      const load = vi.fn();
      await expect(takePrefetchedLegalDocument("terms", "en", load)).resolves.toEqual({
        language: "en",
      });
      expect(load).not.toHaveBeenCalled();
    });

    it("reads nothing early for a guest on other pages", () => {
      window.history.replaceState(null, "", "/login");
      startGuestLegalDocumentPrefetch();
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("does not read a document on other pages", () => {
      window.history.replaceState(null, "", "/library");
      fetchMock.mockResolvedValue(jsonResponse({ language: "en" }));
      startAuthenticatedPrefetch();
      expect(fetchMock).toHaveBeenCalledTimes(3);
    });
  });
});
