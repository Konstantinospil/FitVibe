import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FollowsPanel } from "../../src/components/composites/FollowsPanel";
import { LibraryBookmarks } from "../../src/components/composites/LibraryBookmarks";
import { TRAINING_DATA_CONFIG } from "../../src/config/trainingSurfaces";
import * as api from "../../src/services/api";
import { cleanupQueryClient, createTestQueryClient } from "../helpers/testQueryClient";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) =>
      values ? `${key}(${Object.values(values).join("|")})` : key,
    i18n: { language: "en" },
  }),
}));
vi.mock("../../src/lib/auth/useCurrentUserId", () => ({
  CURRENT_USER_QUERY_KEY: ["settings", "profile"],
  useCurrentUserId: () => "me",
}));
vi.mock("../../src/services/api", async () => ({
  ...(await vi.importActual("../../src/services/api")),
  getCurrentUser: vi.fn(),
  listFollows: vi.fn(),
  followUser: vi.fn(),
  unfollowUser: vi.fn(),
  listBookmarks: vi.fn(),
  unbookmarkSession: vi.fn(),
  getFeedItemComments: vi.fn(),
}));

const athlete = (index: number, viewerFollows = true): api.FollowedAthlete => ({
  id: `athlete-${index}`,
  username: `athlete${index}`,
  displayName: `Athlete ${index}`,
  followedAt: "2026-12-01T10:00:00Z",
  viewerFollows,
});
const bookmark = (index: number): api.BookmarkedWorkout => ({
  id: `item-${index}`,
  feedItemId: `item-${index}`,
  user: { id: "ana", username: "ana", displayName: "Ana" },
  session: { id: `session-${index}`, title: `Workout ${index}`, plannedAt: "", exerciseCount: 0 },
  visibility: "public",
  createdAt: "2026-12-01T10:00:00Z",
  publishedAt: "2026-12-01T10:00:00Z",
  nodsCount: 0,
  commentsCount: 0,
  isBookmarked: true,
  bookmarkedAt: "2026-12-02T10:00:00Z",
});

describe("follow and bookmark lists", () => {
  let client: QueryClient;
  const show = (ui: React.ReactNode) =>
    render(
      <MemoryRouter>
        <QueryClientProvider client={client}>{ui}</QueryClientProvider>
      </MemoryRouter>,
    );

  beforeEach(() => {
    client = createTestQueryClient();
    vi.mocked(api.getCurrentUser).mockResolvedValue({
      id: "me",
      username: "me",
      displayName: "Me",
    });
    vi.mocked(api.getFeedItemComments).mockResolvedValue({ comments: [] });
  });

  afterEach(async () => {
    await cleanupQueryClient(client);
    vi.clearAllMocks();
  });

  it("lists followed athletes, then followers, who can be followed back", async () => {
    vi.mocked(api.listFollows).mockImplementation((_alias, direction) =>
      Promise.resolve(
        direction === "following"
          ? { users: [athlete(1)], total: 1 }
          : { users: [athlete(2, false)], total: 1 },
      ),
    );
    show(<FollowsPanel />);

    expect(
      await screen.findByRole("button", { name: "follow.unfollow(Athlete 1)" }),
    ).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByText("follow.directions.followers"));
    fireEvent.click(await screen.findByRole("button", { name: "follow.follow(Athlete 2)" }));

    await waitFor(() => expect(api.followUser).toHaveBeenCalledWith("athlete2"));
    expect(api.listFollows).toHaveBeenCalledWith("me", "followers", {
      limit: TRAINING_DATA_CONFIG.followPageSize,
      offset: 0,
    });
  });

  it("explains an empty list and offers a retry after an error", async () => {
    vi.mocked(api.listFollows).mockRejectedValueOnce(new Error("offline"));
    vi.mocked(api.listFollows).mockResolvedValue({ users: [], total: 0 });
    show(<FollowsPanel />);

    fireEvent.click(await screen.findByRole("button", { name: "actions.retry" }));
    expect(await screen.findByText("follow.empty.following")).toBeInTheDocument();
  });

  it("removes a bookmark from its dialog and leaves a page that became empty", async () => {
    const size = TRAINING_DATA_CONFIG.libraryBookmarkPageSize;
    let removed = false;
    vi.mocked(api.unbookmarkSession).mockImplementation(() => {
      removed = true;
      return Promise.resolve();
    });
    vi.mocked(api.listBookmarks).mockImplementation(({ offset }) =>
      Promise.resolve(
        offset === 0
          ? { bookmarks: [bookmark(1)], total: removed ? size : size + 1 }
          : { bookmarks: removed ? [] : [bookmark(2)], total: removed ? size : size + 1 },
      ),
    );
    show(<LibraryBookmarks />);
    await screen.findByText("Workout 1");
    fireEvent.click(screen.getByRole("button", { name: "actions.next" }));

    fireEvent.click(
      await screen.findByRole("button", { name: "sessionDetail.details(Workout 2)" }),
    );
    fireEvent.click(await screen.findByText("feedWorkout.actions.unbookmark"));

    expect(await screen.findByText("Workout 1")).toBeInTheDocument();
    expect(api.unbookmarkSession).toHaveBeenCalledWith("session-2");
  });
});
