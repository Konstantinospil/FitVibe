import { infiniteQueryOptions } from "@tanstack/react-query";
import { TRAINING_DATA_CONFIG } from "../../config/trainingSurfaces";
import { getFeed } from "../../services/api";
import { FEED_QUERY_KEY } from "./feedQuery";

/** Whose workouts the feed shows; the server knows the same three scopes. */
export const FEED_SCOPES = ["public", "following", "me"] as const;
export type FeedScope = (typeof FEED_SCOPES)[number];

/**
 * The Feed page's pages for one scope, loaded by offset. Shared by the page and
 * the server render, so both read and write the same cache entry.
 */
export const feedPagesQuery = (scope: FeedScope) =>
  infiniteQueryOptions({
    queryKey: [...FEED_QUERY_KEY, scope],
    queryFn: ({ pageParam }) =>
      getFeed({ scope, limit: TRAINING_DATA_CONFIG.feedPageLimit, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((count, page) => count + page.items.length, 0);
      return last.items.length > 0 && loaded < (last.total ?? 0) ? loaded : undefined;
    },
    staleTime: TRAINING_DATA_CONFIG.standardQueryStaleMs,
  });
