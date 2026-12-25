import { env } from "../../config/env.js";
import { logger } from "../../config/logger.js";
import { queueService } from "../../jobs/services/queue.factory.js";
import {
  generateFastReminderEmailHtml,
  generateFastReminderEmailText,
  getEmailTranslations,
} from "../../services/i18n.service.js";
import { mailerService } from "../../services/mailer.service.js";
import { findUserById } from "../auth/auth.repository.js";
import { isAdultAccount } from "../users/users.age-policy.js";
import { claimReminder, releaseReminder, type FastRow } from "./fasts.repository.js";
import { FAST_REMINDER_HOURS } from "./fasts.schemas.js";

export const FAST_REMINDER_JOB = "fasting.reminder.dispatch";

const REMINDER_DELAY_MS = FAST_REMINDER_HOURS * 60 * 60 * 1000;

export type FastReminderOutcome = "sent" | "not_due" | "no_recipient";

/** When a fast gets its reminder. */
export const remindAt = (startedAt: Date) => new Date(startedAt.getTime() + REMINDER_DELAY_MS);

/**
 * Queues the reminder for a running fast. A fast that is already older than
 * that gets none: the athlete is in the app and sees the note there. A queue
 * that is down must not keep the athlete from recording the fast.
 */
export async function scheduleFastReminder(fast: FastRow, now: Date = new Date()): Promise<void> {
  const delayMs = remindAt(fast.started_at).getTime() - now.getTime();
  if (fast.ended_at || fast.reminder_sent_at || delayMs <= 0) {
    return;
  }
  try {
    await queueService.enqueue({ name: FAST_REMINDER_JOB, payload: { fastId: fast.id }, delayMs });
  } catch (error) {
    logger.error({ err: error, fastId: fast.id }, "[fasts] Could not queue the reminder");
  }
}

/**
 * Background half: sends the one reminder if it is still due. Jobs of a fast
 * that was ended, deleted, moved or reminded in the meantime do nothing.
 */
export async function dispatchFastReminder(
  payload: Record<string, unknown>,
  now: Date = new Date(),
): Promise<FastReminderOutcome> {
  if (typeof payload.fastId !== "string") {
    throw new Error("Invalid fast reminder payload");
  }
  const fast = await claimReminder(
    payload.fastId,
    new Date(now.getTime() - REMINDER_DELAY_MS),
    now,
  );
  if (!fast) {
    return "not_due";
  }
  try {
    const user = await findUserById(fast.user_id);
    if (!user?.primary_email || user.status !== "active" || !(await isAdultAccount(user.id, now))) {
      return "no_recipient";
    }
    const url = `${env.frontendUrl}/journal`;
    const { preferred_lang: lang } = user;
    await mailerService.send({
      to: user.primary_email,
      subject: getEmailTranslations(lang).fastReminder.subject,
      html: generateFastReminderEmailHtml(url, FAST_REMINDER_HOURS, lang),
      text: generateFastReminderEmailText(url, FAST_REMINDER_HOURS, lang),
    });
    return "sent";
  } catch (error) {
    await releaseReminder(fast.id);
    throw error;
  }
}
