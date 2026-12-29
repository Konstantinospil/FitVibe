import * as feedService from "../../../../apps/backend/src/modules/feed/feed.service.js";
import * as profileRepository from "../../../../apps/backend/src/modules/users/users.profile.repository.js";
import { AGE_RESTRICTED_CODE } from "../../../../apps/backend/src/modules/users/users.age-policy.js";
import { ADULT_TEST_DATE_OF_BIRTH } from "../../test-helpers/age.js";
import * as feedRepository from "../../../../apps/backend/src/modules/feed/feed.repository.js";
import * as sessionsCloneService from "../../../../apps/backend/src/modules/sessions/sessions.clone.service.js";
import * as usersRepository from "../../../../apps/backend/src/modules/users/users.repository.js";
import * as badgesService from "../../../../apps/backend/src/modules/points/badges.service.js";
import * as projectionService from "../../../../apps/backend/src/modules/points/gamification-projection.service.js";
import * as privacyRepository from "../../../../apps/backend/src/modules/users/users.privacy.repository.js";
import { HttpError } from "../../../../apps/backend/src/utils/http.js";

// Mock dependencies
jest.mock("../../../../apps/backend/src/modules/feed/feed.repository.js");
jest.mock("../../../../apps/backend/src/modules/sessions/sessions.clone.service.js");
jest.mock("../../../../apps/backend/src/modules/users/users.repository.js");
jest.mock("../../../../apps/backend/src/modules/users/users.privacy.repository.js", () => ({
  getPrivacySettings: jest.fn().mockResolvedValue({ allowFollowers: true }),
}));
jest.mock("../../../../apps/backend/src/modules/common/audit.util.js", () => ({
  insertAudit: jest.fn().mockResolvedValue(undefined),
}));
jest.mock("../../../../apps/backend/src/modules/points/badges.service.js", () => ({
  evaluateBadgesForFollow: jest.fn().mockResolvedValue([]),
}));
jest.mock("../../../../apps/backend/src/modules/points/gamification-projection.service.js", () => ({
  markGamificationStale: jest.fn().mockResolvedValue(undefined),
  scheduleGamificationReconciliation: jest.fn(),
}));

const mockFeedRepo = jest.mocked(feedRepository);
const mockSessionsCloneService = jest.mocked(sessionsCloneService);
const mockUsersRepo = jest.mocked(usersRepository);
const mockBadgesService = jest.mocked(badgesService);
const mockProjectionService = jest.mocked(projectionService);

// FR-017: these suites run as an adult unless a test says otherwise.
const mockDateOfBirth = jest.spyOn(profileRepository, "getDateOfBirth");
const mockPrivacy = jest.mocked(privacyRepository.getPrivacySettings);

