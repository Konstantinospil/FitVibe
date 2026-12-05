import type React from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@fitvibe/ui";
import type { FeedItem } from "../../services/api";
import { NodButton } from "./NodButton";
import { TrainingSummaryCard } from "./TrainingSurface";

export type HomeFeedCardProps = {
  item: FeedItem;
  /** The signed-in athlete, so the card can offer a nod on others' performances. */
  viewerId?: string;
  /** Opens the shared workout (copy, bookmark, comments, report). */
  onOpen?: (item: FeedItem) => void;
  /** On the monthly Billboard: the performance's rank and this month's nods (ADR-053). */
  billboard?: { rank: number; periodNods: number };
};

const HomeFeedCard: React.FC<HomeFeedCardProps> = ({ item, viewerId, onOpen, billboard }) => {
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
  const meta = billboard
    ? t("homeSurface.billboard.rank", {
        rank: billboard.rank,
        nods: t("homeSurface.billboard.monthNods", { count: billboard.periodNods }),
      })
    : published;

  return (
    <TrainingSummaryCard
      className="home-feed-card"
      meta={meta}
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
          <NodButton item={item} viewerId={viewerId} />
          <span className="typography-supporting text-muted">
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
