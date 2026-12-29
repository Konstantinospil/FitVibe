import type { Knex } from "knex";
import * as publication from "../../../../apps/backend/src/modules/feed/feed.publication.service.js";
import * as repo from "../../../../apps/backend/src/modules/feed/feed.publication.repository.js";
import * as shareLinks from "../../../../apps/backend/src/modules/share-links/share-links.repository.js";
import * as audit from "../../../../apps/backend/src/modules/common/audit.util.js";
import * as profileRepository from "../../../../apps/backend/src/modules/users/users.profile.repository.js";
import { ADULT_TEST_DATE_OF_BIRTH } from "../../test-helpers/age.js";

jest.mock("../../../../apps/backend/src/modules/feed/feed.publication.repository.js");
jest.mock("../../../../apps/backend/src/modules/share-links/share-links.repository.js");
jest.mock("../../../../apps/backend/src/modules/common/audit.util.js");

const mockRepo = jest.mocked(repo);
const mockShareLinks = jest.mocked(shareLinks);
const mockAudit = jest.mocked(audit);
const mockDateOfBirth = jest.spyOn(profileRepository, "getDateOfBirth");

const trx = {} as Knex.Transaction;

describe("feed.publication.service", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("audits only the atomic creation of a session feed item", async () => {
    mockRepo.insertSessionFeedItemAtomic.mockResolvedValue({
      row: {
        id: "feed-1",
        owner_id: "user-1",
        session_id: "session-1",
        visibility: "followers",
        published_at: "2026-09-21T00:00:00.000Z",
      },
      created: true,
    });

    const result = await publication.ensureSessionPublished("user-1", "session-1", "followers");

    expect(result).toEqual({ feedItemId: "feed-1", created: true });
    expect(mockRepo.insertSessionFeedItemAtomic).toHaveBeenCalledWith({
      ownerId: "user-1",
      sessionId: "session-1",
      visibility: "followers",
    });
    expect(mockAudit.insertAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        actorUserId: "user-1",
        action: "feed.publish",
        entityId: "feed-1",
      }),
    );
  });

  it("does not duplicate the publish audit when the atomic insert reuses an existing row", async () => {
    mockRepo.insertSessionFeedItemAtomic.mockResolvedValue({
      row: {
        id: "feed-existing",
        owner_id: "user-1",
        session_id: "session-1",
        visibility: "public",
        published_at: "2026-09-21T00:00:00.000Z",
      },
      created: false,
    });

    await publication.ensureSessionPublished("user-1", "session-1", "public");

    expect(mockAudit.insertAudit).not.toHaveBeenCalled();
  });

  describe("reconcileSessionPublication (FR-017, ADR-056)", () => {
    const feedRow = {
      row: {
        id: "feed-1",
        owner_id: "user-1",
        session_id: "session-1",
        visibility: "public",
        published_at: "2026-12-06T10:00:00.000Z",
      },
      created: true,
    };

    it("publishes a completed public session of an adult", async () => {
      mockDateOfBirth.mockResolvedValueOnce(ADULT_TEST_DATE_OF_BIRTH);
      mockRepo.insertSessionFeedItemAtomic.mockResolvedValue(feedRow);

      const published = await publication.reconcileSessionPublication(
        "user-1",
        "session-1",
        "completed",
        "public",
        trx,
      );

      expect(published).toBe("feed-1");
      expect(mockDateOfBirth).toHaveBeenCalledWith("user-1", trx);
      expect(mockRepo.insertSessionFeedItemAtomic).toHaveBeenCalledWith(
        { ownerId: "user-1", sessionId: "session-1", visibility: "public" },
        trx,
      );
      // The transaction can still fail, so the caller audits it after the commit.
      expect(mockAudit.insertAudit).not.toHaveBeenCalled();
    });

    it("neither publishes nor retires a restricted account's shared session", async () => {
      mockDateOfBirth.mockResolvedValueOnce(null);

      await publication.reconcileSessionPublication(
        "user-1",
        "session-1",
        "completed",
        "public",
        trx,
      );

      expect(mockRepo.insertSessionFeedItemAtomic).not.toHaveBeenCalled();
      expect(mockRepo.retireSessionFeedItem).not.toHaveBeenCalled();
    });

    it("retires a session that is no longer shared without reading the date of birth", async () => {
      await publication.reconcileSessionPublication(
        "user-1",
        "session-1",
        "completed",
        "private",
        trx,
      );

      expect(mockRepo.retireSessionFeedItem).toHaveBeenCalledWith("session-1", trx);
      expect(mockDateOfBirth).not.toHaveBeenCalled();
    });

    it.each([
      ["completed", "private", true],
      ["canceled", "public", true],
      ["completed", "link", false],
      ["in_progress", "link", false],
    ])(
      "for a %s %s session, ends its share link: %s (ADR-071)",
      async (status, visibility, ends) => {
        await publication.reconcileSessionPublication(
          "user-1",
          "session-1",
          status,
          visibility,
          trx,
        );

        expect(mockShareLinks.revokeSessionLink).toHaveBeenCalledTimes(ends ? 1 : 0);
      },
    );
  });
});
