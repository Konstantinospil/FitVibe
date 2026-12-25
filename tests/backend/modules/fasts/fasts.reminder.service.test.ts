import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { queueService } from "../../../../apps/backend/src/jobs/services/queue.factory.js";
import { findUserById } from "../../../../apps/backend/src/modules/auth/auth.repository.js";
import * as repo from "../../../../apps/backend/src/modules/fasts/fasts.repository.js";
import {
  dispatchFastReminder,
  FAST_REMINDER_JOB,
  scheduleFastReminder,
} from "../../../../apps/backend/src/modules/fasts/fasts.reminder.service.js";
import { isAdultAccount } from "../../../../apps/backend/src/modules/users/users.age-policy.js";
import { mailerService } from "../../../../apps/backend/src/services/mailer.service.js";

jest.mock("../../../../apps/backend/src/modules/fasts/fasts.repository.js");
jest.mock("../../../../apps/backend/src/modules/auth/auth.repository.js");
jest.mock("../../../../apps/backend/src/modules/users/users.age-policy.js");
jest.mock("../../../../apps/backend/src/jobs/services/queue.factory.js", () => ({
  queueService: { enqueue: jest.fn() },
}));
jest.mock("../../../../apps/backend/src/services/mailer.service.js", () => ({
  mailerService: { send: jest.fn() },
}));

const HOUR_MS = 3_600_000;
const NOW = new Date("2026-12-24T12:00:00.000Z");
const fast = (hoursAgo: number, overrides: Partial<repo.FastRow> = {}): repo.FastRow => ({
  id: "fast-1",
  user_id: "user-1",
  started_at: new Date(NOW.getTime() - hoursAgo * HOUR_MS),
  ended_at: null,
  reminder_sent_at: null,
  ...overrides,
});
const user = (overrides: object = {}) =>
  ({
    id: "user-1",
    primary_email: "ana@example.com",
    status: "active",
    preferred_lang: "de",
    ...overrides,
  }) as unknown as Awaited<ReturnType<typeof findUserById>>;

describe("fast reminder (US-25.3-AC03)", () => {
  const enqueue = jest.mocked(queueService.enqueue);
  const send = jest.mocked(mailerService.send);

  describe("scheduling", () => {
    it("waits for the time that is left of 24 hours", async () => {
      await scheduleFastReminder(fast(4), NOW);
      expect(enqueue).toHaveBeenCalledWith({
        name: FAST_REMINDER_JOB,
        payload: { fastId: "fast-1" },
        delayMs: 20 * HOUR_MS,
      });
    });

    it.each([
      ["that is already older", fast(24)],
      ["that has ended", fast(4, { ended_at: NOW })],
      ["that was reminded", fast(4, { reminder_sent_at: NOW })],
    ])("queues nothing for a fast %s", async (_case, row) => {
      await scheduleFastReminder(row, NOW);
      expect(enqueue).not.toHaveBeenCalled();
    });

    it("lets the athlete record the fast while the queue is down", async () => {
      enqueue.mockRejectedValueOnce(new Error("redis is down"));
      await expect(scheduleFastReminder(fast(4), NOW)).resolves.toBeUndefined();
    });
  });

  describe("sending", () => {
    const dispatch = () => dispatchFastReminder({ fastId: "fast-1" }, NOW);

    beforeEach(() => {
      jest.mocked(repo.claimReminder).mockResolvedValue(fast(24));
      jest.mocked(findUserById).mockResolvedValue(user());
      jest.mocked(isAdultAccount).mockResolvedValue(true);
    });

    it("sends one email in the athlete's language, without fasting in the subject", async () => {
      expect(await dispatch()).toBe("sent");
      expect(repo.claimReminder).toHaveBeenCalledWith("fast-1", fast(24).started_at, NOW);
      const [mail] = send.mock.calls[0];
      expect(mail.to).toBe("ana@example.com");
      expect(mail.subject).not.toMatch(/fast/i);
      expect(mail.text).toMatch(/24 Stunden/);
      expect(mail.text).toContain("/journal");
      expect(mail.html).toContain("/journal");
    });

    it("does nothing for a fast that was ended, moved or reminded meanwhile", async () => {
      jest.mocked(repo.claimReminder).mockResolvedValue(undefined);
      expect(await dispatch()).toBe("not_due");
      expect(send).not.toHaveBeenCalled();
    });

    it.each([
      ["without an address", { primary_email: null }],
      ["that is suspended", { status: "suspended" }],
    ])("sends nothing to an account %s", async (_case, overrides) => {
      jest.mocked(findUserById).mockResolvedValue(user(overrides));
      expect(await dispatch()).toBe("no_recipient");
      expect(send).not.toHaveBeenCalled();
    });

    it("sends nothing to an account that is no longer an adult's", async () => {
      jest.mocked(isAdultAccount).mockResolvedValue(false);
      expect(await dispatch()).toBe("no_recipient");
      expect(send).not.toHaveBeenCalled();
    });

    it("can be tried again after a failed send", async () => {
      send.mockRejectedValueOnce(new Error("smtp is down"));
      await expect(dispatch()).rejects.toThrow("smtp is down");
      expect(repo.releaseReminder).toHaveBeenCalledWith("fast-1");
    });

    it("refuses a job without a fast", async () => {
      await expect(dispatchFastReminder({}, NOW)).rejects.toThrow("Invalid fast reminder payload");
    });
  });
});
