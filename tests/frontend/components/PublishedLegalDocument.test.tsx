import React from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import PublishedLegalDocument from "../../src/components/PublishedLegalDocument";
import { legalDocumentQueryKey } from "../../src/lib/legal/document";
import { DEHYDRATED_STATE_ELEMENT_ID } from "../../src/ssr/dehydratedState";

const { getPublishedLegalDocument, ensureLegalTranslationsLoaded, i18nState } = vi.hoisted(() => ({
  getPublishedLegalDocument: vi.fn(),
  ensureLegalTranslationsLoaded: vi.fn().mockResolvedValue(undefined),
  i18nState: {
    language: "en-US",
    bundle: {} as unknown,
  },
}));

vi.mock("../../src/services/api", () => ({
  getPublishedLegalDocument,
}));

vi.mock("../../src/i18n/config", () => ({
  ensureLegalTranslationsLoaded,
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    i18n: {
      get language() {
        return i18nState.language;
      },
      getResourceBundle: vi.fn((_language: string, namespace: string) =>
        namespace === "translation" ? i18nState.bundle : undefined,
      ),
    },
    t: (key: string, options?: { defaultValue?: string }) => {
      const messages: Record<string, string> = {
        "common.loading": "Loading...",
        "common.error": "Document unavailable.",
      };
      return messages[key] ?? options?.defaultValue ?? key;
    },
  }),
}));

vi.mock("../../src/components/LegalDocumentShell", () => ({
  default: ({
    title,
    effectiveDate,
    version,
    legacyNotice,
    footerAction,
    children,
  }: {
    title: React.ReactNode;
    effectiveDate?: string | null;
    version?: string;
    legacyNotice?: string;
    footerAction?: React.ReactNode;
    children: React.ReactNode;
  }) => (
    <article>
      <h1>{title}</h1>
      {effectiveDate ? <div data-testid="effective-date">{effectiveDate}</div> : null}
      {version ? <div data-testid="version">{version}</div> : null}
      {legacyNotice ? <div data-testid="legacy-notice">{legacyNotice}</div> : null}
      <div>{children}</div>
      {footerAction ? <footer>{footerAction}</footer> : null}
    </article>
  ),
}));

const published = (content: Record<string, unknown>, overrides: Record<string, unknown> = {}) =>
  ({
    documentType: "terms",
    version: "v2",
    changeClass: "material",
    userAction: "accept",
    effectiveAt: "2026-10-01T12:00:00.000Z",
    publishedAt: "2026-10-01T10:00:00.000Z",
    language: "en",
    legacyWithoutSnapshot: false,
    content,
    ...overrides,
  }) as never;

