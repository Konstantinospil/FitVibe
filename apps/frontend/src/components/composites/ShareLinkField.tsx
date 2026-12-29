import type React from "react";
import { useRef } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Button, InputControl } from "@fitvibe/ui";
import { FormActions, FormFeedback, FormStack } from "./FormStack";
import { SHARE_LINKS_QUERY_KEY, shareLinkUrl } from "../../lib/social/shareLinks";
import { revokeShareLink, type ShareLink } from "../../services/shareLinkApi";

export interface ShareLinkFieldProps {
  link: ShareLink;
  onRevoked?: () => void;
}

/** A share link to copy or revoke, on the workout's page and the Social page (US-3.11). */
export const ShareLinkField: React.FC<ShareLinkFieldProps> = ({ link, onRevoked }) => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const field = useRef<HTMLInputElement>(null);
  const url = shareLinkUrl(link.token);

  const copy = useMutation({
    mutationFn: () => navigator.clipboard.writeText(url),
    // The browser may forbid it; the athlete can then copy the marked text.
    onError: () => field.current?.select(),
  });
  const revoke = useMutation({
    mutationFn: () => revokeShareLink(link.id),
    onSuccess: async () => {
      onRevoked?.();
      await queryClient.invalidateQueries({ queryKey: SHARE_LINKS_QUERY_KEY });
    },
  });

  return (
    <FormStack as="div">
      <InputControl
        ref={field}
        readOnly
        value={url}
        aria-label={t("social.link.address")}
        onFocus={(event) => event.currentTarget.select()}
      />
      <FormActions>
        <Button type="button" variant="secondary" onClick={() => copy.mutate()}>
          {t("social.link.copy")}
        </Button>
        <Button
          type="button"
          variant="ghost"
          isLoading={revoke.isPending}
          disabled={revoke.isPending}
          onClick={() => revoke.mutate()}
        >
          {t("social.link.revoke")}
        </Button>
      </FormActions>
      {copy.isSuccess ? (
        <FormFeedback tone="success">{t("social.link.copied")}</FormFeedback>
      ) : null}
      {copy.isError ? <FormFeedback tone="info">{t("social.link.copyError")}</FormFeedback> : null}
      {revoke.isError ? (
        <FormFeedback tone="danger">{t("social.link.revokeError")}</FormFeedback>
      ) : null}
    </FormStack>
  );
};
