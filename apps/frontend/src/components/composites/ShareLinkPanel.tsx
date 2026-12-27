import type React from "react";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Button } from "@fitvibe/ui";
import { FormActions, FormFeedback } from "./FormStack";
import { ShareLinkField } from "./ShareLinkField";
import { TrainingPanel } from "./TrainingSurface";
import { SHARE_LINKS_QUERY_KEY } from "../../lib/social/shareLinks";
import { apiErrorCode } from "../../services/api";
import type { SessionWithExercises } from "../../services/sessionApi";
import { createShareLink, type ShareLink } from "../../services/shareLinkApi";

/** The server's answer to a minor or an account without a date of birth (FR-017). */
const AGE_RESTRICTED_CODE = "E.USER.AGE_RESTRICTED";

export interface ShareLinkPanelProps {
  session: Pick<SessionWithExercises, "id" | "visibility">;
  /** The workout's visibility after its link was created or revoked. */
  onVisibility: (visibility: SessionWithExercises["visibility"]) => void;
}

/**
 * The share link on the page of a completed workout (US-3.11). Creating one makes
 * a private workout link-only; revoking it makes a link-only workout private.
 */
export const ShareLinkPanel: React.FC<ShareLinkPanelProps> = ({ session, onVisibility }) => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [created, setCreated] = useState<ShareLink | null>(null);
  // Making the workout private ends its link.
  const link = session.visibility === "private" ? null : created;

  const create = useMutation({
    mutationFn: () => createShareLink(session.id),
    onSuccess: async (result) => {
      setCreated(result);
      if (session.visibility === "private") {
        onVisibility("link");
      }
      await queryClient.invalidateQueries({ queryKey: SHARE_LINKS_QUERY_KEY });
    },
  });

  return (
    <TrainingPanel title={t("social.link.title")}>
      <p className="typography-supporting text-secondary">{t("social.link.description")}</p>
      {link ? (
        <ShareLinkField
          link={link}
          onRevoked={() => {
            setCreated(null);
            if (session.visibility === "link") {
              onVisibility("private");
            }
          }}
        />
      ) : (
        <FormActions>
          <Button
            type="button"
            variant="secondary"
            isLoading={create.isPending}
            disabled={create.isPending}
            onClick={() => create.mutate()}
          >
            {t(session.visibility === "link" ? "social.link.show" : "social.link.create")}
          </Button>
        </FormActions>
      )}
      {create.isError ? (
        <FormFeedback tone="danger">
          {t(
            apiErrorCode(create.error) === AGE_RESTRICTED_CODE
              ? "social.link.ageRestricted"
              : "social.link.createError",
          )}
        </FormFeedback>
      ) : null}
    </TrainingPanel>
  );
};
