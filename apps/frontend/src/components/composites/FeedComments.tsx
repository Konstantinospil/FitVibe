import type React from "react";
import { useId, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Button, TextareaControl } from "@fitvibe/ui";
import { FormActions, FormFeedback, FormStack } from "./FormStack";
import { RetryErrorPanel, StatusPanel } from "./StatusPanel";
import { TRAINING_DATA_CONFIG } from "../../config/trainingSurfaces";
import { FEED_QUERY_KEY } from "../../lib/feed/feedQuery";
import { addComment, deleteComment, getFeedItemComments } from "../../services/api";

export interface FeedCommentsProps {
  feedItemId: string;
  /** The signed-in athlete; they may remove their own comments. */
  viewerId?: string;
  /** The workout's owner may remove any comment on it (US-3.4). */
  viewerOwnsWorkout: boolean;
}

/** Comments on one shared workout: the list, a box to add one, and removal. */
export const FeedComments: React.FC<FeedCommentsProps> = ({
  feedItemId,
  viewerId,
  viewerOwnsWorkout,
}) => {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const fieldId = useId();
  const [draft, setDraft] = useState("");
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
    <section className="feed-comments" aria-label={t("feedSurface.comments.title")}>
      {comments.isError ? (
        <RetryErrorPanel
          message={t("feedSurface.comments.loadError")}
          retryLabel={t("actions.retry")}
          onRetry={() => void comments.refetch()}
          isRetrying={comments.isFetching}
        />
      ) : comments.isLoading ? (
        <StatusPanel kind="loading">{t("feedSurface.comments.loading")}</StatusPanel>
      ) : (comments.data?.comments.length ?? 0) === 0 ? (
        <p className="text-secondary">{t("feedSurface.comments.empty")}</p>
      ) : (
        <ul className="stack-list">
          {comments.data?.comments.map((comment) => (
            <li key={comment.id}>
              <p className="typography-supporting text-secondary">
                {t("feedSurface.comments.byline", {
                  name: comment.author.displayName || comment.author.username,
                  date: dateTimeFormat.format(new Date(comment.createdAt)),
                })}
              </p>
              <p>{comment.body}</p>
              {viewerOwnsWorkout || comment.author.id === viewerId ? (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={remove.isPending}
                  onClick={() => remove.mutate(comment.id)}
                >
                  {t("feedSurface.comments.remove")}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {remove.isError ? (
        <FormFeedback tone="danger">{t("feedSurface.comments.removeError")}</FormFeedback>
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
          <span className="form-label-text">{t("feedSurface.comments.add")}</span>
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
            {t("feedSurface.comments.submit")}
          </Button>
        </FormActions>
        {add.isError ? (
          <FormFeedback tone="danger">{t("feedSurface.comments.addError")}</FormFeedback>
        ) : null}
      </FormStack>
    </section>
  );
};
