import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import * as feedService from "../../../../apps/backend/src/modules/feed/feed.service.js";
import * as feedRepository from "../../../../apps/backend/src/modules/feed/feed.repository.js";
import { FEED_COMMENT_MAX_LENGTH } from "../../../../apps/backend/src/modules/feed/feed.schemas.js";
import * as publicationService from "../../../../apps/backend/src/modules/feed/feed.publication.service.js";
import * as auditUtil from "../../../../apps/backend/src/modules/common/audit.util.js";
import * as badgesService from "../../../../apps/backend/src/modules/points/badges.service.js";
import * as projectionService from "../../../../apps/backend/src/modules/points/gamification-projection.service.js";
import * as privacyRepository from "../../../../apps/backend/src/modules/users/users.privacy.repository.js";
import * as profileRepository from "../../../../apps/backend/src/modules/users/users.profile.repository.js";
import * as usersRepository from "../../../../apps/backend/src/modules/users/users.repository.js";
import { AGE_RESTRICTED_CODE } from "../../../../apps/backend/src/modules/users/users.age-policy.js";
import { ADULT_TEST_DATE_OF_BIRTH } from "../../test-helpers/age.js";

jest.mock("../../../../apps/backend/src/modules/feed/feed.repository.js");
jest.mock("../../../../apps/backend/src/modules/feed/feed.publication.service.js");
jest.mock("../../../../apps/backend/src/modules/users/users.repository.js");
jest.mock("../../../../apps/backend/src/modules/users/users.privacy.repository.js");
jest.mock("../../../../apps/backend/src/modules/common/audit.util.js");
jest.mock("../../../../apps/backend/src/modules/points/badges.service.js");
jest.mock("../../../../apps/backend/src/modules/points/gamification-projection.service.js");

const repo = jest.mocked(feedRepository);
const users = jest.mocked(usersRepository);
const privacy = jest.mocked(privacyRepository);
const audit = jest.mocked(auditUtil);
const publication = jest.mocked(publicationService);
const badges = jest.mocked(badgesService);
const projection = jest.mocked(projectionService);
const dateOfBirth = jest.spyOn(profileRepository, "getDateOfBirth");

const VIEWER = "viewer-1";
const OWNER = "owner-1";
const OTHER = "other-1";
const FEED_ITEM = "feed-item-1";
const SESSION = "session-1";
const COMMENT = "comment-1";
const NOW = "2026-12-26T10:00:00.000Z";

const feedItem = (overrides = {}) =>
  repo.findFeedItemById.mockResolvedValue({
    id: FEED_ITEM,
    owner_id: OWNER,
    session_id: SESSION,
    visibility: "public",
    published_at: NOW,
    ...overrides,
  } as never);
const session = (overrides = {}) =>
  repo.findSessionById.mockResolvedValue({
    id: SESSION,
    owner_id: OWNER,
    visibility: "public",
    status: "completed",
    completed_at: NOW,
    ...overrides,
  } as never);
const storedComment = (overrides = {}) =>
  repo.findCommentById.mockResolvedValue({
    id: COMMENT,
    feed_item_id: FEED_ITEM,
    user_id: VIEWER,
    deleted_at: null,
    ...overrides,
  } as never);
const athlete = (id: string | null) =>
  users.findUserByUsername.mockResolvedValue((id ? { id } : undefined) as never);
const refusal = (status: number, code: string) => ({ status, code });

const commentRow = {
  id: COMMENT,
  feed_item_id: FEED_ITEM,
  user_id: VIEWER,
  username: "viewer",
  display_name: "Viewer",
  body: "Strong work",
  created_at: NOW,
  edited_at: null,
};
const commentView = {
  id: COMMENT,
  feedItemId: FEED_ITEM,
  author: { id: VIEWER, username: "viewer", displayName: "Viewer" },
  body: "Strong work",
  createdAt: NOW,
  editedAt: null,
};

