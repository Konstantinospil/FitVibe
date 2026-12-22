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
}

/** Follow or unfollow another athlete (US-3.5). */
export const FollowButton: React.FC<FollowButtonProps> = ({ username, name, following }) => {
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

  return (
    <>
      <Button
        type="button"
        variant="secondary"
        aria-pressed={isFollowing}
        disabled={toggle.isPending}
        onClick={() => toggle.mutate(!isFollowing)}
      >
        {isFollowing ? t("follow.unfollow", { name }) : t("follow.follow", { name })}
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
