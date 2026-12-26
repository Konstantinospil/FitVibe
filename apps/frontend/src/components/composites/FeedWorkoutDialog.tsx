import type React from "react";
import { useId, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Button, TextareaControl } from "@fitvibe/ui";
import { Play } from "lucide-react";
import { FeedComments } from "./FeedComments";
import { FollowButton } from "./FollowButton";
import { FormActions, FormFeedback, FormStack } from "./FormStack";
import { Modal } from "./Modal";
import { NodButton } from "./NodButton";
import { PlannedStartField } from "./PlannedStartField";
import { TRAINING_DATA_CONFIG } from "../../config/trainingSurfaces";
import { useStartSession } from "../../lib/execution/useStartSession";
import { FEED_QUERY_KEY } from "../../lib/feed/feedQuery";
import { plannedStartFromInput } from "../../lib/sessions/plannedStart";
import {
  bookmarkSession,
  cloneSessionFromFeed,
  reportFeedItem,
  unbookmarkSession,
  type SharedWorkout,
} from "../../services/api";

export interface FeedWorkoutDialogProps {
  item: SharedWorkout;
  /** The signed-in athlete: no bookmark or report on their own workouts. */
  viewerId?: string;
  onClose: () => void;
  /** Called with the new session's id once the copy is in the athlete's plan. */
  onCopied: (copyId: string) => void | Promise<void>;
}

/**
 * A workout from Home's feed (MVP step 5, US-3.3–3.7): nod the athlete's
 * performance (ADR-053), do it now, copy it into one's own plan at a chosen start,
 * bookmark it, read and write comments, or report it.
 */
export const FeedWorkoutDialog: React.FC<FeedWorkoutDialogProps> = ({
  item,
  viewerId,
  onClose,
  onCopied,
}) => {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const reasonId = useId();
  const ownWorkout = item.user.id === viewerId;
  const sessionId = item.session.id;
  const { feedItemId } = item;

  const [start, setStart] = useState("");
  const plannedAt = plannedStartFromInput(start);
  const [saved, setSaved] = useState(Boolean(item.isBookmarked));
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState("");
  const trimmedReason = reason.trim();

  const copy = useMutation({
    mutationFn: (at: string) => cloneSessionFromFeed(sessionId, at),
    onSuccess: (created) => onCopied(created.id),
  });

  // Doing it now is a copy planned for this moment, then started (ADR-069).
  const startNow = useStartSession(async () => (await cloneSessionFromFeed(sessionId)).id);
  const copying = copy.isPending || startNow.isPending;

  const bookmark = useMutation({
    mutationFn: (next: boolean) =>
      next ? bookmarkSession(sessionId) : unbookmarkSession(sessionId),
    onSuccess: async (_result, next) => {
      setSaved(next);
      await queryClient.invalidateQueries({ queryKey: FEED_QUERY_KEY });
    },
  });

  const report = useMutation({
    mutationFn: async (text: string) => {
      if (feedItemId) {
        await reportFeedItem(feedItemId, { reason: text });
      }
    },
  });

  const name = item.user.displayName || item.user.username;
  const published = item.publishedAt ?? item.createdAt;

  return (
    <Modal
      open
      width="md"
      title={item.session.title || t("homeSurface.session.workout")}
      description={t("feedWorkout.sharedOn", {
        name,
        date: new Intl.DateTimeFormat(i18n.language, {
          dateStyle: "medium",
          timeStyle: "short",
        }).format(new Date(published)),
      })}
      onClose={onClose}
    >
      <FormStack as="div">
        {item.session.notes ? <p>{item.session.notes}</p> : null}

        {sessionId ? (
          <FormStack
            onSubmit={(event) => {
              event.preventDefault();
              if (plannedAt) {
                copy.mutate(plannedAt);
              }
            }}
          >
            <p className="typography-supporting text-secondary">
              {t("feedWorkout.copy.description")}
            </p>
            <PlannedStartField
              label={t("feedWorkout.copy.start")}
              value={start}
              onChange={setStart}
            />
            <FormActions>
              <Button
                type="button"
                leadingIcon={<Play />}
                disabled={copying}
                isLoading={startNow.isPending}
                onClick={() => startNow.mutate()}
              >
                {t("librarySurface.workouts.actions.start")}
              </Button>
              <Button
                type="submit"
                variant="secondary"
                disabled={plannedAt === null || copying}
                isLoading={copy.isPending}
              >
                {t("feedWorkout.copy.confirm")}
              </Button>
              {feedItemId ? <NodButton item={{ ...item, feedItemId }} viewerId={viewerId} /> : null}
              {!ownWorkout ? (
                <Button
                  type="button"
                  variant="secondary"
                  aria-pressed={saved}
                  disabled={bookmark.isPending}
                  onClick={() => bookmark.mutate(!saved)}
                >
                  {saved ? t("feedWorkout.actions.unbookmark") : t("feedWorkout.actions.bookmark")}
                </Button>
              ) : null}
              {!ownWorkout && feedItemId ? (
                <Button
                  type="button"
                  variant="ghost"
                  aria-expanded={reporting}
                  onClick={() => setReporting((open) => !open)}
                >
                  {t("feedWorkout.actions.report")}
                </Button>
              ) : null}
            </FormActions>
            {copy.isError || startNow.isError ? (
              <FormFeedback tone="danger">{t("feedWorkout.copy.error")}</FormFeedback>
            ) : null}
            {bookmark.isError ? (
              <FormFeedback tone="danger">{t("feedWorkout.bookmarkError")}</FormFeedback>
            ) : null}
          </FormStack>
        ) : null}

        {!ownWorkout ? (
          <FollowButton
            username={item.user.username}
            name={name}
            following={Boolean(item.isFollowing)}
          />
        ) : null}

        {reporting ? (
          <section aria-label={t("feedWorkout.report.title")}>
            {report.isSuccess ? (
              <FormFeedback tone="success">{t("feedWorkout.report.sent")}</FormFeedback>
            ) : (
              <FormStack
                onSubmit={(event) => {
                  event.preventDefault();
                  if (trimmedReason !== "") {
                    report.mutate(trimmedReason);
                  }
                }}
              >
                <p className="typography-supporting text-secondary">
                  {t("feedWorkout.report.description")}
                </p>
                <label className="form-label" htmlFor={reasonId}>
                  <span className="form-label-text">{t("feedWorkout.report.reason")}</span>
                </label>
                <TextareaControl
                  id={reasonId}
                  value={reason}
                  maxLength={TRAINING_DATA_CONFIG.feedReportReasonMaxLength}
                  onChange={(event) => setReason(event.target.value)}
                />
                <FormActions>
                  <Button
                    type="submit"
                    variant="danger"
                    disabled={trimmedReason === "" || report.isPending}
                    isLoading={report.isPending}
                  >
                    {t("feedWorkout.report.confirm")}
                  </Button>
                </FormActions>
                {report.isError ? (
                  <FormFeedback tone="danger">{t("feedWorkout.report.error")}</FormFeedback>
                ) : null}
              </FormStack>
            )}
          </section>
        ) : null}

        {feedItemId ? (
          <FeedComments
            feedItemId={feedItemId}
            viewerId={viewerId}
            viewerOwnsWorkout={ownWorkout}
          />
        ) : (
          <p className="typography-supporting text-secondary">{t("feedWorkout.noLongerShared")}</p>
        )}
      </FormStack>
    </Modal>
  );
};
