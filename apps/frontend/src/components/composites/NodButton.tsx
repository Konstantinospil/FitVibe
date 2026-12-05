import type React from "react";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Button } from "@fitvibe/ui";
import nodIcon from "../../assets/nod.svg";
import nodIconDark from "../../assets/nod_dark.svg";
import { FEED_QUERY_KEY } from "../../lib/feed/feedQuery";
import { nodFeedItem, unnodFeedItem, type FeedItem } from "../../services/api";
import { useThemeStore } from "../../store/theme.store";
import { logger } from "../../utils/logger";

export interface NodButtonProps {
  item: FeedItem;
  /** The signed-in athlete; nobody can nod their own performance (ADR-053). */
  viewerId?: string;
}

/**
 * The nod on one shared performance, credited to the athlete who did it
 * (ADR-053). Another athlete can give or take back their nod; on one's own
 * performance the count is shown without the action.
 */
export const NodButton: React.FC<NodButtonProps> = ({ item, viewerId }) => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  // The mark is a single dark stroke; the dark theme uses its inverted colour so it
  // stays visible on dark surfaces.
  const theme = useThemeStore((state) => state.theme);
  const [nodded, setNodded] = useState(Boolean(item.isNodded));
  const [count, setCount] = useState(item.nodsCount);
  const [failed, setFailed] = useState(false);

  const toggle = useMutation({
    mutationFn: (next: boolean) =>
      next ? nodFeedItem(item.feedItemId) : unnodFeedItem(item.feedItemId),
    onMutate: (next) => {
      const previous = { nodded, count };
      setFailed(false);
      setNodded(next);
      setCount(Math.max(0, count + (next ? 1 : -1)));
      return previous;
    },
    onError: (error, next, previous) => {
      if (previous) {
        setNodded(previous.nodded);
        setCount(previous.count);
      }
      setFailed(true);
      logger.apiError(
        "Failed to update a nod",
        error,
        `/api/v1/feed/item/${item.feedItemId}/nod`,
        next ? "POST" : "DELETE",
      );
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: FEED_QUERY_KEY }),
  });

  const icon = (
    <img
      className="home-feed-card__nod-icon"
      src={theme === "dark" ? nodIconDark : nodIcon}
      alt=""
    />
  );
  const nods = t("homeSurface.news.nods", { count });

  if (!viewerId || item.user.id === viewerId) {
    return (
      <span className="home-feed-card__nods typography-supporting text-muted">
        <span className="home-feed-card__nod-mark">{icon}</span>
        {nods}
      </span>
    );
  }

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        leadingIcon={icon}
        aria-pressed={nodded}
        aria-label={
          nodded
            ? t("homeSurface.news.removeNod", { nods })
            : t("homeSurface.news.addNod", { nods })
        }
        disabled={toggle.isPending}
        onClick={() => toggle.mutate(!nodded)}
      >
        {count}
      </Button>
      {failed ? (
        <span className="training-inline-error" role="alert">
          {t("homeSurface.news.nodError")}
        </span>
      ) : null}
    </>
  );
};
