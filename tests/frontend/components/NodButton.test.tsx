import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NodButton } from "../../src/components/composites/NodButton";
import { FEED_QUERY_KEY } from "../../src/lib/feed/feedQuery";
import * as api from "../../src/services/api";
import { useThemeStore } from "../../src/store/theme.store";
import nodIcon from "../../src/assets/nod.svg";
import nodIconDark from "../../src/assets/nod_dark.svg";
import de from "../../src/i18n/locales/de/common.json";
import el from "../../src/i18n/locales/el/common.json";
import en from "../../src/i18n/locales/en/common.json";
import es from "../../src/i18n/locales/es/common.json";
import fr from "../../src/i18n/locales/fr/common.json";
import { createTestQueryClient, cleanupQueryClient } from "../helpers/testQueryClient";

// Keys come back with their values, so the assertions see what was interpolated.
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) =>
      values ? `${key}(${Object.values(values).join("|")})` : key,
    i18n: { language: "en" },
  }),
}));

vi.mock("../../src/services/api", async () => {
  const actual = await vi.importActual("../../src/services/api");
  return { ...actual, nodFeedItem: vi.fn(), unnodFeedItem: vi.fn() };
});

const { apiErrorSpy } = vi.hoisted(() => ({ apiErrorSpy: vi.fn() }));
vi.mock("../../src/utils/logger", () => ({ logger: { apiError: apiErrorSpy } }));

const mocked = {
  nod: vi.mocked(api.nodFeedItem),
  unnod: vi.mocked(api.unnodFeedItem),
};

const VIEWER = "viewer-1";

const performance = (overrides: Partial<api.FeedItem> = {}): api.FeedItem => ({
  id: "item-1",
  feedItemId: "item-1",
  user: { id: "owner-1", username: "sam", displayName: "Sam" },
  session: {
    id: "session-1",
    title: "Hill sprints",
    plannedAt: "2026-12-01T08:00:00.000Z",
    exerciseCount: 0,
  },
  visibility: "public",
  createdAt: "2026-12-01T09:00:00.000Z",
  publishedAt: "2026-12-01T09:00:00.000Z",
  nodsCount: 2,
  commentsCount: 0,
  isNodded: false,
  ...overrides,
});

/**
 * The nod rewards one shared performance, credited to the athlete who did it
 * (ADR-053): others can give and take it back, nobody can nod their own.
 */
describe("NodButton", () => {
  let queryClient: QueryClient;
  const initialTheme = useThemeStore.getState().theme;

  const renderNod = (item = performance(), viewerId: string | undefined = VIEWER) =>
    render(
      <QueryClientProvider client={queryClient}>
        <NodButton item={item} viewerId={viewerId} />
      </QueryClientProvider>,
    );

  beforeEach(() => {
    queryClient = createTestQueryClient();
  });

  afterEach(async () => {
    await cleanupQueryClient(queryClient);
    vi.clearAllMocks();
    useThemeStore.setState({ theme: initialTheme });
  });

  it("gives a nod and counts it at once, with the nod mark", async () => {
    mocked.nod.mockResolvedValue(undefined);
    renderNod();

    const button = screen.getByRole("button", {
      name: "homeSurface.news.addNod(homeSurface.news.nods(2))",
    });
    expect(button).toHaveAttribute("aria-pressed", "false");
    expect(button.querySelector("img")).toHaveAttribute("alt", "");

    fireEvent.click(button);

    expect(
      await screen.findByRole("button", {
        name: "homeSurface.news.removeNod(homeSurface.news.nods(3))",
      }),
    ).toHaveAttribute("aria-pressed", "true");
    await waitFor(() => expect(mocked.nod).toHaveBeenCalledWith("item-1"));
  });

  it("takes a nod back", async () => {
    mocked.unnod.mockResolvedValue(undefined);
    renderNod(performance({ isNodded: true, nodsCount: 3 }));

    fireEvent.click(
      screen.getByRole("button", { name: "homeSurface.news.removeNod(homeSurface.news.nods(3))" }),
    );

    await waitFor(() => expect(mocked.unnod).toHaveBeenCalledWith("item-1"));
    expect(
      screen.getByRole("button", { name: "homeSurface.news.addNod(homeSurface.news.nods(2))" }),
    ).toHaveAttribute("aria-pressed", "false");
  });

  it("restores the count and says so when the nod fails", async () => {
    mocked.nod.mockRejectedValue(new Error("network"));
    renderNod();

    fireEvent.click(
      screen.getByRole("button", { name: "homeSurface.news.addNod(homeSurface.news.nods(2))" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent("homeSurface.news.nodError");
    expect(
      screen.getByRole("button", { name: "homeSurface.news.addNod(homeSurface.news.nods(2))" }),
    ).toHaveAttribute("aria-pressed", "false");
    expect(apiErrorSpy).toHaveBeenCalledWith(
      "Failed to update a nod",
      expect.any(Error),
      "/api/v1/feed/item/item-1/nod",
      "POST",
    );
  });

  it.each(["is stored", "fails"])(
    "reloads the feed and the Billboard once the nod %s, not before",
    async (outcome) => {
      let answer = () => {};
      mocked.nod.mockReturnValue(
        new Promise<void>((resolve, reject) => {
          answer = () => (outcome === "fails" ? reject(new Error("network")) : resolve());
        }),
      );
      const reload = vi.spyOn(queryClient, "invalidateQueries");
      renderNod();

      fireEvent.click(screen.getByRole("button"));
      await waitFor(() => expect(mocked.nod).toHaveBeenCalled());
      expect(reload).not.toHaveBeenCalled();

      answer();
      // Home's feed and Billboard queries both start with this key.
      await waitFor(() => expect(reload).toHaveBeenCalledWith({ queryKey: FEED_QUERY_KEY }));
    },
  );

  it("shows the count without an action on the athlete's own performance", () => {
    renderNod(performance({ user: { id: VIEWER, username: "me" } }));

    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.getByText("homeSurface.news.nods(2)")).toBeInTheDocument();
  });

  it("uses the inverted nod mark on the dark theme so it stays visible", () => {
    expect(nodIconDark).not.toBe(nodIcon);
    useThemeStore.setState({ theme: "dark" });
    renderNod();

    expect(screen.getByRole("button").querySelector("img")).toHaveAttribute("src", nodIconDark);
  });

  it("uses the original nod mark on the light theme", () => {
    useThemeStore.setState({ theme: "light" });
    renderNod(performance({ user: { id: VIEWER, username: "me" } }));

    expect(document.querySelector(".home-feed-card__nod-icon")).toHaveAttribute("src", nodIcon);
  });
});

/**
 * WCAG 2.5.3 Label in Name: the button shows only the count, so its accessible
 * name must start with that count. axe does not recognise it inside parentheses.
 */
describe("NodButton accessible name in every locale", () => {
  const locales = { de, el, en, es, fr };

  it.each(Object.entries(locales))(
    "%s starts both nod labels with the visible count",
    (_, messages) => {
      for (const key of ["addNod", "removeNod"] as const) {
        expect(messages.homeSurface.news[key]).toMatch(/^\{\{nods\}\},/);
      }
    },
  );
});
