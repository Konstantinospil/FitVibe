import type React from "react";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Button } from "@fitvibe/ui";
import { FormFeedback } from "./FormStack";
import { FEED_QUERY_KEY } from "../../lib/feed/feedQuery";
import { apiErrorCode, followUser, unfollowUser } from "../../services/api";

/** The server's answer when an athlete turned "Allow followers" off. */
const FOLLOW_NOT_ALLOWED_CODE = "E.FEED.FOLLOW_NOT_ALLOWED";

export interface FollowButtonProps {
  /** The athlete's alias, which the follow routes address them by. */
  username: string;
  name: string;
  following: boolean;
  /** Where the name is already next to the button: show it to assistive technology only. */
  compact?: boolean;
}

/** Follow or unfollow another athlete (US-3.5). */
export const FollowButton: React.FC<FollowButtonProps> = ({
  username,
  name,
  following,
  compact = false,
}) => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [isFollowing, setIsFollowing] = useState(following);

  const toggle = useMutation({
    mutationFn: (next: boolean) => (next ? followUser(username) : unfollowUser(username)),
    onSuccess: async (_result, next) => {
      setIsFollowing(next);
      await queryClient.invalidateQueries({ queryKey: FEED_QUERY_KEY });
    },
  });

  const label = isFollowing ? t("follow.unfollow", { name }) : t("follow.follow", { name });

  return (
    <>
      <Button
        type="button"
        variant="secondary"
        aria-pressed={isFollowing}
        aria-label={compact ? label : undefined}
        disabled={toggle.isPending}
        onClick={() => toggle.mutate(!isFollowing)}
      >
        {compact ? t(isFollowing ? "follow.unfollowShort" : "follow.followShort") : label}
      </Button>
      {toggle.isError ? (
        <FormFeedback tone="danger">
          {apiErrorCode(toggle.error) === FOLLOW_NOT_ALLOWED_CODE
            ? t("follow.notAllowed", { name })
            : t("follow.error")}
        </FormFeedback>
      ) : null}
    </>
  );
};
