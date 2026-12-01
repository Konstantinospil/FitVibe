import React from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Feed from "../../src/pages/Feed";
import * as api from "../../src/services/api";
import { createTestQueryClient, cleanupQueryClient } from "../helpers/testQueryClient";

// Keys come back with their values, so the assertions see what was interpolated.
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) =>
      values ? `${key}(${Object.values(values).join("|")})` : key,
    i18n: { language: "en" },
  }),
}));

vi.mock("../../src/store/auth.store", () => ({
  useAuthStore: (
    selector: (state: { user: { id: string } | null; isAuthenticated: boolean }) => unknown,
  ) => selector({ user: { id: "viewer-1" }, isAuthenticated: true }),
}));
vi.mock("../../src/services/accountApi", () => ({ getCurrentUser: vi.fn() }));

vi.mock("../../src/services/api", async () => {
  const actual = await vi.importActual("../../src/services/api");
  return {
    ...actual,
    getFeed: vi.fn(),
    bookmarkSession: vi.fn(),
    unbookmarkSession: vi.fn(),
    cloneSessionFromFeed: vi.fn(),
    reportFeedItem: vi.fn(),
    getFeedItemComments: vi.fn(),
    addComment: vi.fn(),
    deleteComment: vi.fn(),
  };
});
vi.mock("../../src/utils/logger", () => ({ logger: { apiError: vi.fn() } }));

const mocked = {
  getFeed: vi.mocked(api.getFeed),
  bookmark: vi.mocked(api.bookmarkSession),
  unbookmark: vi.mocked(api.unbookmarkSession),
  clone: vi.mocked(api.cloneSessionFromFeed),
  report: vi.mocked(api.reportFeedItem),
  comments: vi.mocked(api.getFeedItemComments),
  addComment: vi.mocked(api.addComment),
  deleteComment: vi.mocked(api.deleteComment),
};

const feedItem = (overrides: Partial<api.FeedItem> = {}): api.FeedItem => ({
  id: "item-1",
  feedItemId: "item-1",
  user: { id: "owner-1", username: "ana", displayName: "Ana" },
  session: {
    id: "session-1",
    title: "Hill sprints",
    plannedAt: "2026-11-30T08:00:00.000Z",
    completedAt: "2026-11-30T09:00:00.000Z",
    exerciseCount: 0,
  },
  visibility: "public",
  createdAt: "2026-11-30T09:05:00.000Z",
  publishedAt: "2026-11-30T09:05:00.000Z",
  likesCount: 0,
  commentsCount: 2,
  isLiked: false,
  isBookmarked: false,
  ...overrides,
});

const page = (items: api.FeedItem[], total = items.length, offset = 0): api.FeedResponse => ({
  items,
  total,
  limit: 20,
  offset,
});

const comment = (overrides: Partial<api.FeedComment> = {}): api.FeedComment => ({
  id: "c-1",
  feedItemId: "item-1",
  author: { id: "someone-2", username: "bo", displayName: "Bo" },
  body: "Brutal set!",
  createdAt: "2026-11-30T10:00:00.000Z",
  editedAt: null,
  ...overrides,
});