/** Refusals and edge cases of comments, reports, follows, blocks and publishing (US-3.8-AC01). */
describe("Community services", () => {
  beforeEach(() => {
    jest.resetAllMocks();
    dateOfBirth.mockResolvedValue(ADULT_TEST_DATE_OF_BIRTH);
    privacy.getPrivacySettings.mockResolvedValue({ allowFollowers: true } as never);
    repo.hasBlockRelation.mockResolvedValue(false);
    repo.isFollowing.mockResolvedValue(false);
    repo.hasBookmark.mockResolvedValue(false);
    feedItem();
    session();
  });

  describe("comments", () => {
    it("lists a page with each author", async () => {
      repo.listCommentsForFeedItem.mockResolvedValue([commentRow] as never);
      await expect(
        feedService.listComments(FEED_ITEM, { limit: 5, offset: 10, viewerId: VIEWER }),
      ).resolves.toEqual([commentView]);
      expect(repo.listCommentsForFeedItem).toHaveBeenCalledWith(FEED_ITEM, {
        limit: 5,
        offset: 10,
        viewerId: VIEWER,
      });
    });

    it("doesn't list comments across a block", async () => {
      repo.hasBlockRelation.mockResolvedValue(true);
      await expect(feedService.listComments(FEED_ITEM, { viewerId: VIEWER })).rejects.toMatchObject(
        { status: 403 },
      );
      expect(repo.listCommentsForFeedItem).not.toHaveBeenCalled();
    });

    it("lists only public items without a viewer", async () => {
      repo.listCommentsForFeedItem.mockResolvedValue([]);
      await expect(feedService.listComments(FEED_ITEM)).resolves.toEqual([]);
      feedItem({ visibility: "followers" });
      await expect(feedService.listComments(FEED_ITEM)).rejects.toMatchObject(
        refusal(403, "E.FEED.NOT_PUBLIC"),
      );
    });

    it("stores the trimmed text and returns the comment", async () => {
      repo.insertComment.mockResolvedValue({ id: COMMENT } as never);
      repo.getCommentWithAuthor.mockResolvedValue(commentRow as never);
      await expect(
        feedService.createComment(VIEWER, FEED_ITEM, "  Strong work  "),
      ).resolves.toEqual(commentView);
      expect(repo.insertComment).toHaveBeenCalledWith({
        feedItemId: FEED_ITEM,
        userId: VIEWER,
        body: "Strong work",
      });
    });

    it.each([
      ["an empty text", "   ", 400, "E.SOCIAL.COMMENT_EMPTY"],
      [
        "a text that is too long",
        "a".repeat(FEED_COMMENT_MAX_LENGTH + 1),
        422,
        "E.SOCIAL.COMMENT_TOO_LONG",
      ],
    ])("refuses %s", async (_name, body, status, code) => {
      await expect(feedService.createComment(VIEWER, FEED_ITEM, body)).rejects.toMatchObject(
        refusal(status, code),
      );
      expect(repo.insertComment).not.toHaveBeenCalled();
    });

    it("reports a comment that can't be read back", async () => {
      repo.insertComment.mockResolvedValue({ id: COMMENT } as never);
      repo.getCommentWithAuthor.mockResolvedValue(null as never);
      await expect(feedService.createComment(VIEWER, FEED_ITEM, "Hi")).rejects.toMatchObject(
        refusal(500, "E.SOCIAL.COMMENT_LOAD_FAILED"),
      );
    });

    it("lets the workout's owner remove another athlete's comment, others not", async () => {
      storedComment();
      await expect(feedService.deleteComment(OWNER, COMMENT)).resolves.toEqual({ deleted: true });
      repo.softDeleteComment.mockClear();
      await expect(feedService.deleteComment(OTHER, COMMENT)).rejects.toMatchObject(
        refusal(403, "E.SOCIAL.COMMENT_FORBIDDEN"),
      );
      expect(repo.softDeleteComment).not.toHaveBeenCalled();
    });

    it("reports a comment with its feed item and reason", async () => {
      storedComment();
      await expect(
        feedService.reportComment(OTHER, COMMENT, "spam", "Advertising"),
      ).resolves.toEqual({ reported: true });
      expect(repo.insertFeedReport).toHaveBeenCalledWith({
        reporterId: OTHER,
        feedItemId: FEED_ITEM,
        commentId: COMMENT,
        reason: "spam",
        details: "Advertising",
      });
    });

    it.each([
      ["missing", null],
      ["removed", { deleted_at: NOW }],
    ])("doesn't report a %s comment", async (_name, state) => {
      if (state) {
        storedComment(state);
      } else {
        repo.findCommentById.mockResolvedValue(null as never);
      }
      await expect(feedService.reportComment(OTHER, COMMENT, "spam")).rejects.toMatchObject(
        refusal(404, "E.FEED.COMMENT_NOT_FOUND"),
      );
      expect(repo.insertFeedReport).not.toHaveBeenCalled();
    });
  });

  describe("nods and bookmarks", () => {
    it("audits only a change, so repeating an action is harmless", async () => {
      repo.getFeedItemStats.mockResolvedValue(new Map());
      repo.upsertFeedNod.mockResolvedValue(false as never);
      repo.deleteFeedNod.mockResolvedValue(0);
      repo.deleteBookmark.mockResolvedValue(0);
      await expect(feedService.nodFeedItem(VIEWER, FEED_ITEM)).resolves.toMatchObject({
        nodded: true,
      });
      await expect(feedService.unnodFeedItem(VIEWER, FEED_ITEM)).resolves.toMatchObject({
        nodded: false,
      });
      await expect(feedService.removeBookmark(VIEWER, SESSION)).resolves.toEqual({
        bookmarked: false,
      });
      expect(audit.insertAudit).not.toHaveBeenCalled();
    });
  });

  describe("follows", () => {
    it.each([
      ["themselves", VIEWER, () => undefined, 422, "E.FEED.CANNOT_FOLLOW_SELF"],
      [
        "an athlete across a block",
        OWNER,
        () => repo.hasBlockRelation.mockResolvedValue(true),
        403,
        "E.FEED.BLOCKED",
      ],
      [
        "an athlete who doesn't allow followers",
        OWNER,
        () => privacy.getPrivacySettings.mockResolvedValue({ allowFollowers: false } as never),
        403,
        "E.FEED.FOLLOW_NOT_ALLOWED",
      ],
    ])("refuses following %s", async (_name, target, arrange, status, code) => {
      athlete(target);
      arrange();
      await expect(feedService.followUserByAlias(VIEWER, "someone")).rejects.toMatchObject(
        refusal(status, code),
      );
      expect(repo.followUnlessBlocked).not.toHaveBeenCalled();
    });

    it("keeps the follow when badges and their reconciliation both fail", async () => {
      athlete(OWNER);
      repo.followUnlessBlocked.mockResolvedValue(true);
      badges.evaluateBadgesForFollow.mockRejectedValue(new Error("badges"));
      projection.markGamificationStale.mockRejectedValue(new Error("stale"));
      await expect(feedService.followUserByAlias(VIEWER, "someone")).resolves.toEqual({
        followingId: OWNER,
      });
    });

    it("unfollows nobody when the alias is the athlete's own or unknown", async () => {
      athlete(VIEWER);
      await expect(feedService.unfollowUserByAlias(VIEWER, "me")).resolves.toEqual({
        unfollowedId: VIEWER,
      });
      athlete(null);
      await expect(feedService.unfollowUserByAlias(VIEWER, "gone")).rejects.toMatchObject(
        refusal(404, "E.FEED.USER_NOT_FOUND"),
      );
      expect(repo.deleteFollower).not.toHaveBeenCalled();
    });

    it("lists a page and marks whom the viewer follows", async () => {
      athlete(OWNER);
      const row = (id: string) => ({
        user_id: id,
        username: id,
        display_name: id,
        followed_at: NOW,
      });
      repo.listFollows.mockResolvedValue([row(VIEWER), row(OTHER)] as never);
      repo.countFollows.mockResolvedValue(7);
      repo.findFollowedAmong.mockResolvedValue(new Set([OTHER]));
      const page = { limit: 2, offset: 4 };
      const result = await feedService.listUserFollows(VIEWER, "owner", "followers", page);
      expect(result).toMatchObject({ total: 7, ...page });
      expect(result.users.map((user) => [user.id, user.viewerFollows])).toEqual([
        [VIEWER, false],
        [OTHER, true],
      ]);
    });

    it("doesn't list follows of an unknown athlete or across a block", async () => {
      const page = { limit: 20, offset: 0 };
      athlete(null);
      await expect(
        feedService.listUserFollows(VIEWER, "gone", "following", page),
      ).rejects.toMatchObject(refusal(404, "E.FEED.USER_NOT_FOUND"));
      athlete(OWNER);
      repo.hasBlockRelation.mockResolvedValue(true);
      await expect(
        feedService.listUserFollows(VIEWER, "owner", "following", page),
      ).rejects.toMatchObject(refusal(403, "E.FEED.BLOCKED"));
      expect(repo.listFollows).not.toHaveBeenCalled();
    });
  });

  describe("blocks", () => {
    it("lists whom the athlete blocked, and when", async () => {
      const blockedAt = "2026-12-27T10:00:00.000Z";
      repo.listBlocks.mockResolvedValue({
        rows: [{ user_id: OTHER, username: "ben", display_name: "Ben", blocked_at: blockedAt }],
        total: 7,
      });
      await expect(feedService.listBlockedUsers(VIEWER, { limit: 1, offset: 2 })).resolves.toEqual({
        blocked: [{ id: OTHER, username: "ben", displayName: "Ben", blockedAt }],
        total: 7,
        limit: 1,
        offset: 2,
      });
    });

    it("refuses blocking oneself and unknown athletes", async () => {
      athlete(VIEWER);
      await expect(feedService.blockUserByAlias(VIEWER, "me")).rejects.toMatchObject(
        refusal(400, "E.FEED.CANNOT_BLOCK_SELF"),
      );
      await expect(feedService.unblockUserByAlias(VIEWER, "me")).resolves.toEqual({
        unblockedId: VIEWER,
      });
      athlete(null);
      const unknown = refusal(404, "E.FEED.USER_NOT_FOUND");
      await expect(feedService.blockUserByAlias(VIEWER, "gone")).rejects.toMatchObject(unknown);
      await expect(feedService.unblockUserByAlias(VIEWER, "gone")).rejects.toMatchObject(unknown);
      expect(repo.insertBlock).not.toHaveBeenCalled();
      expect(repo.deleteBlock).not.toHaveBeenCalled();
    });
  });

  describe("publishing", () => {
    it("publishes the athlete's own completed, shared workout", async () => {
      publication.ensureSessionPublished.mockResolvedValue({ feedItemId: FEED_ITEM } as never);
      await expect(feedService.publishSession(OWNER, SESSION)).resolves.toEqual({
        feedItemId: FEED_ITEM,
      });
      expect(publication.ensureSessionPublished).toHaveBeenCalledWith(OWNER, SESSION, "public");
    });

    it.each([
      ["another athlete's workout", VIEWER, {}, 403, "E.FEED.NOT_OWNER"],
      ["a planned workout", OWNER, { status: "planned" }, 400, "E.FEED.SESSION_NOT_COMPLETED"],
      ["a private workout", OWNER, { visibility: "private" }, 400, "E.FEED.SESSION_NOT_PUBLIC"],
    ])("refuses %s", async (_name, userId, overrides, status, code) => {
      session(overrides);
      await expect(feedService.publishSession(userId, SESSION)).rejects.toMatchObject(
        refusal(status, code),
      );
      expect(publication.ensureSessionPublished).not.toHaveBeenCalled();
    });

    it("refuses an athlete without a date of birth (FR-017)", async () => {
      dateOfBirth.mockResolvedValue(null);
      await expect(feedService.publishSession(OWNER, SESSION)).rejects.toMatchObject(
        refusal(403, AGE_RESTRICTED_CODE),
      );
    });
  });
});
