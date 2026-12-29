import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ShareLinkPanel } from "../../src/components/composites/ShareLinkPanel";
import { TRAINING_DATA_CONFIG } from "../../src/config/trainingSurfaces";
import Badges from "../../src/pages/Badges";
import PointsHistory from "../../src/pages/PointsHistory";
import SharedWorkout from "../../src/pages/SharedWorkout";
import Social from "../../src/pages/Social";
import * as api from "../../src/services/api";
import * as links from "../../src/services/shareLinkApi";
import { cleanupQueryClient, createTestQueryClient } from "../helpers/testQueryClient";

vi.mock("react-i18next", () => {
  const t = (key: string, values?: Record<string, unknown>) =>
    values ? `${key}(${Object.values(values).join("|")})` : key;
  const i18n = { language: "en" };
  return { useTranslation: () => ({ t, i18n }) };
});
vi.mock("../../src/services/shareLinkApi");
vi.mock("../../src/services/api", async () => ({
  ...(await vi.importActual("../../src/services/api")),
  listBlockedAthletes: vi.fn(),
  unblockUser: vi.fn(),
  getBadgeCatalog: vi.fn(),
  getUserBadges: vi.fn(),
  getPointsHistory: vi.fn(),
}));

const DAY = "2026-12-26T10:00:00.000Z";
const PAGE = TRAINING_DATA_CONFIG.socialPageSize;
const link: links.ShareLink = {
  id: "link-1",
  token: "secret",
  createdAt: DAY,
  session: { id: "s1", title: "Leg day", completedAt: DAY },
};
const url = `${window.location.origin}/shared#secret`;
const apiError = (code: string) =>
  Object.assign(new Error("refused"), {
    isAxiosError: true,
    response: { data: { error: { code } } },
  });

