import type React from "react";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Button, TextLink } from "@fitvibe/ui";
import { FormFeedback, FormStack } from "../components/composites/FormStack";
import { Pager } from "../components/composites/Pager";
import { ShareLinkField } from "../components/composites/ShareLinkField";
import { RetryErrorPanel, StatusPanel } from "../components/composites/StatusPanel";
import { TrainingPanel, TrainingSummaryCard } from "../components/composites/TrainingSurface";
import { TRAINING_DATA_CONFIG } from "../config/trainingSurfaces";
import { FEED_QUERY_KEY } from "../lib/feed/feedQuery";
import { useStepBackFromEmptyPage } from "../lib/pagination/useStepBackFromEmptyPage";
import { SHARE_LINKS_QUERY_KEY } from "../lib/social/shareLinks";
import { listBlockedAthletes, unblockUser } from "../services/api";
import { listShareLinks } from "../services/shareLinkApi";

const PAGE_SIZE = TRAINING_DATA_CONFIG.socialPageSize;

interface PagedPanelProps<T> {
  /** The section of `social.*` texts. */
  section: "links" | "blocked";
  queryKey: readonly unknown[];
  load: (page: { limit: number; offset: number }) => Promise<{ items: T[]; total: number }>;
  children: (item: T) => React.ReactNode;
  feedback?: React.ReactNode;
}

/** A panel with one page of a list, and its texts for loading, an error and no entries. */
function PagedPanel<T extends { id: string }>({
  section,
  queryKey,
  load,
  children,
  feedback,
}: PagedPanelProps<T>) {
  const { t } = useTranslation();
  const [offset, setOffset] = useState(0);
  const list = useQuery({
    queryKey: [...queryKey, offset],
    queryFn: () => load({ limit: PAGE_SIZE, offset }),
  });
  const items = list.data?.items ?? [];
  const pageIsGone = list.isSuccess && items.length === 0 && offset > 0;
  useStepBackFromEmptyPage(pageIsGone, PAGE_SIZE, setOffset);

  return (
    <TrainingPanel title={t(`social.${section}.title`)}>
      <p className="typography-supporting text-secondary">{t(`social.${section}.description`)}</p>
      {feedback}
      {list.isError ? (
        <RetryErrorPanel
          message={t(`social.${section}.error`)}
          retryLabel={t("actions.retry")}
          onRetry={() => void list.refetch()}
          isRetrying={list.isFetching}
        />
      ) : !list.data || pageIsGone ? (
        <StatusPanel kind="loading">{t(`social.${section}.loading`)}</StatusPanel>
      ) : items.length === 0 ? (
        <div className="training-empty">{t(`social.${section}.empty`)}</div>
      ) : (
        <>
          <ul className="stack-list">
            {items.map((item) => (
              <li key={item.id}>{children(item)}</li>
            ))}
          </ul>
          {list.data.total > PAGE_SIZE ? (
            <Pager
              offset={offset}
              pageSize={PAGE_SIZE}
              hasNext={offset + items.length < list.data.total}
              onChange={setOffset}
            />
          ) : null}
        </>
      )}
    </TrainingPanel>
  );
}

/** What the athlete shares by link, and whom they have blocked (ADR-071). */
const Social: React.FC = () => {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium" });
  // Unblocking brings back what the other athlete shares, so the whole feed is stale.
  const unblock = useMutation({
    mutationFn: unblockUser,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: FEED_QUERY_KEY }),
  });

  return (
    <section className="training-page" aria-labelledby="social-title" data-app-surface="social">
      <div>
        <h1 id="social-title">{t("social.title")}</h1>
        <p>{t("social.intro")}</p>
        <TextLink as={Link} to="/dashboard">
          {t("social.back")}
        </TextLink>
      </div>
      <PagedPanel
        section="links"
        queryKey={SHARE_LINKS_QUERY_KEY}
        load={async (page) => {
          const { data, total } = await listShareLinks(page);
          return { items: data, total };
        }}
      >
        {(link) => (
          <FormStack as="div">
            <TrainingSummaryCard
              title={
                <TextLink as={Link} to={`/sessions/${link.session.id}`}>
                  {link.session.title || t("social.links.untitled")}
                </TextLink>
              }
              meta={
                link.session.completedAt
                  ? t("social.links.completed", {
                      date: date.format(new Date(link.session.completedAt)),
                    })
                  : undefined
              }
            />
            <ShareLinkField link={link} />
          </FormStack>
        )}
      </PagedPanel>
      <PagedPanel
        section="blocked"
        queryKey={[...FEED_QUERY_KEY, "blocks"]}
        load={async (page) => {
          const { blocked, total } = await listBlockedAthletes(page);
          return { items: blocked, total };
        }}
        feedback={
          unblock.isError ? (
            <FormFeedback tone="danger">{t("social.blocked.unblockError")}</FormFeedback>
          ) : null
        }
      >
        {(athlete) => {
          const name = athlete.displayName || athlete.username;
          return (
            <TrainingSummaryCard
              title={name}
              meta={t("social.blocked.since", { date: date.format(new Date(athlete.blockedAt)) })}
              trailing={
                <Button
                  type="button"
                  variant="secondary"
                  aria-label={t("social.blocked.unblockFor", { name })}
                  disabled={unblock.isPending}
                  onClick={() => unblock.mutate(athlete.username)}
                >
                  {t("social.blocked.unblock")}
                </Button>
              }
            />
          );
        }}
      </PagedPanel>
    </section>
  );
};

export default Social;
