import type React from "react";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Button, type ButtonProps } from "@fitvibe/ui";
import { ConfirmDialog } from "../ConfirmDialog";
import { FEED_QUERY_KEY } from "../../lib/feed/feedQuery";
import { blockUser } from "../../services/api";

export interface BlockButtonProps {
  /** The athlete's alias, which the block routes address them by. */
  username: string;
  name: string;
  /** Called once the athlete is blocked; what they shared is then gone. */
  onBlocked: () => void;
  size?: ButtonProps["size"];
}

/** Blocks another athlete after saying what that does (US-3.10). */
export const BlockButton: React.FC<BlockButtonProps> = ({ username, name, onBlocked, size }) => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const block = useMutation({
    mutationFn: () => blockUser(username),
    onSuccess: async () => {
      onBlocked();
      await queryClient.invalidateQueries({
        queryKey: FEED_QUERY_KEY,
        // The comments under the blocked athlete's own workout are off limits now: asking
        // again gives a 403. Comments elsewhere are refreshed by `FeedComments`.
        predicate: ({ queryKey }) => !queryKey.includes("comments"),
      });
    },
  });

  return (
    <>
      <Button type="button" variant="ghost" size={size} onClick={() => setConfirming(true)}>
        {t("block.action", { name })}
      </Button>
      <ConfirmDialog
        isOpen={confirming}
        title={t("block.title", { name })}
        message={t("block.message", { name })}
        confirmLabel={t("block.confirm")}
        variant="danger"
        isConfirming={block.isPending}
        error={block.isError ? t("block.error") : null}
        onConfirm={() => block.mutate()}
        onCancel={() => {
          setConfirming(false);
          block.reset();
        }}
      />
    </>
  );
};