describe("Feed Service", () => {
  const userId = "user-123";
  const feedItemId = "feed-item-123";
  const sessionId = "session-123";

  beforeEach(() => {
    jest.clearAllMocks();
    mockPrivacy.mockResolvedValue({ allowFollowers: true } as never);
    mockFeedRepo.findFollowedAmong.mockResolvedValue(new Set());
    mockFeedRepo.hasBlockRelation.mockResolvedValue(false);
    mockDateOfBirth.mockResolvedValue(ADULT_TEST_DATE_OF_BIRTH);
  });

  describe("getFeed", () => {
    it("should return public feed", async () => {
      const mockRows = [
        {
          feed_item_id: feedItemId,
          owner_id: userId,
          owner_username: "testuser",
          owner_display_name: "Test User",
          visibility: "public",
          published_at: new Date().toISOString(),
          session_id: sessionId,
          session_title: "Test Session",
          session_completed_at: new Date().toISOString(),
          session_points: 50,
        },
      ];

      mockFeedRepo.listFeedSessions.mockResolvedValue(mockRows);
      const statsMap = new Map();
      statsMap.set(feedItemId, {
        nods: 5,
        comments: 2,
      });
      mockFeedRepo.getFeedItemStats.mockResolvedValue(statsMap);
      mockFeedRepo.findUserNoddedFeedItems.mockResolvedValue(new Set());
      mockFeedRepo.findUserBookmarkedSessions.mockResolvedValue(new Set());

      const result = await feedService.getFeed({ scope: "public" });

      expect(result.items).toHaveLength(1);
      expect(result.items[0].feedItemId).toBe(feedItemId);
    });

    it("should throw error when authenticated scope requested without viewerId", async () => {
      await expect(feedService.getFeed({ scope: "me" })).rejects.toThrow(HttpError);
      await expect(feedService.getFeed({ scope: "me" })).rejects.toThrow("FEED_AUTH_REQUIRED");
    });

    it("should return feed for authenticated user", async () => {
      mockFeedRepo.listFeedSessions.mockResolvedValue([]);
      mockFeedRepo.getFeedItemStats.mockResolvedValue(new Map());
      mockFeedRepo.findUserNoddedFeedItems.mockResolvedValue(new Set());
      mockFeedRepo.findUserBookmarkedSessions.mockResolvedValue(new Set());

      const result = await feedService.getFeed({ viewerId: userId, scope: "me" });

      expect(result.items).toEqual([]);
      expect(mockFeedRepo.listFeedSessions).toHaveBeenCalledWith(
        expect.objectContaining({
          viewerId: userId,
          scope: "me",
          limit: 20,
          offset: 0,
        }),
      );
    });
  });

  describe("cloneSessionFromFeed", () => {
    const ownerId = "owner-456";
    const sharedSource = {
      id: sessionId,
      owner_id: ownerId,
      visibility: "public",
      status: "completed",
      completed_at: "2026-11-30T08:00:00.000Z",
    };
    const copy = {
      id: "copy-789",
      owner_id: userId,
      status: "planned",
      visibility: "private",
      source_session_id: sessionId,
      exercises: [],
    };

    beforeEach(() => {
      mockFeedRepo.findSessionById.mockResolvedValue(sharedSource);
      mockFeedRepo.hasBlockRelation.mockResolvedValue(false);
      mockFeedRepo.hasBookmark.mockResolvedValue(false);
      mockFeedRepo.isFollowing.mockResolvedValue(false);
      mockSessionsCloneService.cloneOne.mockResolvedValue(copy as never);
    });

    it("copies another athlete's public workout as a private, planless plan entry", async () => {
      const plannedAt = "2026-12-02T07:30:00.000Z";

      const result = await feedService.cloneSessionFromFeed(userId, sessionId, {
        planned_at: plannedAt,
        plan_id: "someone-elses-plan",
        visibility: "public",
        include_actual: true,
      });

      expect(result).toEqual(copy);
      expect(mockSessionsCloneService.cloneOne).toHaveBeenCalledWith(
        userId,
        sessionId,
        {
          planned_at: plannedAt,
          plan_id: null,
          visibility: "private",
          recurrence_rule: null,
          include_actual: false,
          notes: null,
        },
        { sharedSourceOwnerId: ownerId },
      );
    });

    it("keeps the athlete's own notes when they copy their own shared workout", async () => {
      mockFeedRepo.findSessionById.mockResolvedValue({ ...sharedSource, owner_id: userId });
      await feedService.cloneSessionFromFeed(userId, sessionId);
      const [, , dto] = mockSessionsCloneService.cloneOne.mock.calls[0];
      expect(dto).not.toHaveProperty("notes");
    });

    it("plans the copy for now when no start time is given", async () => {
      const before = Date.now();
      await feedService.cloneSessionFromFeed(userId, sessionId);
      const [, , dto] = mockSessionsCloneService.cloneOne.mock.calls[0];
      expect(new Date(dto.planned_at ?? "").getTime()).toBeGreaterThanOrEqual(before);
    });

    it("rejects an invalid start time without cloning", async () => {
      await expect(
        feedService.cloneSessionFromFeed(userId, sessionId, { planned_at: "tomorrow" }),
      ).rejects.toMatchObject({ status: 400, code: "E.FEED.CLONE_INVALID" });
      expect(mockSessionsCloneService.cloneOne).not.toHaveBeenCalled();
    });

    it("refuses a private workout of another athlete", async () => {
      mockFeedRepo.findSessionById.mockResolvedValue({ ...sharedSource, visibility: "private" });

      await expect(feedService.cloneSessionFromFeed(userId, sessionId)).rejects.toMatchObject({
        status: 403,
        code: "E.FEED.NOT_PUBLIC",
      });
      expect(mockSessionsCloneService.cloneOne).not.toHaveBeenCalled();
    });

    it("refuses a followers-only workout when the athlete does not follow its owner", async () => {
      mockFeedRepo.findSessionById.mockResolvedValue({ ...sharedSource, visibility: "followers" });

      await expect(feedService.cloneSessionFromFeed(userId, sessionId)).rejects.toMatchObject({
        status: 403,
      });

      mockFeedRepo.isFollowing.mockResolvedValue(true);
      await expect(feedService.cloneSessionFromFeed(userId, sessionId)).resolves.toEqual(copy);
    });

    it("refuses when either athlete blocked the other", async () => {
      mockFeedRepo.hasBlockRelation.mockResolvedValue(true);

      await expect(feedService.cloneSessionFromFeed(userId, sessionId)).rejects.toMatchObject({
        status: 403,
        code: "E.FEED.BLOCKED",
      });
    });

    it("throws 404 when the workout does not exist", async () => {
      mockFeedRepo.findSessionById.mockResolvedValue(undefined);

      await expect(feedService.cloneSessionFromFeed(userId, sessionId)).rejects.toMatchObject({
        status: 404,
        code: "E.FEED.SESSION_NOT_FOUND",
      });
    });
  });

  describe("followUserByAlias", () => {
    it("should follow user by alias", async () => {
      const targetUser = {
        id: "target-user",
        username: "targetuser",
      };

      mockUsersRepo.findUserByUsername.mockResolvedValue(targetUser);
      mockFeedRepo.followUnlessBlocked.mockResolvedValue(true);

      await feedService.followUserByAlias(userId, "targetuser");

      expect(mockFeedRepo.followUnlessBlocked).toHaveBeenCalledWith(userId, targetUser.id);
    });

    it("refuses a follow when a block arrives at the same moment", async () => {
      mockUsersRepo.findUserByUsername.mockResolvedValue({ id: "target-user" } as never);
      mockFeedRepo.followUnlessBlocked.mockResolvedValue(false);
      await expect(feedService.followUserByAlias(userId, "targetuser")).rejects.toMatchObject({
        code: "E.FEED.BLOCKED",
      });
      expect(mockBadgesService.evaluateBadgesForFollow).not.toHaveBeenCalled();
    });

    it("should keep the follow and schedule existing reconciliation when badge evaluation fails", async () => {
      const targetUser = { id: "target-user", username: "targetuser" };
      mockUsersRepo.findUserByUsername.mockResolvedValue(targetUser);
      mockFeedRepo.followUnlessBlocked.mockResolvedValue(true);
      mockBadgesService.evaluateBadgesForFollow.mockRejectedValueOnce(new Error("badge failure"));

      await expect(feedService.followUserByAlias(userId, "targetuser")).resolves.toEqual({
        followingId: targetUser.id,
      });

      expect(mockProjectionService.markGamificationStale).toHaveBeenCalledWith(userId, true);
      expect(mockProjectionService.scheduleGamificationReconciliation).toHaveBeenCalledWith(
        userId,
        undefined,
        true,
      );
    });

    it("should throw 404 when user not found", async () => {
      mockUsersRepo.findUserByUsername.mockResolvedValue(null);

      await expect(feedService.followUserByAlias(userId, "nonexistent")).rejects.toThrow(HttpError);
    });
  });

  describe("unfollowUserByAlias", () => {
    it("should unfollow user by alias", async () => {
      const targetUser = {
        id: "target-user",
        username: "targetuser",
      };

      mockUsersRepo.findUserByUsername.mockResolvedValue(targetUser);
      mockFeedRepo.deleteFollower.mockResolvedValue(1);

      await feedService.unfollowUserByAlias(userId, "targetuser");

      expect(mockFeedRepo.deleteFollower).toHaveBeenCalledWith(userId, targetUser.id);
    });
  });

  describe("nodFeedItem (ADR-053)", () => {
    const ownerId = "owner-of-performance";
    const sharedItem = { id: feedItemId, session_id: sessionId, owner_id: ownerId };
    const completedSession = (visibility: string, status = "completed") => ({
      id: sessionId,
      owner_id: ownerId,
      status,
      visibility,
      completed_at: new Date().toISOString(),
    });

    beforeEach(() => {
      mockFeedRepo.findFeedItemById.mockResolvedValue(sharedItem as never);
      mockFeedRepo.hasBlockRelation.mockResolvedValue(false);
      mockFeedRepo.isFollowing.mockResolvedValue(false);
      const statsMap = new Map();
      statsMap.set(feedItemId, { nods: 1, comments: 0 });
      mockFeedRepo.getFeedItemStats.mockResolvedValue(statsMap);
    });

    it("nods another athlete's public performance", async () => {
      mockFeedRepo.findSessionById.mockResolvedValue(completedSession("public"));
      mockFeedRepo.upsertFeedNod.mockResolvedValue(true);

      const result = await feedService.nodFeedItem(userId, feedItemId);

      expect(mockFeedRepo.upsertFeedNod).toHaveBeenCalledWith(feedItemId, userId);
      expect(result).toEqual({ nodded: true, stats: { nods: 1, comments: 0 } });
    });

    it("refuses a nod on the athlete's own performance", async () => {
      mockFeedRepo.findFeedItemById.mockResolvedValue({ ...sharedItem, owner_id: userId } as never);

      await expect(feedService.nodFeedItem(userId, feedItemId)).rejects.toMatchObject({
        status: 422,
        code: "E.FEED.SELF_NOD",
      });
      expect(mockFeedRepo.upsertFeedNod).not.toHaveBeenCalled();
    });

    it("allows a followers-only performance only to followers", async () => {
      mockFeedRepo.findSessionById.mockResolvedValue(completedSession("followers"));

      await expect(feedService.nodFeedItem(userId, feedItemId)).rejects.toMatchObject({
        status: 403,
        code: "E.FEED.NOT_PUBLIC",
      });

      mockFeedRepo.isFollowing.mockResolvedValue(true);
      mockFeedRepo.upsertFeedNod.mockResolvedValue(true);
      await expect(feedService.nodFeedItem(userId, feedItemId)).resolves.toMatchObject({
        nodded: true,
      });
    });

    it("refuses a nod across a block", async () => {
      mockFeedRepo.findSessionById.mockResolvedValue(completedSession("public"));
      mockFeedRepo.hasBlockRelation.mockResolvedValue(true);

      await expect(feedService.nodFeedItem(userId, feedItemId)).rejects.toMatchObject({
        status: 403,
        code: "E.FEED.BLOCKED",
      });
    });

    it("refuses a nod when the shared session is missing or not completed", async () => {
      mockFeedRepo.findSessionById.mockResolvedValue(completedSession("public", "planned"));

      await expect(feedService.nodFeedItem(userId, feedItemId)).rejects.toMatchObject({
        status: 404,
        code: "E.FEED.ITEM_NOT_FOUND",
      });
    });

    it("should throw 404 when feed item not found", async () => {
      mockFeedRepo.findFeedItemById.mockResolvedValue(undefined);

      await expect(feedService.nodFeedItem(userId, feedItemId)).rejects.toThrow(HttpError);
    });
  });

  describe("unnodFeedItem", () => {
    it("takes the athlete's nod back", async () => {
      mockFeedRepo.findFeedItemById.mockResolvedValue({
        id: feedItemId,
        session_id: sessionId,
        owner_id: "owner-of-performance",
      } as never);
      mockFeedRepo.deleteFeedNod.mockResolvedValue(1);
      const statsMap = new Map();
      statsMap.set(feedItemId, { nods: 0, comments: 0 });
      mockFeedRepo.getFeedItemStats.mockResolvedValue(statsMap);

      const result = await feedService.unnodFeedItem(userId, feedItemId);

      expect(mockFeedRepo.deleteFeedNod).toHaveBeenCalledWith(feedItemId, userId);
      expect(result).toEqual({ nodded: false, stats: { nods: 0, comments: 0 } });
    });
  });

  describe("bookmarkSession", () => {
    it("should bookmark a session", async () => {
      mockFeedRepo.findSessionById.mockResolvedValue({
        id: sessionId,
        owner_id: userId,
        title: "Test Session",
        planned_at: new Date().toISOString(),
        status: "completed",
        visibility: "public",
      });
      mockFeedRepo.upsertBookmark.mockResolvedValue(undefined);

      await feedService.bookmarkSession(userId, sessionId);

      expect(mockFeedRepo.upsertBookmark).toHaveBeenCalledWith(sessionId, userId);
    });
  });

  describe("removeBookmark", () => {
    it("should remove bookmark", async () => {
      mockFeedRepo.findSessionById.mockResolvedValue({
        id: sessionId,
        owner_id: userId,
        title: "Test Session",
        planned_at: new Date().toISOString(),
        status: "completed",
        visibility: "public",
      });
      mockFeedRepo.deleteBookmark.mockResolvedValue(1);

      await feedService.removeBookmark(userId, sessionId);

      expect(mockFeedRepo.deleteBookmark).toHaveBeenCalledWith(sessionId, userId);
    });
  });

  describe("listBookmarks", () => {
    it("keeps a workout that is no longer shared, without feed counts (ADR-010)", async () => {
      const row = {
        owner_id: "owner-1",
        owner_username: "ana",
        owner_display_name: "Ana",
        session_title: "Hill sprints",
        session_completed_at: "2026-12-01T10:00:00Z",
        session_points: 50,
        bookmarked_at: "2026-12-02T10:00:00Z",
      };
      mockFeedRepo.listBookmarkedSessions.mockResolvedValue([
        {
          ...row,
          feed_item_id: feedItemId,
          visibility: "public",
          published_at: "2026-12-01",
          session_id: "s-1",
        },
        {
          ...row,
          feed_item_id: null,
          visibility: "private",
          published_at: null,
          session_id: "s-2",
        },
      ]);
      mockFeedRepo.countBookmarkedSessions.mockResolvedValue(2);
      mockFeedRepo.getFeedItemStats.mockResolvedValue(
        new Map([[feedItemId, { nods: 3, comments: 1 }]]),
      );
      mockFeedRepo.findUserNoddedFeedItems.mockResolvedValue(new Set([feedItemId]));
      mockFeedRepo.findUserBookmarkedSessions.mockResolvedValue(new Set(["s-1", "s-2"]));
      mockFeedRepo.findFollowedAmong.mockResolvedValue(new Set());

      const result = await feedService.listBookmarks(userId, { limit: 50, offset: 0 });

      expect(mockFeedRepo.getFeedItemStats).toHaveBeenCalledWith([feedItemId], userId);
      expect(result).toMatchObject({
        total: 2,
        bookmarks: [
          { feedItemId, stats: { nods: 3, comments: 1, viewerHasNodded: true } },
          { feedItemId: null, stats: { nods: 0, comments: 0, viewerHasNodded: false } },
        ],
      });
    });
  });

  describe("createComment", () => {
    it("should create a comment", async () => {
      const commentText = "Great workout!";

      mockFeedRepo.findFeedItemById.mockResolvedValue({
        feed_item_id: feedItemId,
        session_id: sessionId,
        owner_id: userId,
      });
      mockFeedRepo.insertComment.mockResolvedValue({
        id: "comment-123",
        feed_item_id: feedItemId,
        author_id: userId,
        content: commentText,
        created_at: new Date().toISOString(),
      });
      mockFeedRepo.getCommentWithAuthor.mockResolvedValue({
        id: "comment-123",
        feed_item_id: feedItemId,
        user_id: userId,
        username: "testuser",
        display_name: "Test User",
        body: commentText,
        created_at: new Date().toISOString(),
        edited_at: null,
      });
      const statsMap = new Map();
      statsMap.set(feedItemId, { nods: 0, comments: 1 });
      mockFeedRepo.getFeedItemStats.mockResolvedValue(statsMap);

      const result = await feedService.createComment(userId, feedItemId, commentText);

      expect(result.body).toBe(commentText);
      expect(mockFeedRepo.insertComment).toHaveBeenCalled();
    });

    it("refuses a restricted author and stores nothing (FR-017)", async () => {
      mockFeedRepo.findFeedItemById.mockResolvedValue({
        feed_item_id: feedItemId,
        session_id: sessionId,
        owner_id: userId,
      });
      mockDateOfBirth.mockResolvedValueOnce(null);

      await expect(feedService.createComment(userId, feedItemId, "Nice")).rejects.toMatchObject({
        status: 403,
        code: AGE_RESTRICTED_CODE,
      });
      expect(mockFeedRepo.insertComment).not.toHaveBeenCalled();
    });

    it("should throw 404 when feed item not found", async () => {
      mockFeedRepo.findFeedItemById.mockResolvedValue(null);

      await expect(feedService.createComment(userId, feedItemId, "test")).rejects.toThrow(
        HttpError,
      );
    });
  });

  describe("deleteComment", () => {
    it("should delete a comment", async () => {
      const commentId = "comment-123";

      mockFeedRepo.findCommentById.mockResolvedValue({
        id: commentId,
        feed_item_id: feedItemId,
        user_id: userId,
        content: "test",
        created_at: new Date().toISOString(),
        deleted_at: null,
      });
      mockFeedRepo.findFeedItemById.mockResolvedValue({
        feed_item_id: feedItemId,
        session_id: sessionId,
        owner_id: userId,
      });
      mockFeedRepo.softDeleteComment.mockResolvedValue(1);

      await feedService.deleteComment(userId, commentId);

      expect(mockFeedRepo.softDeleteComment).toHaveBeenCalledWith(commentId);
    });

    it("should return deleted false when comment not found", async () => {
      mockFeedRepo.findCommentById.mockResolvedValue(null);

      const result = await feedService.deleteComment(userId, "comment-123");

      expect(result.deleted).toBe(false);
    });

    it("should throw 403 when user is not comment author", async () => {
      mockFeedRepo.findCommentById.mockResolvedValue({
        id: "comment-123",
        feed_item_id: feedItemId,
        user_id: "other-user",
        content: "test",
        created_at: new Date().toISOString(),
        deleted_at: null,
      });
      mockFeedRepo.findFeedItemById.mockResolvedValue({
        feed_item_id: feedItemId,
        session_id: sessionId,
        owner_id: "other-user", // Different owner
      });

      await expect(feedService.deleteComment(userId, "comment-123")).rejects.toThrow(HttpError);
    });
  });

  describe("blockUserByAlias", () => {
    it("should block a user", async () => {
      const targetUser = {
        id: "target-user",
        username: "targetuser",
      };

      mockUsersRepo.findUserByUsername.mockResolvedValue(targetUser);
      mockFeedRepo.hasBlockRelation.mockResolvedValue(false);
      mockFeedRepo.insertBlock.mockResolvedValue(undefined);

      await feedService.blockUserByAlias(userId, "targetuser");

      expect(mockFeedRepo.insertBlock).toHaveBeenCalledWith(userId, targetUser.id);
    });

    it("should allow blocking already blocked user (idempotent)", async () => {
      const targetUser = {
        id: "target-user",
        username: "targetuser",
      };

      mockUsersRepo.findUserByUsername.mockResolvedValue(targetUser);
      mockFeedRepo.insertBlock.mockResolvedValue(undefined);

      const result = await feedService.blockUserByAlias(userId, "targetuser");

      expect(result.blockedId).toBe("target-user");
      expect(mockFeedRepo.insertBlock).toHaveBeenCalledWith(userId, targetUser.id);
    });
  });

  describe("unblockUserByAlias", () => {
    it("should unblock a user", async () => {
      const targetUser = {
        id: "target-user",
        username: "targetuser",
      };

      mockUsersRepo.findUserByUsername.mockResolvedValue(targetUser);
      mockFeedRepo.deleteBlock.mockResolvedValue(1);

      await feedService.unblockUserByAlias(userId, "targetuser");

      expect(mockFeedRepo.deleteBlock).toHaveBeenCalledWith(userId, targetUser.id);
    });
  });

  describe("reportFeedItem", () => {
    it("should report a feed item", async () => {
      mockFeedRepo.findFeedItemById.mockResolvedValue({
        feed_item_id: feedItemId,
        session_id: sessionId,
        owner_id: "other-user", // Different owner to avoid self-reporting issues
        visibility: "public",
      });
      mockFeedRepo.hasBlockRelation.mockResolvedValue(false);
      mockFeedRepo.insertFeedReport.mockResolvedValue(undefined);

      const result = await feedService.reportFeedItem(userId, feedItemId, "spam");

      expect(result.reported).toBe(true);

      expect(mockFeedRepo.insertFeedReport).toHaveBeenCalled();
    });
  });

  describe("getLeaderboard", () => {
    it("returns the board and the viewer's own place, even beyond the limit", async () => {
      mockFeedRepo.getLeaderboardRows.mockResolvedValue([
        {
          user_id: "rival",
          username: "rival",
          display_name: "Rival",
          points: "1000",
          rank: "1",
          badges_count: "2",
        },
        {
          user_id: userId,
          username: "testuser",
          display_name: "Test User",
          points: "10",
          rank: "7",
          badges_count: "0",
        },
      ]);

      const result = await feedService.getLeaderboard(userId, { limit: 1 });

      expect(result.leaderboard).toEqual([
        {
          rank: 1,
          user: { id: "rival", username: "rival", displayName: "Rival" },
          points: 1000,
          badges: 2,
        },
      ]);
      expect(result.viewer).toMatchObject({ rank: 7, points: 10 });
    });
  });
});
