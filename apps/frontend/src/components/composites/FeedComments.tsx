import type React from "react";
import { useId, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Button, TextareaControl } from "@fitvibe/ui";
import { BlockButton } from "./BlockButton";
import { FormActions, FormFeedback, FormStack } from "./FormStack";
import { ReportForm } from "./ReportForm";
import { RetryErrorPanel, StatusPanel } from "./StatusPanel";
import { TRAINING_DATA_CONFIG } from "../../config/trainingSurfaces";
import { FEED_QUERY_KEY } from "../../lib/feed/feedQuery";
import { addComment, deleteComment, getFeedItemComments, reportComment } from "../../services/api";

export interface FeedCommentsProps {
  feedItemId: string;
  /** The signed-in athlete; they may remove their own comments. */
  viewerId?: string;
  /** Whose workout it is: they may remove any comment on it (US-3.4). */
  ownerId: string;
}

/** Comments on one shared workout: the list, a box to add one, removal, and reports. */
export const FeedComments: React.FC<FeedCommentsProps> = ({ feedItemId, viewerId, ownerId }) => {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const fieldId = useId();
  const [draft, setDraft] = useState("");
  const [reportedId, setReportedId] = useState<string | null>(null);
  const queryKey = [...FEED_QUERY_KEY, "comments", feedItemId] as const;

  const comments = useQuery({
    queryKey,
    queryFn: () =>
      getFeedItemComments(feedItemId, { limit: TRAINING_DATA_CONFIG.feedCommentPageLimit }),
    staleTime: TRAINING_DATA_CONFIG.standardQueryStaleMs,
  });

  // The comment count on the card comes from the feed page, so refresh both.
  const refresh = () => queryClient.invalidateQueries({ queryKey: FEED_QUERY_KEY });

  const add = useMutation({
    mutationFn: (body: string) => addComment(feedItemId, body),
    onSuccess: async () => {
      setDraft("");
      await refresh();
    },
  });

  const remove = useMutation({
    mutationFn: (commentId: string) => deleteComment(commentId),
    onSuccess: refresh,
  });

  const trimmed = draft.trim();
  const dateTimeFormat = new Intl.DateTimeFormat(i18n.language, {
    dateStyle: "medium",
    timeStyle: "short",
  });

  return (
    <section className="feed-comments" aria-label={t("feedWorkout.comments.title")}>
      {comments.isError ? (
        <RetryErrorPanel
          message={t("feedWorkout.comments.loadError")}
          retryLabel={t("actions.retry")}
          onRetry={() => void comments.refetch()}
          isRetrying={comments.isFetching}
        />
      ) : comments.isLoading ? (
        <StatusPanel kind="loading">{t("feedWorkout.comments.loading")}</StatusPanel>
      ) : (comments.data?.comments.length ?? 0) === 0 ? (
        <p className="text-secondary">{t("feedWorkout.comments.empty")}</p>
      ) : (
        <ul className="stack-list">
          {comments.data?.comments.map((comment) => (
            <li key={comment.id}>
              <p className="typography-supporting text-secondary">
                {t("feedWorkout.comments.byline", {
                  name: comment.author.displayName || comment.author.username,
                  date: dateTimeFormat.format(new Date(comment.createdAt)),
                })}
              </p>
              <p>{comment.body}</p>
              {ownerId === viewerId || comment.author.id === viewerId ? (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={remove.isPending}
                  onClick={() => remove.mutate(comment.id)}
                >
                  {t("feedWorkout.comments.remove")}
                </Button>
              ) : null}
              {comment.author.id !== viewerId ? (
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={t("feedWorkout.comments.reportTitle")}
                  aria-expanded={reportedId === comment.id}
                  onClick={() => setReportedId((open) => (open === comment.id ? null : comment.id))}
                >
                  {t("feedWorkout.comments.report")}
                </Button>
              ) : null}
              {/* Blocking the workout's owner is offered above, and closes the workout. */}
              {comment.author.id !== viewerId && comment.author.id !== ownerId ? (
                <BlockButton
                  size="sm"
                  username={comment.author.username}
                  name={comment.author.displayName || comment.author.username}
                  onBlocked={() => void refresh()}
                />
              ) : null}
              {reportedId === comment.id ? (
                <ReportForm
                  title={t("feedWorkout.comments.reportTitle")}
                  onReport={(reason) => reportComment(comment.id, { reason })}
                />
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {remove.isError ? (
        <FormFeedback tone="danger">{t("feedWorkout.comments.removeError")}</FormFeedback>
      ) : null}

      <FormStack
        onSubmit={(event) => {
          event.preventDefault();
          if (trimmed !== "") {
            add.mutate(trimmed);
          }
        }}
      >
        <label className="form-label" htmlFor={fieldId}>
          <span className="form-label-text">{t("feedWorkout.comments.add")}</span>
        </label>
        <TextareaControl
          id={fieldId}
          value={draft}
          maxLength={TRAINING_DATA_CONFIG.feedCommentMaxLength}
          onChange={(event) => setDraft(event.target.value)}
          disabled={add.isPending}
        />
        <FormActions>
          <Button
            type="submit"
            size="sm"
            disabled={trimmed === "" || add.isPending}
            isLoading={add.isPending}
          >
            {t("feedWorkout.comments.submit")}
          </Button>
        </FormActions>
        {add.isError ? (
          <FormFeedback tone="danger">{t("feedWorkout.comments.addError")}</FormFeedback>
        ) : null}
      </FormStack>
    </section>
  );
};