describe("Feed", () => {
  let queryClient: QueryClient;

  const renderFeed = () =>
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/feed"]}>
          <Routes>
            <Route path="/feed" element={<Feed />} />
            <Route path="/sessions/:id" element={<p>session page</p>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

  const card = async (title = "Hill sprints") =>
    (await screen.findByText(title)).closest("li") as HTMLElement;

  beforeEach(() => {
    queryClient = createTestQueryClient();
    mocked.getFeed.mockResolvedValue(page([feedItem()]));
    mocked.comments.mockResolvedValue({ comments: [] });
  });

  afterEach(async () => {
    await cleanupQueryClient(queryClient);
    vi.clearAllMocks();
  });

  it("lists everyone's shared workouts first, then switches scope", async () => {
    renderFeed();

    expect(
      await screen.findByRole("heading", { level: 1, name: "feedSurface.title" }),
    ).toBeVisible();
    expect(await screen.findByText("Hill sprints")).toBeInTheDocument();
    expect(mocked.getFeed).toHaveBeenCalledWith({ scope: "public", limit: 20, offset: 0 });

    mocked.getFeed.mockResolvedValue(page([]));
    fireEvent.click(screen.getByRole("button", { name: "feedSurface.scope.following" }));

    expect(await screen.findByText("feedSurface.empty.following")).toBeInTheDocument();
    expect(mocked.getFeed).toHaveBeenLastCalledWith({ scope: "following", limit: 20, offset: 0 });
    expect(screen.getByRole("button", { name: "feedSurface.scope.following" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("loads the next page only while more workouts remain", async () => {
    mocked.getFeed.mockResolvedValueOnce(page([feedItem()], 2)).mockResolvedValueOnce(
      page(
        [
          feedItem({
            feedItemId: "item-2",
            id: "item-2",
            session: { ...feedItem().session, id: "session-2", title: "Tempo run" },
          }),
        ],
        2,
        1,
      ),
    );
    renderFeed();

    fireEvent.click(await screen.findByRole("button", { name: "feedSurface.loadMore" }));

    expect(await screen.findByText("Tempo run")).toBeInTheDocument();
    expect(mocked.getFeed).toHaveBeenLastCalledWith({ scope: "public", limit: 20, offset: 1 });
    expect(screen.queryByRole("button", { name: "feedSurface.loadMore" })).not.toBeInTheDocument();
  });

  it("copies a workout into the plan at the chosen start and opens the copy", async () => {
    mocked.clone.mockResolvedValue({ id: "copy-1" } as Awaited<
      ReturnType<typeof api.cloneSessionFromFeed>
    >);
    renderFeed();

    fireEvent.click(within(await card()).getByRole("button", { name: "feedSurface.actions.copy" }));
    const dialog = await screen.findByRole("dialog");
    const confirm = within(dialog).getByRole("button", { name: "feedSurface.copy.confirm" });
    expect(confirm).toBeDisabled();

    fireEvent.change(within(dialog).getByLabelText("feedSurface.copy.start"), {
      target: { value: "2026-12-03T07:30" },
    });
    fireEvent.click(confirm);

    await waitFor(() =>
      expect(mocked.clone).toHaveBeenCalledWith(
        "session-1",
        new Date("2026-12-03T07:30").toISOString(),
      ),
    );
    expect(await screen.findByText("session page")).toBeInTheDocument();
  });

  it("keeps the dialog open and explains a failed copy", async () => {
    mocked.clone.mockRejectedValue(new Error("forbidden"));
    renderFeed();

    fireEvent.click(within(await card()).getByRole("button", { name: "feedSurface.actions.copy" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("feedSurface.copy.start"), {
      target: { value: "2026-12-03T07:30" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "feedSurface.copy.confirm" }));

    expect(await within(dialog).findByText("feedSurface.copy.error")).toBeInTheDocument();
  });

  it("bookmarks someone else's workout and removes the bookmark", async () => {
    mocked.bookmark.mockResolvedValue(undefined);
    renderFeed();

    const bookmark = within(await card()).getByRole("button", {
      name: "feedSurface.actions.bookmark",
    });
    expect(bookmark).toHaveAttribute("aria-pressed", "false");
    mocked.getFeed.mockResolvedValue(page([feedItem({ isBookmarked: true })]));
    fireEvent.click(bookmark);

    await waitFor(() => expect(mocked.bookmark).toHaveBeenCalledWith("session-1"));
    const saved = await within(await card()).findByRole("button", {
      name: "feedSurface.actions.unbookmark",
    });
    expect(saved).toHaveAttribute("aria-pressed", "true");

    mocked.unbookmark.mockResolvedValue(undefined);
    fireEvent.click(saved);
    await waitFor(() => expect(mocked.unbookmark).toHaveBeenCalledWith("session-1"));
  });

  it("offers no bookmark or report on the athlete's own workout", async () => {
    mocked.getFeed.mockResolvedValue(
      page([feedItem({ user: { id: "viewer-1", username: "me", displayName: "Me" } })]),
    );
    renderFeed();

    const own = await card();
    expect(within(own).getByRole("button", { name: "feedSurface.actions.copy" })).toBeVisible();
    expect(
      within(own).queryByRole("button", { name: "feedSurface.actions.bookmark" }),
    ).not.toBeInTheDocument();
    expect(
      within(own).queryByRole("button", { name: "feedSurface.actions.report" }),
    ).not.toBeInTheDocument();
  });

  it("reports a workout with a reason", async () => {
    mocked.report.mockResolvedValue(undefined);
    renderFeed();

    fireEvent.click(
      within(await card()).getByRole("button", { name: "feedSurface.actions.report" }),
    );
    const dialog = await screen.findByRole("dialog");
    const send = within(dialog).getByRole("button", { name: "feedSurface.report.confirm" });
    expect(send).toBeDisabled();

    fireEvent.change(within(dialog).getByLabelText("feedSurface.report.reason"), {
      target: { value: "  Spam link  " },
    });
    fireEvent.click(send);

    await waitFor(() =>
      expect(mocked.report).toHaveBeenCalledWith("item-1", { reason: "Spam link" }),
    );
    expect(await within(dialog).findByText("feedSurface.report.sent")).toBeInTheDocument();
  });

  describe("comments", () => {
    it("shows comments on request and posts a new one", async () => {
      mocked.comments.mockResolvedValue({ comments: [comment()] });
      mocked.addComment.mockResolvedValue(comment({ id: "c-2", body: "Nice" }));
      renderFeed();

      const workout = await card();
      fireEvent.click(
        within(workout).getByRole("button", { name: "feedSurface.actions.showComments" }),
      );

      expect(await within(workout).findByText("Brutal set!")).toBeInTheDocument();
      expect(mocked.comments).toHaveBeenCalledWith("item-1", { limit: 50 });
      // Someone else's comment on someone else's workout can't be removed here.
      expect(
        within(workout).queryByRole("button", { name: "feedSurface.comments.remove" }),
      ).not.toBeInTheDocument();

      const post = within(workout).getByRole("button", { name: "feedSurface.comments.submit" });
      expect(post).toBeDisabled();
      fireEvent.change(within(workout).getByLabelText("feedSurface.comments.add"), {
        target: { value: " Nice " },
      });
      fireEvent.click(post);

      await waitFor(() => expect(mocked.addComment).toHaveBeenCalledWith("item-1", "Nice"));
      await waitFor(() =>
        expect(within(workout).getByLabelText("feedSurface.comments.add")).toHaveValue(""),
      );
    });

    it("lets the athlete remove their own comment", async () => {
      mocked.comments.mockResolvedValue({
        comments: [comment({ author: { id: "viewer-1", username: "me", displayName: "Me" } })],
      });
      mocked.deleteComment.mockResolvedValue(undefined);
      renderFeed();

      const workout = await card();
      fireEvent.click(
        within(workout).getByRole("button", { name: "feedSurface.actions.showComments" }),
      );
      fireEvent.click(
        await within(workout).findByRole("button", { name: "feedSurface.comments.remove" }),
      );

      await waitFor(() => expect(mocked.deleteComment).toHaveBeenCalledWith("c-1"));
    });

    it("lets the workout's owner remove anyone's comment", async () => {
      mocked.getFeed.mockResolvedValue(
        page([feedItem({ user: { id: "viewer-1", username: "me", displayName: "Me" } })]),
      );
      mocked.comments.mockResolvedValue({ comments: [comment()] });
      renderFeed();

      const workout = await card();
      fireEvent.click(
        within(workout).getByRole("button", { name: "feedSurface.actions.showComments" }),
      );
      expect(
        await within(workout).findByRole("button", { name: "feedSurface.comments.remove" }),
      ).toBeVisible();
    });
  });

  it("offers a retry when the feed cannot be loaded", async () => {
    mocked.getFeed.mockRejectedValueOnce(new Error("offline"));
    renderFeed();

    expect(await screen.findByText("feedSurface.loadError")).toBeInTheDocument();
    mocked.getFeed.mockResolvedValue(page([feedItem()]));
    fireEvent.click(screen.getByRole("button", { name: "actions.retry" }));
    expect(await screen.findByText("Hill sprints")).toBeInTheDocument();
  });
});
