import type { Request, Response } from "express";
import * as feedController from "../../../../apps/backend/src/modules/feed/feed.controller.js";
import * as feedService from "../../../../apps/backend/src/modules/feed/feed.service.js";
import * as idempotencyService from "../../../../apps/backend/src/modules/common/idempotency.service.js";
import { HttpError } from "../../../../apps/backend/src/utils/http.js";
import {
  FEED_BILLBOARD_DEFAULT_LIMIT,
  FEED_BILLBOARD_MAX_LIMIT,
} from "../../../../apps/backend/src/modules/feed/feed.schemas.js";

// Mock dependencies
jest.mock("../../../../apps/backend/src/modules/feed/feed.service.js");
jest.mock("../../../../apps/backend/src/modules/common/idempotency.service.js");

const mockFeedService = jest.mocked(feedService);
const mockIdempotencyService = jest.mocked(idempotencyService);

describe("Feed Controller", () => {
  let mockRequest: Partial<Request>;
  let mockResponse: Partial<Response>;
  const userId = "user-123";
  const feedItemId = "feed-item-123";

  beforeEach(() => {
    jest.clearAllMocks();

    mockRequest = {
      user: { sub: userId, role: "athlete" },
      body: {},
      query: {},
      params: {},
      headers: {},
      get: jest.fn().mockReturnValue(null),
      method: "GET",
      baseUrl: "/api/v1",
      route: { path: "/feed" },
    };

    mockResponse = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
      send: jest.fn().mockReturnThis(),
      set: jest.fn().mockReturnThis(),
    };
  });

  describe("getFeedHandler", () => {
    it("should get feed successfully with default scope", async () => {
      const mockFeed = {
        items: [],
        total: 0,
        limit: 20,
        offset: 0,
      };

      mockFeedService.getFeed.mockResolvedValue(mockFeed);

      await feedController.getFeedHandler(mockRequest as Request, mockResponse as Response);

      expect(mockFeedService.getFeed).toHaveBeenCalledWith({
        viewerId: userId,
        scope: "public",
        limit: 20,
        offset: 0,
        searchQuery: null,
        sort: "date",
      });
      expect(mockResponse.json).toHaveBeenCalledWith(mockFeed);
    });

    it("should get feed with 'me' scope", async () => {
      const mockFeed = {
        items: [],
        total: 0,
        limit: 20,
        offset: 0,
      };

      mockRequest.query = { scope: "me" };
      mockFeedService.getFeed.mockResolvedValue(mockFeed);

      await feedController.getFeedHandler(mockRequest as Request, mockResponse as Response);

      expect(mockFeedService.getFeed).toHaveBeenCalledWith({
        viewerId: userId,
        scope: "me",
        limit: 20,
        offset: 0,
        searchQuery: null,
        sort: "date",
      });
    });

    it("should get feed with 'following' scope", async () => {
      const mockFeed = {
        items: [],
        total: 0,
        limit: 20,
        offset: 0,
      };

      mockRequest.query = { scope: "following" };
      mockFeedService.getFeed.mockResolvedValue(mockFeed);

      await feedController.getFeedHandler(mockRequest as Request, mockResponse as Response);

      expect(mockFeedService.getFeed).toHaveBeenCalledWith({
        viewerId: userId,
        scope: "following",
        limit: 20,
        offset: 0,
        searchQuery: null,
        sort: "date",
      });
    });

    it("should parse limit and offset from query", async () => {
      const mockFeed = {
        items: [],
        total: 0,
        limit: 50,
        offset: 10,
      };

      mockRequest.query = { limit: "50", offset: "10" };
      mockFeedService.getFeed.mockResolvedValue(mockFeed);

      await feedController.getFeedHandler(mockRequest as Request, mockResponse as Response);

      expect(mockFeedService.getFeed).toHaveBeenCalledWith({
        viewerId: userId,
        scope: "public",
        limit: 50,
        offset: 10,
        searchQuery: null,
        sort: "date",
      });
    });

    it("should enforce max limit of 100", async () => {
      const mockFeed = {
        items: [],
        total: 0,
        limit: 100,
        offset: 0,
      };

      mockRequest.query = { limit: "200" };
      mockFeedService.getFeed.mockResolvedValue(mockFeed);

      await feedController.getFeedHandler(mockRequest as Request, mockResponse as Response);

      expect(mockFeedService.getFeed).toHaveBeenCalledWith({
        viewerId: userId,
        scope: "public",
        limit: 100,
        offset: 0,
        searchQuery: null,
        sort: "date",
      });
    });

    it("should parse search query from query parameter", async () => {
      const mockFeed = {
        items: [],
        total: 0,
        limit: 20,
        offset: 0,
      };

      mockRequest.query = { q: "test query" };
      mockFeedService.getFeed.mockResolvedValue(mockFeed);

      await feedController.getFeedHandler(mockRequest as Request, mockResponse as Response);

      expect(mockFeedService.getFeed).toHaveBeenCalledWith({
        viewerId: userId,
        scope: "public",
        limit: 20,
        offset: 0,
        searchQuery: "test query",
        sort: "date",
      });
    });

    it("should parse sort parameter from query", async () => {
      const mockFeed = {
        items: [],
        total: 0,
        limit: 20,
        offset: 0,
      };

      mockRequest.query = { sort: "popularity" };
      mockFeedService.getFeed.mockResolvedValue(mockFeed);

      await feedController.getFeedHandler(mockRequest as Request, mockResponse as Response);

      expect(mockFeedService.getFeed).toHaveBeenCalledWith({
        viewerId: userId,
        scope: "public",
        limit: 20,
        offset: 0,
        searchQuery: null,
        sort: "popularity",
      });
    });

    it("should parse both search and sort parameters", async () => {
      const mockFeed = {
        items: [],
        total: 0,
        limit: 20,
        offset: 0,
      };

      mockRequest.query = { q: "workout", sort: "relevance" };
      mockFeedService.getFeed.mockResolvedValue(mockFeed);

      await feedController.getFeedHandler(mockRequest as Request, mockResponse as Response);

      expect(mockFeedService.getFeed).toHaveBeenCalledWith({
        viewerId: userId,
        scope: "public",
        limit: 20,
        offset: 0,
        searchQuery: "workout",
        sort: "relevance",
      });
    });

    it("should return 401 when not authenticated", async () => {
      mockRequest.user = undefined;

      await expect(
        feedController.getFeedHandler(mockRequest as Request, mockResponse as Response),
      ).rejects.toThrow(HttpError);
    });
  });

  describe("nodFeedItemHandler", () => {
    it("should nod a feed item successfully", async () => {
      mockRequest.params = { feedItemId };
      mockRequest.method = "POST";
      const mockResult = { nodded: true };
      mockFeedService.nodFeedItem.mockResolvedValue(mockResult);

      await feedController.nodFeedItemHandler(mockRequest as Request, mockResponse as Response);

      expect(mockFeedService.nodFeedItem).toHaveBeenCalledWith(userId, feedItemId);
      expect(mockResponse.json).toHaveBeenCalledWith(mockResult);
    });

    it("should return 401 when not authenticated", async () => {
      mockRequest.user = undefined;
      mockRequest.params = { feedItemId };

      await expect(
        feedController.nodFeedItemHandler(mockRequest as Request, mockResponse as Response),
      ).rejects.toThrow(HttpError);
    });
  });

  describe("unnodFeedItemHandler", () => {
    it("should take a nod back successfully", async () => {
      mockRequest.params = { feedItemId };
      mockRequest.method = "DELETE";
      const mockResult = { nodded: false };
      mockFeedService.unnodFeedItem.mockResolvedValue(mockResult);

      await feedController.unnodFeedItemHandler(mockRequest as Request, mockResponse as Response);

      expect(mockFeedService.unnodFeedItem).toHaveBeenCalledWith(userId, feedItemId);
      expect(mockResponse.json).toHaveBeenCalledWith(mockResult);
    });

    it("should return 401 when not authenticated", async () => {
      mockRequest.user = undefined;
      mockRequest.params = { feedItemId };

      await expect(
        feedController.unnodFeedItemHandler(mockRequest as Request, mockResponse as Response),
      ).rejects.toThrow(HttpError);
    });
  });

  describe("bookmarkSessionHandler", () => {
    const sessionId = "session-123";

    it("should bookmark session successfully without idempotency", async () => {
      mockRequest.params = { sessionId };
      mockRequest.method = "POST";
      const mockResult = { bookmarked: true };
      mockFeedService.bookmarkSession.mockResolvedValue(mockResult);

      await feedController.bookmarkSessionHandler(mockRequest as Request, mockResponse as Response);

      expect(mockFeedService.bookmarkSession).toHaveBeenCalledWith(userId, sessionId);
      expect(mockResponse.status).toHaveBeenCalledWith(200);
      expect(mockResponse.json).toHaveBeenCalledWith(mockResult);
    });

    it("should handle idempotency replay", async () => {
      mockRequest.params = { sessionId };
      mockRequest.method = "POST";
      (mockRequest.get as jest.Mock).mockReturnValue("idempotency-key");
      mockIdempotencyService.resolveIdempotency.mockResolvedValue({
        type: "replay",
        status: 200,
        body: { bookmarked: true },
      });

      await feedController.bookmarkSessionHandler(mockRequest as Request, mockResponse as Response);

      expect(mockResponse.set).toHaveBeenCalledWith("Idempotent-Replayed", "true");
      expect(mockFeedService.bookmarkSession).not.toHaveBeenCalled();
    });

    it("should return 401 when not authenticated", async () => {
      mockRequest.user = undefined;
      mockRequest.params = { sessionId };

      await expect(
        feedController.bookmarkSessionHandler(mockRequest as Request, mockResponse as Response),
      ).rejects.toThrow(HttpError);
    });
  });

  describe("removeBookmarkHandler", () => {
    const sessionId = "session-123";

    it("should remove bookmark successfully", async () => {
      mockRequest.params = { sessionId };
      mockRequest.method = "DELETE";
      const mockResult = { bookmarked: false };
      mockFeedService.removeBookmark.mockResolvedValue(mockResult);

      await feedController.removeBookmarkHandler(mockRequest as Request, mockResponse as Response);

      expect(mockFeedService.removeBookmark).toHaveBeenCalledWith(userId, sessionId);
      expect(mockResponse.status).toHaveBeenCalledWith(200);
      expect(mockResponse.json).toHaveBeenCalledWith(mockResult);
    });

    it("should return 401 when not authenticated", async () => {
      mockRequest.user = undefined;
      mockRequest.params = { sessionId };

      await expect(
        feedController.removeBookmarkHandler(mockRequest as Request, mockResponse as Response),
      ).rejects.toThrow(HttpError);
    });
  });

  describe("page sizes", () => {
    it.each([
      ["listCommentsHandler", "listComments", 50, 200],
      ["listBookmarksHandler", "listBookmarks", 50, 100],
      ["listFollowersHandler", "listUserFollows", 20, 100],
      ["listFollowingHandler", "listUserFollows", 20, 100],
    ] as const)("%s has a default and a limit", async (handler, service, standard, most) => {
      mockRequest.params = { feedItemId, alias: "testuser" };
      mockFeedService[service].mockResolvedValue({ users: [] } as never);
      for (const [limit, expected] of [
        [undefined, standard],
        [String(most + 1), most],
      ] as const) {
        mockRequest.query = limit ? { limit } : {};
        await feedController[handler](mockRequest as Request, mockResponse as Response);
        expect(mockFeedService[service].mock.calls.at(-1)?.at(-1)).toMatchObject({
          limit: expected,
        });
      }
    });
  });

  describe("listBookmarksHandler", () => {
    it("should list bookmarks successfully", async () => {
      const page = { bookmarks: [], total: 0, limit: 50, offset: 0 };
      mockRequest.query = {};
      mockFeedService.listBookmarks.mockResolvedValue(page);

      await feedController.listBookmarksHandler(mockRequest as Request, mockResponse as Response);

      expect(mockFeedService.listBookmarks).toHaveBeenCalledWith(userId, { limit: 50, offset: 0 });
      expect(mockResponse.json).toHaveBeenCalledWith(page);
    });

    it("should return 401 when not authenticated", async () => {
      mockRequest.user = undefined;

      await expect(
        feedController.listBookmarksHandler(mockRequest as Request, mockResponse as Response),
      ).rejects.toThrow(HttpError);
    });
  });

  describe("listBlocksHandler", () => {
    it("lists the athlete's own blocks, at most one full page", async () => {
      const page = { blocked: [], total: 0, limit: 100, offset: 5 };
      mockRequest.query = { limit: "5000", offset: "5" };
      mockFeedService.listBlockedUsers.mockResolvedValue(page);

      await feedController.listBlocksHandler(mockRequest as Request, mockResponse as Response);

      expect(mockFeedService.listBlockedUsers).toHaveBeenCalledWith(userId, {
        limit: 100,
        offset: 5,
      });
      expect(mockResponse.json).toHaveBeenCalledWith(page);
    });
  });

  describe("listCommentsHandler", () => {
    it("should list comments successfully", async () => {
      const mockComments = [{ id: "comment-1" }, { id: "comment-2" }];
      mockRequest.params = { feedItemId };
      mockRequest.query = { limit: "50", offset: "0" };
      mockFeedService.listComments.mockResolvedValue(mockComments);

      await feedController.listCommentsHandler(mockRequest as Request, mockResponse as Response);

      expect(mockFeedService.listComments).toHaveBeenCalledWith(feedItemId, {
        limit: 50,
        offset: 0,
        viewerId: userId,
      });
      expect(mockResponse.json).toHaveBeenCalledWith({ comments: mockComments });
    });

    it("should return 401 when not authenticated", async () => {
      mockRequest.user = undefined;
      mockRequest.params = { feedItemId };

      await expect(
        feedController.listCommentsHandler(mockRequest as Request, mockResponse as Response),
      ).rejects.toThrow(HttpError);
    });
  });

  describe("createCommentHandler", () => {
    it("should create comment successfully", async () => {
      const commentBody = "This is a comment";
      mockRequest.params = { feedItemId };
      mockRequest.body = { body: commentBody };
      mockRequest.method = "POST";
      const mockComment = { id: "comment-1", body: commentBody };
      mockFeedService.createComment.mockResolvedValue(mockComment);

      await feedController.createCommentHandler(mockRequest as Request, mockResponse as Response);

      expect(mockFeedService.createComment).toHaveBeenCalledWith(userId, feedItemId, commentBody);
      expect(mockResponse.status).toHaveBeenCalledWith(201);
      expect(mockResponse.json).toHaveBeenCalledWith(mockComment);
    });

    it("should handle comment body as number", async () => {
      mockRequest.params = { feedItemId };
      mockRequest.body = { body: 123 };
      mockRequest.method = "POST";
      const mockComment = { id: "comment-1", body: "123" };
      mockFeedService.createComment.mockResolvedValue(mockComment);

      await feedController.createCommentHandler(mockRequest as Request, mockResponse as Response);

      expect(mockFeedService.createComment).toHaveBeenCalledWith(userId, feedItemId, "123");
    });

    it("should return 401 when not authenticated", async () => {
      mockRequest.user = undefined;
      mockRequest.params = { feedItemId };

      await expect(
        feedController.createCommentHandler(mockRequest as Request, mockResponse as Response),
      ).rejects.toThrow(HttpError);
    });
  });

  describe("deleteCommentHandler", () => {
    const commentId = "comment-123";

    it("should delete comment successfully", async () => {
      mockRequest.params = { commentId };
      mockRequest.method = "DELETE";
      const mockResult = { deleted: true };
      mockFeedService.deleteComment.mockResolvedValue(mockResult);

      await feedController.deleteCommentHandler(mockRequest as Request, mockResponse as Response);

      expect(mockFeedService.deleteComment).toHaveBeenCalledWith(userId, commentId);
      expect(mockResponse.json).toHaveBeenCalledWith(mockResult);
    });

    it("should return 401 when not authenticated", async () => {
      mockRequest.user = undefined;
      mockRequest.params = { commentId };

      await expect(
        feedController.deleteCommentHandler(mockRequest as Request, mockResponse as Response),
      ).rejects.toThrow(HttpError);
    });
  });

  describe("blockUserHandler", () => {
    const alias = "testuser";

    it("should block user successfully", async () => {
      mockRequest.params = { alias };
      mockRequest.method = "POST";
      const mockResult = { blocked: true };
      mockFeedService.blockUserByAlias.mockResolvedValue(mockResult);

      await feedController.blockUserHandler(mockRequest as Request, mockResponse as Response);

      expect(mockFeedService.blockUserByAlias).toHaveBeenCalledWith(userId, alias);
      expect(mockResponse.json).toHaveBeenCalledWith(mockResult);
    });

    it("should return 401 when not authenticated", async () => {
      mockRequest.user = undefined;
      mockRequest.params = { alias };

      await expect(
        feedController.blockUserHandler(mockRequest as Request, mockResponse as Response),
      ).rejects.toThrow(HttpError);
    });
  });

  describe("unblockUserHandler", () => {
    const alias = "testuser";

    it("should unblock user successfully", async () => {
      mockRequest.params = { alias };
      mockRequest.method = "DELETE";
      const mockResult = { unblocked: true };
      mockFeedService.unblockUserByAlias.mockResolvedValue(mockResult);

      await feedController.unblockUserHandler(mockRequest as Request, mockResponse as Response);

      expect(mockFeedService.unblockUserByAlias).toHaveBeenCalledWith(userId, alias);
      expect(mockResponse.json).toHaveBeenCalledWith(mockResult);
    });

    it("should return 401 when not authenticated", async () => {
      mockRequest.user = undefined;
      mockRequest.params = { alias };

      await expect(
        feedController.unblockUserHandler(mockRequest as Request, mockResponse as Response),
      ).rejects.toThrow(HttpError);
    });
  });

  describe("reportFeedItemHandler", () => {
    it("should report feed item successfully", async () => {
      mockRequest.params = { feedItemId };
      mockRequest.body = { reason: "spam", details: "This is spam" };
      mockRequest.method = "POST";
      const mockResult = { reported: true };
      mockFeedService.reportFeedItem.mockResolvedValue(mockResult);

      await feedController.reportFeedItemHandler(mockRequest as Request, mockResponse as Response);

      expect(mockFeedService.reportFeedItem).toHaveBeenCalledWith(
        userId,
        feedItemId,
        "spam",
        "This is spam",
      );
      expect(mockResponse.status).toHaveBeenCalledWith(201);
      expect(mockResponse.json).toHaveBeenCalledWith(mockResult);
    });

    it("should return 401 when not authenticated", async () => {
      mockRequest.user = undefined;
      mockRequest.params = { feedItemId };

      await expect(
        feedController.reportFeedItemHandler(mockRequest as Request, mockResponse as Response),
      ).rejects.toThrow(HttpError);
    });
  });

  describe("reportCommentHandler", () => {
    const commentId = "comment-123";

    it("should report comment successfully", async () => {
      mockRequest.params = { commentId };
      mockRequest.body = { reason: "harassment" };
      mockRequest.method = "POST";
      const mockResult = { reported: true };
      mockFeedService.reportComment.mockResolvedValue(mockResult);

      await feedController.reportCommentHandler(mockRequest as Request, mockResponse as Response);

      expect(mockFeedService.reportComment).toHaveBeenCalledWith(
        userId,
        commentId,
        "harassment",
        undefined,
      );
      expect(mockResponse.status).toHaveBeenCalledWith(201);
      expect(mockResponse.json).toHaveBeenCalledWith(mockResult);
    });

    it("should return 401 when not authenticated", async () => {
      mockRequest.user = undefined;
      mockRequest.params = { commentId };

      await expect(
        feedController.reportCommentHandler(mockRequest as Request, mockResponse as Response),
      ).rejects.toThrow(HttpError);
    });
  });

  describe("getBillboardHandler (ADR-053)", () => {
    const emptyBoard = {
      period: { start: "2026-12-01T00:00:00.000Z", end: "2027-01-01T00:00:00.000Z" },
      performances: [],
      athleteOfMonth: null,
    };

    it("returns the viewer's Billboard with the default number of performances", async () => {
      mockFeedService.getBillboard.mockResolvedValue(emptyBoard);

      await feedController.getBillboardHandler(mockRequest as Request, mockResponse as Response);

      expect(mockFeedService.getBillboard).toHaveBeenCalledWith(userId, {
        limit: FEED_BILLBOARD_DEFAULT_LIMIT,
      });
      expect(mockResponse.json).toHaveBeenCalledWith(emptyBoard);
    });

    it("caps the requested number of performances", async () => {
      mockRequest.query = { limit: String(FEED_BILLBOARD_MAX_LIMIT + 1) };
      mockFeedService.getBillboard.mockResolvedValue(emptyBoard);

      await feedController.getBillboardHandler(mockRequest as Request, mockResponse as Response);

      expect(mockFeedService.getBillboard).toHaveBeenCalledWith(userId, {
        limit: FEED_BILLBOARD_MAX_LIMIT,
      });
    });

    it("requires a signed-in viewer", async () => {
      mockRequest.user = undefined;

      await expect(
        feedController.getBillboardHandler(mockRequest as Request, mockResponse as Response),
      ).rejects.toThrow(HttpError);
    });
  });

  describe("getLeaderboardHandler", () => {
    it("should get leaderboard successfully with default scope and period", async () => {
      const entry = {
        rank: 1,
        user: { id: userId, username: "testuser", displayName: "Test User" },
        points: 1000,
        badges: 5,
      };
      const mockLeaderboard = { leaderboard: [entry], viewer: entry };

      mockFeedService.getLeaderboard.mockResolvedValue(mockLeaderboard);

      await feedController.getLeaderboardHandler(mockRequest as Request, mockResponse as Response);

      expect(mockFeedService.getLeaderboard).toHaveBeenCalledWith(userId, {
        scope: "global",
        period: "week",
        limit: 25,
      });
      expect(mockResponse.json).toHaveBeenCalledWith({
        ...mockLeaderboard,
        scope: "global",
        period: "week",
      });
    });

    it("should get leaderboard with friends scope", async () => {
      const mockLeaderboard = { leaderboard: [], viewer: null };
      mockRequest.query = { scope: "friends" };
      mockFeedService.getLeaderboard.mockResolvedValue(mockLeaderboard);

      await feedController.getLeaderboardHandler(mockRequest as Request, mockResponse as Response);

      expect(mockFeedService.getLeaderboard).toHaveBeenCalledWith(userId, {
        scope: "friends",
        period: "week",
        limit: 25,
      });
    });

    it("should get leaderboard with month period", async () => {
      const mockLeaderboard = { leaderboard: [], viewer: null };
      mockRequest.query = { period: "month" };
      mockFeedService.getLeaderboard.mockResolvedValue(mockLeaderboard);

      await feedController.getLeaderboardHandler(mockRequest as Request, mockResponse as Response);

      expect(mockFeedService.getLeaderboard).toHaveBeenCalledWith(userId, {
        scope: "global",
        period: "month",
        limit: 25,
      });
    });

    it("should return 401 when not authenticated", async () => {
      mockRequest.user = undefined;

      await expect(
        feedController.getLeaderboardHandler(mockRequest as Request, mockResponse as Response),
      ).rejects.toThrow(HttpError);
    });
  });

  describe("cloneSessionFromFeedHandler", () => {
    const sessionId = "session-123";

    it("should clone session successfully", async () => {
      mockRequest.params = { sessionId };
      mockRequest.body = { title: "Cloned Session" };
      mockRequest.method = "POST";
      const mockCloned = { id: "cloned-123", title: "Cloned Session" };
      mockFeedService.cloneSessionFromFeed.mockResolvedValue(mockCloned);

      await feedController.cloneSessionFromFeedHandler(
        mockRequest as Request,
        mockResponse as Response,
      );

      expect(mockFeedService.cloneSessionFromFeed).toHaveBeenCalledWith(userId, sessionId, {
        title: "Cloned Session",
      });
      expect(mockResponse.status).toHaveBeenCalledWith(201);
      expect(mockResponse.json).toHaveBeenCalledWith(mockCloned);
    });

    it("should return 401 when not authenticated", async () => {
      mockRequest.user = undefined;
      mockRequest.params = { sessionId };

      await expect(
        feedController.cloneSessionFromFeedHandler(
          mockRequest as Request,
          mockResponse as Response,
        ),
      ).rejects.toThrow(HttpError);
    });
  });

  describe("followUserHandler", () => {
    const alias = "testuser";

    it("should follow user successfully", async () => {
      mockRequest.params = { alias };
      mockRequest.method = "POST";
      const mockResult = { followingId: "following-123" };
      mockFeedService.followUserByAlias.mockResolvedValue(mockResult);

      await feedController.followUserHandler(mockRequest as Request, mockResponse as Response);

      expect(mockFeedService.followUserByAlias).toHaveBeenCalledWith(userId, alias);
      expect(mockResponse.status).toHaveBeenCalledWith(200);
      expect(mockResponse.json).toHaveBeenCalledWith({ followingId: mockResult.followingId });
    });

    it("should return 401 when not authenticated", async () => {
      mockRequest.user = undefined;
      mockRequest.params = { alias };

      await expect(
        feedController.followUserHandler(mockRequest as Request, mockResponse as Response),
      ).rejects.toThrow(HttpError);
    });
  });

  describe("unfollowUserHandler", () => {
    const alias = "testuser";

    it("should unfollow user successfully", async () => {
      mockRequest.params = { alias };
      mockRequest.method = "DELETE";
      const mockResult = { unfollowedId: "following-123" };
      mockFeedService.unfollowUserByAlias.mockResolvedValue(mockResult);

      await feedController.unfollowUserHandler(mockRequest as Request, mockResponse as Response);

      expect(mockFeedService.unfollowUserByAlias).toHaveBeenCalledWith(userId, alias);
      expect(mockResponse.status).toHaveBeenCalledWith(200);
      expect(mockResponse.json).toHaveBeenCalledWith({ unfollowedId: mockResult.unfollowedId });
    });

    it("should return 401 when not authenticated", async () => {
      mockRequest.user = undefined;
      mockRequest.params = { alias };

      await expect(
        feedController.unfollowUserHandler(mockRequest as Request, mockResponse as Response),
      ).rejects.toThrow(HttpError);
    });
  });

  describe.each([
    ["followers", "listFollowersHandler"],
    ["following", "listFollowingHandler"],
  ] as const)("%s list", (direction, handler) => {
    it("returns one page and caps its size", async () => {
      const users = [{ id: "athlete-1" }] as never;
      mockRequest.params = { alias: "testuser" };
      mockRequest.query = { limit: "500", offset: "20" };
      mockFeedService.listUserFollows.mockResolvedValue({
        users,
        total: 21,
        limit: 100,
        offset: 20,
      });

      await feedController[handler](mockRequest as Request, mockResponse as Response);

      expect(mockFeedService.listUserFollows).toHaveBeenCalledWith(userId, "testuser", direction, {
        limit: 100,
        offset: 20,
      });
      expect(mockResponse.json).toHaveBeenCalledWith({
        [direction]: users,
        total: 21,
        limit: 100,
        offset: 20,
      });
    });

    it("requires sign-in", async () => {
      mockRequest.user = undefined;
      mockRequest.params = { alias: "testuser" };

      await expect(
        feedController[handler](mockRequest as Request, mockResponse as Response),
      ).rejects.toMatchObject({ status: 401 });
    });
  });
});
