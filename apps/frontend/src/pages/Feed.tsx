import type React from "react";
import { useEffect, useId, useState } from "react";
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { Button, InputControl, TextareaControl } from "@fitvibe/ui";
import HomeFeedCard from "../components/composites/HomeFeedCard";
import { Modal } from "../components/composites/Modal";
import OptionSwitch from "../components/composites/OptionSwitch";
import { FormActions, FormFeedback, FormStack } from "../components/composites/FormStack";
import { RetryErrorPanel, StatusPanel } from "../components/composites/StatusPanel";
import { FeedComments } from "../components/composites/FeedComments";
import { TRAINING_DATA_CONFIG } from "../config/trainingSurfaces";
import { useCurrentUserId } from "../lib/auth/useCurrentUserId";
import { FEED_QUERY_KEY } from "../lib/feed/feedQuery";
import { FEED_SCOPES, feedPagesQuery, type FeedScope } from "../lib/feed/feedPages";
import { plannedStartFromInput } from "../lib/sessions/plannedStart";
import { CALENDAR_QUERY_KEY } from "../lib/scheduling/calendarQuery";
import {
  bookmarkSession,
  cloneSessionFromFeed,
  reportFeedItem,
  unbookmarkSession,
  type FeedItem,
} from "../services/api";
import { logger } from "../utils/logger";

/**
 * The Feed (MVP step 5, Share and clone): workouts athletes have shared, with
 * copying into one's own plan, bookmarks, comments and reporting (US-3.3–3.7).
 * Nods (issue 361) come separately, on the workout itself.
 */
