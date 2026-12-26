import type React from "react";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { Button } from "@fitvibe/ui";
import { LazyFeedWorkoutDialog } from "./LazyFeedWorkoutDialog";
import { Pager } from "./Pager";
import { RetryErrorPanel, StatusPanel } from "./StatusPanel";
import { TrainingPanel, TrainingSummaryCard } from "./TrainingSurface";
import { TRAINING_DATA_CONFIG } from "../../config/trainingSurfaces";
import { useCurrentUserId } from "../../lib/auth/useCurrentUserId";
import { FEED_QUERY_KEY } from "../../lib/feed/feedQuery";
import { useStepBackFromEmptyPage } from "../../lib/pagination/useStepBackFromEmptyPage";
import { CALENDAR_QUERY_KEY } from "../../lib/scheduling/calendarQuery";
import { listBookmarks, type BookmarkedWorkout } from "../../services/api";

const PAGE_SIZE = TRAINING_DATA_CONFIG.libraryBookmarkPageSize;

/** The Library's Bookmarks tab (US-3.3-AC04): other athletes' workouts kept for later. */
export const LibraryBookmarks: React.FC = () => {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const viewerId = useCurrentUserId();
  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState<BookmarkedWorkout | null>(null);

  const bookmarks = useQuery({
    queryKey: [...FEED_QUERY_KEY, "bookmarks", offset],
    queryFn: () => listBookmarks({ limit: PAGE_SIZE, offset }),
  });
  const items = bookmarks.data?.bookmarks ?? [];
  const total = bookmarks.data?.total ?? 0;

  // Removing the last bookmark of a later page would otherwise leave an empty page.
  const pageIsGone = bookmarks.isSuccess && items.length === 0 && offset > 0;
  useStepBackFromEmptyPage(pageIsGone, PAGE_SIZE, setOffset);

  const formatDate = (value: string) =>
    new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium" }).format(new Date(value));

  return (
    <TrainingPanel title={t("librarySurface.sections.bookmarks")}>
      {bookmarks.isError ? (
        <RetryErrorPanel
          message={t("librarySurface.bookmarks.error")}
          retryLabel={t("actions.retry")}
          onRetry={() => void bookmarks.refetch()}
          isRetrying={bookmarks.isFetching}
        />
      ) : bookmarks.isLoading || pageIsGone ? (
        <StatusPanel kind="loading">{t("librarySurface.bookmarks.loading")}</StatusPanel>
      ) : items.length === 0 ? (
        <div className="training-empty">{t("librarySurface.bookmarks.empty")}</div>
      ) : (
        <>
          <div data-component="library-result-grid">
            {items.map((item) => {
              const title = item.session.title || t("homeSurface.session.workout");
              return (
                <TrainingSummaryCard
                  key={item.session.id}
                  title={title}
                  meta={t("librarySurface.workouts.by", {
                    name: item.user.displayName || item.user.username,
                  })}
                  supporting={t("librarySurface.bookmarks.savedOn", {
                    date: formatDate(item.bookmarkedAt),
                  })}
                  trailing={
                    <Button
                      size="sm"
                      variant="secondary"
                      aria-label={t("sessionDetail.details", { title })}
                      onClick={() => setOpen(item)}
                    >
                      {t("feedWorkout.open")}
                    </Button>
                  }
                />
              );
            })}
          </div>
          <Pager
            offset={offset}
            pageSize={PAGE_SIZE}
            hasNext={offset + items.length < total}
            onChange={setOffset}
          />
        </>
      )}

      {open ? (
        <LazyFeedWorkoutDialog
          item={open}
          viewerId={viewerId}
          onClose={() => setOpen(null)}
          onCopied={async (copyId) => {
            setOpen(null);
            await queryClient.invalidateQueries({ queryKey: CALENDAR_QUERY_KEY });
            void navigate(`/sessions/${copyId}`);
          }}
        />
      ) : null}
    </TrainingPanel>
  );
};
