import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FollowButton } from "../../src/components/composites/FollowButton";
import { LeaderboardPanel } from "../../src/components/composites/LeaderboardPanel";
import * as api from "../../src/services/api";
import { cleanupQueryClient, createTestQueryClient } from "../helpers/testQueryClient";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) =>
      options ? `${key}:${Object.values(options).join(",")}` : key,
  }),
}));
vi.mock("../../src/services/api", async () => ({
  ...(await vi.importActual("../../src/services/api")),
  getLeaderboard: vi.fn(),
  followUser: vi.fn(),
  unfollowUser: vi.fn(),
}));

const entry = (id: string, rank: number, points: number) => ({
  rank,
  points,
  badges: 0,
  user: { id, username: id, displayName: id },
});

describe("leaderboard and follow controls", () => {
  let client: QueryClient;
  const show = (element: React.ReactElement) =>
    render(<QueryClientProvider client={client}>{element}</QueryClientProvider>);

  beforeEach(() => {
    client = createTestQueryClient();
  });

  afterEach(async () => {
    await cleanupQueryClient(client);
    vi.clearAllMocks();
  });

  it("lists the board and adds the viewer's own place when it is further down", async () => {
    vi.mocked(api.getLeaderboard).mockResolvedValue({
      leaderboard: [entry("rival", 1, 300)],
      viewer: entry("me", 42, 5),
    });
    show(<LeaderboardPanel />);

    const board = await screen.findByRole("list");
    expect(within(board).getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByText("leaderboard.you:me")).toBeInTheDocument();
    expect(screen.getByText("leaderboard.rank:42")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "leaderboard.scopes.friends" }));
    fireEvent.click(screen.getByRole("button", { name: "leaderboard.periods.month" }));
    await waitFor(() =>
      expect(api.getLeaderboard).toHaveBeenLastCalledWith(
        expect.objectContaining({ scope: "friends", period: "month" }),
      ),
    );
  });

  it("follows, then offers to unfollow", async () => {
    vi.mocked(api.followUser).mockResolvedValue(undefined);
    vi.mocked(api.unfollowUser).mockResolvedValue(undefined);
    show(<FollowButton username="ada" name="Ada" following={false} />);

    fireEvent.click(screen.getByRole("button", { name: "follow.follow:Ada", pressed: false }));
    fireEvent.click(await screen.findByRole("button", { name: "follow.unfollow:Ada" }));

    expect(await screen.findByRole("button", { name: "follow.follow:Ada" })).toBeInTheDocument();
    expect(api.followUser).toHaveBeenCalledWith("ada");
    expect(api.unfollowUser).toHaveBeenCalledWith("ada");
  });

  it("explains a refused follow and stays unfollowed", async () => {
    vi.mocked(api.followUser).mockRejectedValue({
      isAxiosError: true,
      response: { status: 403, data: { error: { code: "E.FEED.FOLLOW_NOT_ALLOWED" } } },
    });
    show(<FollowButton username="ada" name="Ada" following={false} />);

    fireEvent.click(screen.getByRole("button", { name: "follow.follow:Ada" }));

    expect(await screen.findByText("follow.notAllowed:Ada")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "follow.follow:Ada" })).toBeInTheDocument();
  });
});