const Feed: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const viewerId = useCurrentUserId();
  const [scope, setScope] = useState<FeedScope>("public");
  const [openComments, setOpenComments] = useState<string | null>(null);
  const [copying, setCopying] = useState<FeedItem | null>(null);
  const [reporting, setReporting] = useState<FeedItem | null>(null);

  const feed = useInfiniteQuery(feedPagesQuery(scope));

  useEffect(() => {
    if (feed.error) {
      logger.apiError("Failed to load the feed", feed.error, "/api/v1/feed", "GET");
    }
  }, [feed.error]);

  const bookmark = useMutation({
    mutationFn: ({ sessionId, saved }: { sessionId: string; saved: boolean }) =>
      saved ? unbookmarkSession(sessionId) : bookmarkSession(sessionId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: FEED_QUERY_KEY }),
  });

  const items = feed.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <main
      className="training-page feed-surface"
      aria-labelledby="feed-title"
      data-app-surface="feed"
    >
      <h1 id="feed-title">{t("feedSurface.title")}</h1>
      <p className="text-secondary">{t("feedSurface.intro")}</p>

      <OptionSwitch
        options={FEED_SCOPES}
        value={scope}
        onChange={(next) => {
          setScope(next);
          setOpenComments(null);
        }}
        label={t("feedSurface.scope.label")}
        optionLabel={(option) => t(`feedSurface.scope.${option}`)}
      />

      {feed.isError ? (
        <RetryErrorPanel
          message={t("feedSurface.loadError")}
          retryLabel={t("actions.retry")}
          onRetry={() => void feed.refetch()}
          isRetrying={feed.isFetching}
        />
      ) : feed.isLoading ? (
        <StatusPanel kind="loading">{t("feedSurface.loading")}</StatusPanel>
      ) : items.length === 0 ? (
        <p className="training-empty">{t(`feedSurface.empty.${scope}`)}</p>
      ) : (
        <ul className="stack-list" aria-live="polite">
          {items.map((item) => {
            const ownWorkout = item.user.id === viewerId;
            const sessionId = item.session.id;
            const commentsOpen = openComments === item.feedItemId;
            return (
              <li key={item.feedItemId} className="feed-surface__item">
                <HomeFeedCard
                  item={item}
                  actions={
                    <FormActions>
                      {sessionId ? (
                        <Button size="sm" onClick={() => setCopying(item)}>
                          {t("feedSurface.actions.copy")}
                        </Button>
                      ) : null}
                      {sessionId && !ownWorkout ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          aria-pressed={Boolean(item.isBookmarked)}
                          disabled={bookmark.isPending}
                          onClick={() =>
                            bookmark.mutate({ sessionId, saved: Boolean(item.isBookmarked) })
                          }
                        >
                          {item.isBookmarked
                            ? t("feedSurface.actions.unbookmark")
                            : t("feedSurface.actions.bookmark")}
                        </Button>
                      ) : null}
                      <Button
                        size="sm"
                        variant="secondary"
                        aria-expanded={commentsOpen}
                        onClick={() => setOpenComments(commentsOpen ? null : item.feedItemId)}
                      >
                        {commentsOpen
                          ? t("feedSurface.actions.hideComments")
                          : t("feedSurface.actions.showComments")}
                      </Button>
                      {!ownWorkout ? (
                        <Button size="sm" variant="ghost" onClick={() => setReporting(item)}>
                          {t("feedSurface.actions.report")}
                        </Button>
                      ) : null}
                    </FormActions>
                  }
                />
                {commentsOpen ? (
                  <FeedComments
                    feedItemId={item.feedItemId}
                    viewerId={viewerId}
                    viewerOwnsWorkout={ownWorkout}
                  />
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      {bookmark.isError ? (
        <FormFeedback tone="danger">{t("feedSurface.bookmarkError")}</FormFeedback>
      ) : null}

      {feed.hasNextPage ? (
        <FormActions>
          <Button
            variant="secondary"
            onClick={() => void feed.fetchNextPage()}
            isLoading={feed.isFetchingNextPage}
            disabled={feed.isFetchingNextPage}
          >
            {t("feedSurface.loadMore")}
          </Button>
        </FormActions>
      ) : null}

      {copying ? (
        <CopyWorkoutDialog
          item={copying}
          onClose={() => setCopying(null)}
          onCopied={async (copyId) => {
            setCopying(null);
            await queryClient.invalidateQueries({ queryKey: CALENDAR_QUERY_KEY });
            void navigate(`/sessions/${copyId}`);
          }}
        />
      ) : null}
      {reporting ? (
        <ReportWorkoutDialog item={reporting} onClose={() => setReporting(null)} />
      ) : null}
    </main>
  );
};

const workoutName = (item: FeedItem, fallback: string) => item.session.title || fallback;

/** Picks when the copy starts, then adds it to the athlete's plan. */
const CopyWorkoutDialog: React.FC<{
  item: FeedItem;
  onClose: () => void;
  onCopied: (copyId: string) => void | Promise<void>;
}> = ({ item, onClose, onCopied }) => {
  const { t } = useTranslation();
  const fieldId = useId();
  const [start, setStart] = useState("");
  const plannedAt = plannedStartFromInput(start);

  const copy = useMutation({
    mutationFn: (at: string) => cloneSessionFromFeed(item.session.id, at),
    onSuccess: (created) => onCopied(created.id),
  });

  return (
    <Modal
      open
      width="sm"
      title={t("feedSurface.copy.title", {
        name: workoutName(item, t("homeSurface.session.workout")),
      })}
      description={t("feedSurface.copy.description")}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button
            disabled={plannedAt === null || copy.isPending}
            isLoading={copy.isPending}
            onClick={() => {
              if (plannedAt) {
                copy.mutate(plannedAt);
              }
            }}
          >
            {t("feedSurface.copy.confirm")}
          </Button>
        </>
      }
    >
      <label className="form-label" htmlFor={fieldId}>
        <span className="form-label-text">{t("feedSurface.copy.start")}</span>
      </label>
      <InputControl
        id={fieldId}
        type="datetime-local"
        value={start}
        onChange={(event) => setStart(event.target.value)}
      />
      {copy.isError ? (
        <FormFeedback tone="danger">{t("feedSurface.copy.error")}</FormFeedback>
      ) : null}
    </Modal>
  );
};

/** Sends a report about a shared workout to the moderators (US-3.7). */
const ReportWorkoutDialog: React.FC<{ item: FeedItem; onClose: () => void }> = ({
  item,
  onClose,
}) => {
  const { t } = useTranslation();
  const fieldId = useId();
  const [reason, setReason] = useState("");
  const trimmed = reason.trim();

  const report = useMutation({
    mutationFn: (text: string) => reportFeedItem(item.feedItemId, { reason: text }),
  });

  return (
    <Modal
      open
      width="sm"
      title={t("feedSurface.report.title")}
      description={t("feedSurface.report.description")}
      onClose={onClose}
      footer={
        report.isSuccess ? (
          <Button onClick={onClose}>{t("common.close")}</Button>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="danger"
              disabled={trimmed === "" || report.isPending}
              isLoading={report.isPending}
              onClick={() => report.mutate(trimmed)}
            >
              {t("feedSurface.report.confirm")}
            </Button>
          </>
        )
      }
    >
      {report.isSuccess ? (
        <FormFeedback tone="success">{t("feedSurface.report.sent")}</FormFeedback>
      ) : (
        <FormStack as="div">
          <label className="form-label" htmlFor={fieldId}>
            <span className="form-label-text">{t("feedSurface.report.reason")}</span>
          </label>
          <TextareaControl
            id={fieldId}
            value={reason}
            maxLength={TRAINING_DATA_CONFIG.feedReportReasonMaxLength}
            onChange={(event) => setReason(event.target.value)}
          />
          {report.isError ? (
            <FormFeedback tone="danger">{t("feedSurface.report.error")}</FormFeedback>
          ) : null}
        </FormStack>
      )}
    </Modal>
  );
};

export default Feed;
