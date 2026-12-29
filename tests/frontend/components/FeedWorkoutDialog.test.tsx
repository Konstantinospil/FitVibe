import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useParams } from "react-router-dom";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FeedWorkoutDialog } from "../../src/components/composites/FeedWorkoutDialog";
import * as api from "../../src/services/api";
import * as sessionApi from "../../src/services/sessionApi";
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
  return {
    ...actual,
    bookmarkSession: vi.fn(),
    unbookmarkSession: vi.fn(),
    cloneSessionFromFeed: vi.fn(),
    reportFeedItem: vi.fn(),
    getFeedItemComments: vi.fn(),
    addComment: vi.fn(),
    deleteComment: vi.fn(),
    reportComment: vi.fn(),
    blockUser: vi.fn(),
  };
});

vi.mock("../../src/services/sessionApi", async () => ({
  ...(await vi.importActual("../../src/services/sessionApi")),
  updateSession: vi.fn(),
}));

const LivePage = () => <p>live {useParams<{ id: string }>().id}</p>;

const mocked = {
  bookmark: vi.mocked(api.bookmarkSession),
  unbookmark: vi.mocked(api.unbookmarkSession),
  clone: vi.mocked(api.cloneSessionFromFeed),
  report: vi.mocked(api.reportFeedItem),
  comments: vi.mocked(api.getFeedItemComments),
  addComment: vi.mocked(api.addComment),
  deleteComment: vi.mocked(api.deleteComment),
};

const VIEWER = "viewer-1";

const feedItem = (overrides: Partial<api.FeedItem> = {}): api.FeedItem => ({
  id: "item-1",
  feedItemId: "item-1",
  user: { id: "owner-1", username: "ana", displayName: "Ana" },
  session: {
    id: "session-1",
    title: "Hill sprints",
    notes: "Six hills, walk down.",
    plannedAt: "2026-11-30T08:00:00.000Z",
    completedAt: "2026-11-30T09:00:00.000Z",
    exerciseCount: 0,
  },
  visibility: "public",
  createdAt: "2026-11-30T09:05:00.000Z",
  publishedAt: "2026-11-30T09:05:00.000Z",
  nodsCount: 0,
  commentsCount: 1,
  isNodded: false,
  isBookmarked: false,
  ...overrides,
});

const ownItem = () => feedItem({ user: { id: VIEWER, username: "me", displayName: "Me" } });

const comment = (overrides: Partial<api.FeedComment> = {}): api.FeedComment => ({
  id: "c-1",
  feedItemId: "item-1",
  author: { id: "someone-2", username: "bo", displayName: "Bo" },
  body: "Brutal set!",
  createdAt: "2026-11-30T10:00:00.000Z",
  editedAt: null,
  ...overrides,
});

