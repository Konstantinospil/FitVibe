import type React from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@fitvibe/ui";
import type { FeedItem } from "../../services/api";
import { TrainingSummaryCard } from "./TrainingSurface";

export type HomeFeedCardProps = {
  item: FeedItem;
  /** Opens the shared workout (copy, bookmark, comments, report). */
  onOpen?: (item: FeedItem) => void;
};

const HomeFeedCard: React.FC<HomeFeedCardProps> = ({ item, onOpen }) => {
  const { t, i18n } = useTranslation();

  const name = item.user.displayName || item.user.username;
  const title = item.session.title || t("homeSurface.session.workout");
  const initial = name.trim().charAt(0).toUpperCase() || "?";
  const published = item.publishedAt
    ? new Intl.DateTimeFormat(i18n.language, {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(item.publishedAt))
    : t("homeSurface.news.unpublished");

  return (
    <TrainingSummaryCard
      className="home-feed-card"
      meta={published}
      title={
        <div className="home-feed-card__identity">
          <span className="home-feed-card__avatar" aria-hidden="true">
            {initial}
          </span>
          <span>{title}</span>
        </div>
      }
      supporting={
        item.session.notes ||
        t("homeSurface.news.sharedBy", {
          name,
        })
      }
      trailing={
        <div className="home-feed-card__footer">
          <span className="home-feed-card__comments">
            {t("homeSurface.news.comments", {
              count: item.commentsCount,
            })}
          </span>
          {onOpen ? (
            <Button
              size="sm"
              variant="secondary"
              aria-label={t("sessionDetail.details", { title })}
              onClick={() => onOpen(item)}
            >
              {t("feedWorkout.open")}
            </Button>
          ) : null}
        </div>
      }
    />
  );
};

export default HomeFeedCard;