/** Share links, blocked athletes, badges and points history (ADR-071). */
describe("Social, badges and points pages", () => {
  let client: QueryClient;
  const writeText = vi.fn();
  const show = (ui: React.ReactNode, path = "/social") =>
    render(
      <MemoryRouter initialEntries={[path]}>
        <QueryClientProvider client={client}>{ui}</QueryClientProvider>
      </MemoryRouter>,
    );
  const press = async (name: string) =>
    fireEvent.click(await screen.findByRole("button", { name }));

  beforeEach(() => {
    client = createTestQueryClient();
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    writeText.mockResolvedValue(undefined);
    vi.mocked(links.listShareLinks).mockResolvedValue({ data: [link], total: 1 });
    vi.mocked(links.createShareLink).mockResolvedValue(link);
    vi.mocked(links.revokeShareLink).mockResolvedValue();
    vi.mocked(api.listBlockedAthletes).mockResolvedValue({
      blocked: [{ id: "b1", username: "ben", displayName: "Ben", blockedAt: DAY }],
      total: 1,
    });
    vi.mocked(api.unblockUser).mockResolvedValue();
  });
  afterEach(async () => {
    await cleanupQueryClient(client);
    vi.resetAllMocks();
  });

  describe("Social (US-3.10-AC03, US-3.11-AC04)", () => {
    it("copies a link, and marks the address when the browser forbids copying", async () => {
      show(<Social />);
      await press("social.link.copy");
      expect(await screen.findByText("social.link.copied")).toBeInTheDocument();
      expect(writeText).toHaveBeenCalledWith(url);

      writeText.mockRejectedValueOnce(new Error("denied"));
      await press("social.link.copy");
      expect(await screen.findByText("social.link.copyError")).toBeInTheDocument();
      const field = screen.getByLabelText<HTMLInputElement>("social.link.address");
      expect([field.selectionStart, field.selectionEnd]).toEqual([0, url.length]);
    });

    it("revokes a link and says when that failed", async () => {
      vi.mocked(links.revokeShareLink).mockRejectedValueOnce(new Error("offline"));
      show(<Social />);
      await press("social.link.revoke");
      expect(await screen.findByText("social.link.revokeError")).toBeInTheDocument();

      vi.mocked(links.listShareLinks).mockResolvedValue({ data: [], total: 0 });
      await press("social.link.revoke");
      expect(await screen.findByText("social.links.empty")).toBeInTheDocument();
      expect(links.revokeShareLink).toHaveBeenLastCalledWith("link-1");
    });

    it("unblocks an athlete and says when that failed", async () => {
      vi.mocked(api.unblockUser).mockRejectedValueOnce(new Error("offline"));
      show(<Social />);
      await press("social.blocked.unblockFor(Ben)");
      expect(await screen.findByText("social.blocked.unblockError")).toBeInTheDocument();

      vi.mocked(api.listBlockedAthletes).mockResolvedValue({ blocked: [], total: 0 });
      await press("social.blocked.unblockFor(Ben)");
      expect(await screen.findByText("social.blocked.empty")).toBeInTheDocument();
      expect(vi.mocked(api.unblockUser).mock.lastCall?.[0]).toBe("ben");
    });

    it("pages through long lists and offers another try after an error", async () => {
      vi.mocked(links.listShareLinks).mockResolvedValue({ data: [link], total: PAGE + 1 });
      vi.mocked(api.listBlockedAthletes).mockRejectedValueOnce(new Error("offline"));
      show(<Social />);
      await press("actions.next");
      await waitFor(() =>
        expect(links.listShareLinks).toHaveBeenLastCalledWith({ limit: PAGE, offset: PAGE }),
      );
      await press("actions.retry");
      expect(await screen.findByText("Ben")).toBeInTheDocument();
    });
  });

  describe("the link on the workout's page", () => {
    it("makes a private workout link-only, and private again when revoked", async () => {
      const onVisibility = vi.fn();
      const panel = (visibility: "private" | "link") => (
        <MemoryRouter>
          <QueryClientProvider client={client}>
            <ShareLinkPanel session={{ id: "s1", visibility }} onVisibility={onVisibility} />
          </QueryClientProvider>
        </MemoryRouter>
      );
      const { rerender } = render(panel("private"));
      await press("social.link.create");
      await waitFor(() => expect(onVisibility).toHaveBeenLastCalledWith("link"));

      rerender(panel("link"));
      expect(screen.getByLabelText("social.link.address")).toHaveValue(url);
      await press("social.link.revoke");
      await waitFor(() => expect(onVisibility).toHaveBeenLastCalledWith("private"));
      expect(await screen.findByRole("button", { name: "social.link.show" })).toBeInTheDocument();
    });

    it.each([
      ["E.USER.AGE_RESTRICTED", "social.link.ageRestricted"],
      ["E.OTHER", "social.link.createError"],
    ])("explains %s", async (code, text) => {
      vi.mocked(links.createShareLink).mockRejectedValue(apiError(code));
      show(<ShareLinkPanel session={{ id: "s1", visibility: "public" }} onVisibility={vi.fn()} />);
      await press("social.link.create");
      expect(await screen.findByText(text)).toBeInTheDocument();
    });
  });

  describe("opening a link", () => {
    const workout: links.LinkedWorkout = {
      title: "Leg day",
      completedAt: DAY,
      owner: { username: "anna", displayName: "Anna" },
      isOwner: false,
      exercises: [
        {
          order: 1,
          exerciseId: null,
          name: "Squat",
          typeCode: "strength",
          blockId: null,
          sets: [{ order: 1, planned: null }],
        },
      ],
      blocks: [],
    };

    it("shows the planned workout and who shared it", async () => {
      vi.mocked(links.openShareLink).mockResolvedValue(workout);
      show(<SharedWorkout />, "/shared#secret");
      expect(await screen.findByRole("heading", { name: "Leg day" })).toBeInTheDocument();
      expect(screen.getByText("Squat")).toBeInTheDocument();
      expect(screen.getByText(/^social\.shared\.byAt\(Anna\|/)).toBeInTheDocument();
      expect(links.openShareLink).toHaveBeenCalledWith("secret");
    });

    it("says the same for a missing token and a revoked link, without asking twice", async () => {
      const { unmount } = show(<SharedWorkout />, "/shared");
      expect(await screen.findByText("social.shared.notFound")).toBeInTheDocument();
      expect(links.openShareLink).not.toHaveBeenCalled();
      unmount();

      vi.mocked(links.openShareLink).mockRejectedValue(apiError("E.SHARE_LINK.NOT_FOUND"));
      show(<SharedWorkout />, "/shared#revoked");
      expect(await screen.findByText("social.shared.notFound")).toBeInTheDocument();
      expect(links.openShareLink).toHaveBeenCalledTimes(1);
    });
  });

  it("shows all badges that can be earned, and which ones the athlete has", async () => {
    const badge = (code: string, priority: number, criteria = {}) => ({
      code,
      name: code,
      description: `About ${code}`,
      category: "milestone",
      priority,
      criteria,
    });
    vi.mocked(api.getBadgeCatalog).mockResolvedValue({
      badges: [badge("later", 2), badge("first", 1), badge("never", 3, { requires: "coaching" })],
    });
    vi.mocked(api.getUserBadges).mockResolvedValue({
      badges: [{ ...badge("first", 1), id: "b", earnedAt: DAY }],
      total: 1,
    });
    show(<Badges />);
    expect(await screen.findByText("badges.count(1|2)")).toBeInTheDocument();
    expect(screen.getAllByText(/^badges\.items\..*\.name/).map((node) => node.textContent)).toEqual(
      ["badges.items.first.name(first)", "badges.items.later.name(later)"],
    );
    expect(screen.getAllByText(/^badges\.earnedOn/)).toHaveLength(1);
    expect(screen.getAllByText("badges.notEarned")).toHaveLength(1);
  });

  it("lists points with date and reason, and loads further pages", async () => {
    const entry = (
      id: string,
      source_type: string,
      metadata: api.PointsHistoryEntry["metadata"] = {},
    ) => ({ id, source_type, source_id: "s1", points: 40, metadata, awarded_at: DAY });
    vi.mocked(api.getPointsHistory)
      .mockResolvedValueOnce({
        items: [
          entry("1", "session_completed", { session_title: "Leg day" }),
          entry("2", "streak_bonus", { streak_days: 7 }),
        ],
        nextCursor: "next",
      })
      .mockResolvedValueOnce({
        items: [
          entry("3", "session_completed"),
          entry("4", "seasonal_event", { event_name: "Winter" }),
          entry("5", "manual_adjustment"),
        ],
        nextCursor: null,
      });
    show(<PointsHistory />);
    expect(await screen.findByText("pointsHistory.session(Leg day)")).toBeInTheDocument();
    expect(screen.getByText("pointsHistory.streak(7)")).toBeInTheDocument();

    await press("pointsHistory.more");
    for (const reason of ["untitledSession", "seasonal(Winter)", "other"]) {
      expect(await screen.findByText(`pointsHistory.${reason}`)).toBeInTheDocument();
    }
    expect(vi.mocked(api.getPointsHistory).mock.lastCall?.[0]).toMatchObject({ cursor: "next" });
    expect(screen.queryByRole("button", { name: "pointsHistory.more" })).not.toBeInTheDocument();
  });
});