describe("PublishedLegalDocument", () => {
  beforeEach(() => {
    getPublishedLegalDocument.mockReset();
    ensureLegalTranslationsLoaded.mockClear();
    i18nState.language = "en-US";
    i18nState.bundle = {};
  });

  afterEach(() => cleanup());

  it("renders structured authoritative content in natural order", async () => {
    getPublishedLegalDocument.mockResolvedValue(
      published({
        title: "Authoritative Terms",
        eyebrow: "Legal",
        description: "excluded",
        effectiveDate: "excluded",
        section10: { title: "Section 10", content: "Ten" },
        section2: { title: "Section 2", content: "Two" },
        intro: "Introduction",
        count: 7,
        enabled: true,
        nothing: null,
        unsupported: Symbol("ignored"),
        list: [
          "plain",
          { title: "Titled", content: "Body" },
          { title: "Title only" },
          { content: "Content only" },
          { nested: "Nested object value" },
        ],
        table: {
          headers: { first: "Column A", second: "Column B" },
          rows: {
            first: { a: "A1", b: "B1" },
            second: "single cell",
          },
        },
        emptyTable: { headers: {}, rows: {} },
      }),
    );

    render(
      <PublishedLegalDocument
        documentType="terms"
        title="Fallback title"
        footerAction={<button>Footer action</button>}
      />,
    );

    expect(screen.getByRole("status")).toHaveTextContent("Loading...");
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent(
      "Authoritative Terms",
    );
    expect(getPublishedLegalDocument).toHaveBeenCalledWith("terms", "en");
    expect(screen.getByTestId("version")).toHaveTextContent("v2");
    expect(screen.getByTestId("effective-date").textContent).toBeTruthy();
    expect(screen.getByText("Introduction")).toBeInTheDocument();
    expect(screen.queryByText("Legal")).not.toBeInTheDocument();
    expect(screen.queryByText("7")).not.toBeInTheDocument();
    expect(screen.queryByText("true")).not.toBeInTheDocument();
    expect(screen.queryByText("Symbol(ignored)")).not.toBeInTheDocument();
    expect(screen.queryByText("Titled")).not.toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();

    const headings = screen.getAllByRole("heading", { level: 2 }).map((node) => node.textContent);
    expect(headings.indexOf("Section 2")).toBeLessThan(headings.indexOf("Section 10"));
    expect(screen.getByRole("button", { name: "Footer action" })).toBeInTheDocument();
  });

  it.each(["terms", "privacy", "cookie"] as const)(
    "never renders UI translation keys as %s legal content",
    async (documentType) => {
      getPublishedLegalDocument.mockResolvedValue(
        published({
          title: "Document",
          intro: "Authoritative introduction",
          section1: { title: "Legal section", content: "Authoritative body" },
          actions: { acceptAll: "Accept all", saveError: "Save failed" },
          consent: { revoke: "Revoke consent" },
          categories: { marketing: { label: "Marketing" } },
          policy: { link: "Cookie Policy link" },
          revokeConfirm: { message: "Sign out message" },
          enabled: "Enabled status",
          loading: "Loading status",
        }),
      );
      render(<PublishedLegalDocument documentType={documentType} title="Fallback" />);
      expect(await screen.findByText("Authoritative body")).toBeInTheDocument();
      expect(screen.getByText("Authoritative introduction")).toBeInTheDocument();
      for (const leaked of [
        "Accept all",
        "Save failed",
        "Revoke consent",
        "Marketing",
        "Cookie Policy link",
        "Sign out message",
        "Enabled status",
        "Loading status",
      ]) {
        expect(screen.queryByText(leaked)).not.toBeInTheDocument();
      }
    },
  );

  it("falls back to retained localized legacy content and metadata", async () => {
    i18nState.language = "de-DE";
    i18nState.bundle = {
      terms: {
        title: "Historische Bedingungen",
        effectiveDateValue: 20261001,
        section1: { content: "Legacy content" },
      },
    };
    getPublishedLegalDocument.mockResolvedValue(
      published(null as never, {
        version: undefined,
        effectiveAt: null,
        legacyWithoutSnapshot: true,
        content: null,
      }),
    );

    render(<PublishedLegalDocument documentType="terms" title="Fallback title" />);

    expect(await screen.findByText("Legacy content")).toBeInTheDocument();
    expect(ensureLegalTranslationsLoaded).toHaveBeenCalled();
    expect(getPublishedLegalDocument).toHaveBeenCalledWith("terms", "de");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Historische Bedingungen");
    expect(screen.queryByTestId("version")).not.toBeInTheDocument();
    expect(screen.getByTestId("effective-date")).toHaveTextContent("20261001");
    expect(screen.queryByTestId("legacy-notice")).not.toBeInTheDocument();
  });

  it("preserves the authored order within a privacy policy section", async () => {
    getPublishedLegalDocument.mockResolvedValue(
      published({
        section1: {
          title: "Privacy section",
          subtitle: "Introduction before the list",
          items: ["First item"],
          conclusion: "Final explanation",
        },
      }),
    );

    const { container } = render(
      <PublishedLegalDocument documentType="privacy" title="Privacy Policy" />,
    );
    await screen.findByText("Final explanation");
    const section = container.querySelector(".section");
    expect(section).not.toBeNull();
    expect(section?.textContent?.indexOf("Introduction before the list")).toBeLessThan(
      section?.textContent?.indexOf("First item") ?? 0,
    );
    expect(section?.textContent?.indexOf("First item")).toBeLessThan(
      section?.textContent?.indexOf("Final explanation") ?? 0,
    );
  });

  it("uses fallback title and effectiveDate when published content has no usable title", async () => {
    getPublishedLegalDocument.mockResolvedValue(
      published(
        {
          title: "   ",
          effectiveDate: "Fallback date",
          section1: { content: "Body" },
        },
        { effectiveAt: null },
      ),
    );

    render(<PublishedLegalDocument documentType="privacy" title="Privacy fallback" />);

    expect(await screen.findByText("Body")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Privacy fallback");
    expect(screen.getByTestId("effective-date")).toHaveTextContent("Fallback date");
  });

  it("shows unavailable state when the API fails", async () => {
    getPublishedLegalDocument.mockRejectedValue(new Error("offline"));

    render(<PublishedLegalDocument documentType="cookie" title="Cookie policy" />);

    expect(await screen.findByRole("alert")).toHaveTextContent("Document unavailable.");
  });

  it("shows unavailable state when legacy bundle is not an object", async () => {
    i18nState.bundle = [];
    getPublishedLegalDocument.mockResolvedValue(
      published(null as never, {
        legacyWithoutSnapshot: true,
        content: null,
        effectiveAt: null,
      }),
    );

    render(<PublishedLegalDocument documentType="terms" title="Terms" />);

    expect(await screen.findByRole("alert")).toHaveTextContent("Document unavailable.");
  });

  it("renders authored lists and tables inside legal sections without rendering interface metadata", async () => {
    getPublishedLegalDocument.mockResolvedValue(
      published({
        section1: {
          title: "Data processing",
          items: [
            "First purpose",
            { title: "Second purpose", content: "Additional explanation" },
            { title: "Title only" },
            { content: "Content only" },
            { nested: "Additional condition" },
          ],
          table: {
            headers: { first: "Category", second: "Period" },
            rows: {
              first: { category: "Essential", period: "Session" },
              second: { category: "Preferences", period: "One year" },
            },
          },
          emptyTable: { headers: {}, rows: {} },
          note: null,
        },
        actions: { accept: "Accept all" },
      }),
    );

    render(<PublishedLegalDocument documentType="cookie" title="Cookie policy" />);
    expect(await screen.findByRole("heading", { name: "Data processing" })).toBeInTheDocument();
    expect(screen.getByText("First purpose")).toBeInTheDocument();
    expect(screen.getByText("Second purpose")).toBeInTheDocument();
    expect(screen.getByText("Additional explanation")).toBeInTheDocument();
    expect(screen.getByText("Title only")).toBeInTheDocument();
    expect(screen.getByText("Content only")).toBeInTheDocument();
    expect(screen.getByText("Additional condition")).toBeInTheDocument();
    const table = screen.getByRole("table");
    expect(table).toHaveTextContent("Category");
    expect(table).toHaveTextContent("Essential");
    expect(table).toHaveTextContent("Preferences");
    expect(screen.getAllByRole("table")).toHaveLength(1);
    expect(screen.queryByText("Accept all")).not.toBeInTheDocument();
  });

  it("uses published effective dates instead of stale translated dates", async () => {
    getPublishedLegalDocument.mockResolvedValue(
      published(
        {
          title: "Updated policy",
          effectiveDateValue: "2001-01-01",
          section1: { content: "Current legal language" },
        },
        { effectiveAt: "2026-10-12T12:00:00.000Z" },
      ),
    );
    render(<PublishedLegalDocument documentType="privacy" title="Fallback" />);
    expect(await screen.findByText("Current legal language")).toBeInTheDocument();
    expect(screen.getByTestId("effective-date")).not.toHaveTextContent("2001");
    expect(screen.getByTestId("version")).toHaveTextContent("v2");
  });

  it("excludes non-document keys from legacy cookie translations while preserving sections", async () => {
    i18nState.bundle = {
      cookie: {
        title: "Cookie Policy",
        actions: { saveError: "Save failed" },
        categories: { analytics: { label: "Analytics" } },
        section1: { title: "Usage", content: "Cookie details" },
      },
    };
    getPublishedLegalDocument.mockResolvedValue(
      published(null as never, { legacyWithoutSnapshot: true, content: null, effectiveAt: null }),
    );
    render(<PublishedLegalDocument documentType="cookie" title="Fallback" />);
    expect(await screen.findByText("Cookie details")).toBeInTheDocument();
    expect(screen.queryByText("Save failed")).not.toBeInTheDocument();
    expect(screen.queryByText("Analytics")).not.toBeInTheDocument();
  });

  it("does not update state after unmounting while publication is pending", async () => {
    let resolvePublication: (value: unknown) => void = () => undefined;
    getPublishedLegalDocument.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvePublication = resolve;
        }),
    );

    const view = render(<PublishedLegalDocument documentType="terms" title="Terms" />);
    view.unmount();
    resolvePublication(published({ intro: "late" }));

    await Promise.resolve();
    expect(ensureLegalTranslationsLoaded).not.toHaveBeenCalled();
  });

  it("does not consume a legacy bundle after unmounting during translation loading", async () => {
    let resolveTranslations: () => void = () => undefined;
    ensureLegalTranslationsLoaded.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveTranslations = resolve;
        }),
    );
    getPublishedLegalDocument.mockResolvedValue(
      published(null as never, { legacyWithoutSnapshot: true, content: null }),
    );

    const view = render(<PublishedLegalDocument documentType="terms" title="Terms" />);
    await waitFor(() => expect(ensureLegalTranslationsLoaded).toHaveBeenCalled());
    view.unmount();
    resolveTranslations();

    await Promise.resolve();
    expect(screen.queryByText("Legacy content")).not.toBeInTheDocument();
  });

  describe("server-rendered document (LCP)", () => {
    const serverDocument = {
      publication: {
        documentType: "terms",
        language: "en",
        version: "3.0",
        effectiveAt: "2026-01-01T00:00:00.000Z",
        legacyWithoutSnapshot: false,
        content: { title: "Server terms", intro: "Rendered on the server." },
      },
      legacyContent: null,
    };

    it("renders a document from the query client at once, without fetching", () => {
      i18nState.language = "en";
      const queryClient = new QueryClient();
      queryClient.setQueryData(legalDocumentQueryKey("terms", "en"), serverDocument);

      render(
        <QueryClientProvider client={queryClient}>
          <PublishedLegalDocument documentType="terms" title="Fallback" />
        </QueryClientProvider>,
      );

      expect(screen.getByRole("heading", { name: "Server terms" })).toBeInTheDocument();
      expect(screen.getByText("Rendered on the server.")).toBeInTheDocument();
      expect(screen.queryByText("Loading...")).not.toBeInTheDocument();
      expect(getPublishedLegalDocument).not.toHaveBeenCalled();
    });

    it("reads the page's dehydrated state on public routes, which have no query client", () => {
      i18nState.language = "en";
      const script = document.createElement("script");
      script.type = "application/json";
      script.id = DEHYDRATED_STATE_ELEMENT_ID;
      script.textContent = JSON.stringify({
        mutations: [],
        queries: [
          {
            queryKey: legalDocumentQueryKey("terms", "en"),
            queryHash: "legal",
            state: { status: "success", data: serverDocument },
          },
        ],
      });
      document.body.appendChild(script);

      render(<PublishedLegalDocument documentType="terms" title="Fallback" />);

      expect(screen.getByText("Rendered on the server.")).toBeInTheDocument();
      expect(getPublishedLegalDocument).not.toHaveBeenCalled();
    });
  });
});