describe("FeedWorkoutDialog", () => {
  let queryClient: QueryClient;
  const onClose = vi.fn();
  const onCopied = vi.fn();

  const renderDialog = (item: api.SharedWorkout = feedItem()) =>
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <Routes>
            <Route
              path="/"
              element={
                <FeedWorkoutDialog
                  item={item}
                  viewerId={VIEWER}
                  onClose={onClose}
                  onCopied={onCopied}
                />
              }
            />
            <Route path="/start/:id" element={<LivePage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

  beforeEach(() => {
    queryClient = createTestQueryClient();
    mocked.comments.mockResolvedValue({ comments: [] });
  });

  afterEach(async () => {
    await cleanupQueryClient(queryClient);
    vi.clearAllMocks();
  });

  it("starts a copy of the workout now and opens it live (#290)", async () => {
    mocked.clone.mockResolvedValue({ id: "copy-1" } as api.SessionWithExercises);
    vi.mocked(sessionApi.updateSession).mockResolvedValue({
      id: "copy-1",
      status: "in_progress",
    } as api.SessionWithExercises);
    renderDialog();
    fireEvent.click(
      await screen.findByRole("button", { name: "librarySurface.workouts.actions.start" }),
    );

    expect(await screen.findByText("live copy-1")).toBeInTheDocument();
    // Without a time, the server plans the copy for now.
    expect(mocked.clone).toHaveBeenCalledExactlyOnceWith("session-1");
    expect(sessionApi.updateSession).toHaveBeenCalledWith("copy-1", { status: "in_progress" });
    expect(onCopied).not.toHaveBeenCalled();
  });

  it("says so when the workout can't be copied to start it", async () => {
    mocked.clone.mockRejectedValue(new Error("offline"));
    renderDialog();
    fireEvent.click(
      await screen.findByRole("button", { name: "librarySurface.workouts.actions.start" }),
    );
    expect(await screen.findByText("feedWorkout.copy.error")).toBeInTheDocument();
    expect(sessionApi.updateSession).not.toHaveBeenCalled();
  });

  it("still copies and unbookmarks a workout that is no longer shared (ADR-010)", async () => {
    renderDialog({ ...feedItem({ isBookmarked: true }), feedItemId: null });
    const dialog = await screen.findByRole("dialog", { name: "Hill sprints" });

    expect(within(dialog).getByText("feedWorkout.noLongerShared")).toBeInTheDocument();
    expect(within(dialog).getByText("feedWorkout.copy.confirm")).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: /addNod/ })).toBeNull();
    expect(within(dialog).queryByText("feedWorkout.actions.report")).toBeNull();
    expect(mocked.comments).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByText("feedWorkout.actions.unbookmark"));
    await waitFor(() => expect(mocked.unbookmark).toHaveBeenCalledWith("session-1"));
  });

  it("offers a nod on another athlete's performance, and only its count on one's own (ADR-053)", async () => {
    const { unmount } = renderDialog();
    const dialog = await screen.findByRole("dialog", { name: "Hill sprints" });
    expect(
      within(dialog).getByRole("button", { name: /^homeSurface\.news\.addNod/ }),
    ).toHaveAttribute("aria-pressed", "false");
    unmount();

    renderDialog(ownItem());
    const own = await screen.findByRole("dialog", { name: "Hill sprints" });
    expect(within(own).queryByRole("button", { name: /^homeSurface\.news\.addNod/ })).toBeNull();
    expect(within(own).getByText("homeSurface.news.nods(0)")).toBeInTheDocument();
  });

  it("shows the workout, who shared it and its notes", async () => {
    renderDialog();

    const dialog = await screen.findByRole("dialog", { name: "Hill sprints" });
    expect(within(dialog).getByText(/^feedWorkout\.sharedOn\(Ana\|/)).toBeInTheDocument();
    expect(within(dialog).getByText("Six hills, walk down.")).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: "common.close" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("copies the workout into the plan at the chosen start", async () => {
    mocked.clone.mockResolvedValue({ id: "copy-1" } as Awaited<
      ReturnType<typeof api.cloneSessionFromFeed>
    >);
    renderDialog();

    const confirm = screen.getByRole("button", { name: "feedWorkout.copy.confirm" });
    expect(confirm).toBeDisabled();

    fireEvent.change(screen.getByLabelText("feedWorkout.copy.start"), {
      target: { value: "2026-12-03T07:30" },
    });
    fireEvent.click(confirm);

    await waitFor(() =>
      expect(mocked.clone).toHaveBeenCalledWith(
        "session-1",
        new Date("2026-12-03T07:30").toISOString(),
      ),
    );
    await waitFor(() => expect(onCopied).toHaveBeenCalledWith("copy-1"));
  });

  it("explains a failed copy and stays open", async () => {
    mocked.clone.mockRejectedValue(new Error("forbidden"));
    renderDialog();

    fireEvent.change(screen.getByLabelText("feedWorkout.copy.start"), {
      target: { value: "2026-12-03T07:30" },
    });
    fireEvent.click(screen.getByRole("button", { name: "feedWorkout.copy.confirm" }));

    expect(await screen.findByText("feedWorkout.copy.error")).toBeInTheDocument();
    expect(onCopied).not.toHaveBeenCalled();
  });

  it("bookmarks the workout without submitting the copy, and removes the bookmark", async () => {
    mocked.bookmark.mockResolvedValue(undefined);
    mocked.unbookmark.mockResolvedValue(undefined);
    renderDialog();

    const bookmark = screen.getByRole("button", { name: "feedWorkout.actions.bookmark" });
    expect(bookmark).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(bookmark);

    await waitFor(() => expect(mocked.bookmark).toHaveBeenCalledWith("session-1"));
    const saved = await screen.findByRole("button", { name: "feedWorkout.actions.unbookmark" });
    expect(saved).toHaveAttribute("aria-pressed", "true");
    expect(mocked.clone).not.toHaveBeenCalled();

    fireEvent.click(saved);
    await waitFor(() => expect(mocked.unbookmark).toHaveBeenCalledWith("session-1"));
  });

  it("reports the workout with a reason", async () => {
    mocked.report.mockResolvedValue(undefined);
    renderDialog();

    const open = screen.getByRole("button", { name: "feedWorkout.actions.report" });
    expect(open).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(open);
    expect(mocked.clone).not.toHaveBeenCalled();

    const send = screen.getByRole("button", { name: "feedWorkout.report.confirm" });
    expect(send).toBeDisabled();
    fireEvent.change(screen.getByLabelText("feedWorkout.report.reason"), {
      target: { value: "  Spam link  " },
    });
    fireEvent.click(send);

    await waitFor(() =>
      expect(mocked.report).toHaveBeenCalledWith("item-1", { reason: "Spam link" }),
    );
    expect(await screen.findByText("feedWorkout.report.sent")).toBeInTheDocument();
  });

  it("blocks the athlete only after a confirmation, and closes (US-3.10)", async () => {
    vi.mocked(api.blockUser).mockRejectedValueOnce(new Error("offline")).mockResolvedValue();
    renderDialog();
    fireEvent.click(await screen.findByRole("button", { name: "block.action(Ana)" }));
    expect(screen.getByText("block.message(Ana)")).toBeInTheDocument();
    expect(api.blockUser).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "block.confirm" }));
    expect(await screen.findByText("block.error")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "block.confirm" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(api.blockUser).toHaveBeenLastCalledWith("ana");
  });

  it("offers copying but no bookmark or report on the athlete's own workout", async () => {
    renderDialog(ownItem());

    expect(screen.getByRole("button", { name: "feedWorkout.copy.confirm" })).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "feedWorkout.actions.bookmark" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "feedWorkout.actions.report" }),
    ).not.toBeInTheDocument();
  });

  describe("comments", () => {
    it("blocks the author of a comment, and then asks for the comments again", async () => {
      vi.mocked(api.blockUser).mockResolvedValue(undefined as never);
      mocked.comments.mockResolvedValueOnce({
        comments: [
          comment(),
          comment({ id: "c-2", author: { id: "owner-1", username: "ana", displayName: "Ana" } }),
        ],
      });
      renderDialog();
      fireEvent.click(await screen.findByRole("button", { name: "block.action(Bo)" }));
      // The workout's owner is blocked from the workout itself, not a second time here.
      expect(screen.getAllByRole("button", { name: "block.action(Ana)" })).toHaveLength(1);
      fireEvent.click(screen.getByRole("button", { name: "block.confirm" }));
      expect(await screen.findByText("feedWorkout.comments.empty")).toBeInTheDocument();
      expect(api.blockUser).toHaveBeenCalledWith("bo");
      expect(onClose).not.toHaveBeenCalled();
    });

    it("lists comments and posts a new one", async () => {
      mocked.comments.mockResolvedValue({ comments: [comment()] });
      mocked.addComment.mockResolvedValue(comment({ id: "c-2", body: "Nice" }));
      renderDialog();

      expect(await screen.findByText("Brutal set!")).toBeInTheDocument();
      expect(mocked.comments).toHaveBeenCalledWith("item-1", { limit: 50 });
      // Someone else's comment on someone else's workout can't be removed here.
      expect(
        screen.queryByRole("button", { name: "feedWorkout.comments.remove" }),
      ).not.toBeInTheDocument();

      const post = screen.getByRole("button", { name: "feedWorkout.comments.submit" });
      expect(post).toBeDisabled();
      fireEvent.change(screen.getByLabelText("feedWorkout.comments.add"), {
        target: { value: " Nice " },
      });
      fireEvent.click(post);

      await waitFor(() => expect(mocked.addComment).toHaveBeenCalledWith("item-1", "Nice"));
      await waitFor(() =>
        expect(screen.getByLabelText("feedWorkout.comments.add")).toHaveValue(""),
      );
      expect(mocked.clone).not.toHaveBeenCalled();
    });

    it("reports someone else's comment with a reason, but not one's own (US-3.7-AC01)", async () => {
      mocked.comments.mockResolvedValue({
        comments: [
          comment(),
          comment({ id: "c-2", author: { id: VIEWER, username: "me", displayName: "Me" } }),
        ],
      });
      vi.mocked(api.reportComment).mockResolvedValue();
      renderDialog();
      const open = await screen.findAllByRole("button", {
        name: "feedWorkout.comments.reportTitle",
      });
      expect(open).toHaveLength(1);
      fireEvent.click(open[0]);

      const form = screen.getByRole("region", { name: "feedWorkout.comments.reportTitle" });
      fireEvent.change(within(form).getByLabelText("feedWorkout.report.reason"), {
        target: { value: "  Insult " },
      });
      fireEvent.click(within(form).getByRole("button", { name: "feedWorkout.report.confirm" }));
      expect(await within(form).findByText("feedWorkout.report.sent")).toBeInTheDocument();
      expect(api.reportComment).toHaveBeenCalledWith("c-1", { reason: "Insult" });
    });

    it("lets the athlete remove their own comment", async () => {
      mocked.comments.mockResolvedValue({
        comments: [comment({ author: { id: VIEWER, username: "me", displayName: "Me" } })],
      });
      mocked.deleteComment.mockResolvedValue(undefined);
      renderDialog();

      fireEvent.click(await screen.findByRole("button", { name: "feedWorkout.comments.remove" }));
      await waitFor(() => expect(mocked.deleteComment).toHaveBeenCalledWith("c-1"));
    });

    it("lets the workout's owner remove anyone's comment", async () => {
      mocked.comments.mockResolvedValue({ comments: [comment()] });
      renderDialog(ownItem());

      expect(
        await screen.findByRole("button", { name: "feedWorkout.comments.remove" }),
      ).toBeVisible();
    });
  });
});
