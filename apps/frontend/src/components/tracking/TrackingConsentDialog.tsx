import type React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Button } from "@fitvibe/ui";
import { FormActions, FormFeedback, FormStack } from "../composites/FormStack";
import { Modal } from "../composites/Modal";
import { TrackingConsentGate, useTrackingConsent } from "./TrackingConsentGate";
import { CURRENT_USER_QUERY_KEY } from "../../lib/auth/useCurrentUserId";
import { MEASUREMENTS_QUERY_KEY } from "../../lib/measurements/queryKey";
import {
  FASTS_QUERY_KEY,
  JOURNAL_QUERY_KEY,
  TRACKING_CONSENT_QUERY_KEY,
} from "../../lib/tracking/tracking";
import { exportUserData } from "../../services/accountApi";
import { withdrawTrackingConsent } from "../../services/trackingApi";
import { downloadBlob } from "../../utils/downloadBlob";

const EXPORT_FILE_NAME = "fitvibe_user_export.zip";

/** The given consent, with the data export and the withdrawal (US-25.5-AC03). */
const GivenConsent: React.FC<{
  withdraw: { isPending: boolean; isError: boolean; mutate: () => void };
}> = ({ withdraw }) => {
  const { t, i18n } = useTranslation();
  const givenAt = useTrackingConsent().data?.givenAt;
  const download = useMutation({
    mutationFn: async () => downloadBlob(await exportUserData(), EXPORT_FILE_NAME),
  });

  return (
    <FormStack as="div">
      {givenAt ? (
        <p>
          {t("trackingConsent.givenOn", {
            date: new Intl.DateTimeFormat(i18n.language, { dateStyle: "long" }).format(
              new Date(givenAt),
            ),
          })}
        </p>
      ) : null}
      <p>{t("trackingConsent.data")}</p>
      <p>{t("trackingConsent.purpose")}</p>
      <FormFeedback tone="warning">{t("trackingConsent.withdrawWarning")}</FormFeedback>
      {download.isError ? (
        <FormFeedback tone="danger">{t("trackingConsent.exportError")}</FormFeedback>
      ) : null}
      {withdraw.isError ? (
        <FormFeedback tone="danger">{t("trackingConsent.saveError")}</FormFeedback>
      ) : null}
      <FormActions>
        <Button
          type="button"
          variant="secondary"
          isLoading={download.isPending}
          onClick={() => download.mutate()}
        >
          {t("trackingConsent.export")}
        </Button>
        <Button
          type="button"
          variant="danger"
          isLoading={withdraw.isPending}
          onClick={() => withdraw.mutate()}
        >
          {t("trackingConsent.withdraw")}
        </Button>
      </FormActions>
    </FormStack>
  );
};

/** Settings, Privacy: see, give or withdraw the consent to daily tracking (ADR-068). */
export const TrackingConsentDialog: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const withdraw = useMutation({
    mutationFn: withdrawTrackingConsent,
    onSuccess: async () => {
      // Everything that showed the deleted data, and the weight derived from it.
      await Promise.all(
        [
          TRACKING_CONSENT_QUERY_KEY,
          JOURNAL_QUERY_KEY,
          FASTS_QUERY_KEY,
          MEASUREMENTS_QUERY_KEY,
          CURRENT_USER_QUERY_KEY,
          ["vibeform", "me"],
        ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      );
    },
  });

  return (
    <Modal open width="md" title={t("trackingConsent.title")} onClose={onClose}>
      {withdraw.isSuccess ? (
        <FormStack as="div">
          <FormFeedback tone="success">{t("trackingConsent.withdrawn")}</FormFeedback>
          <FormActions>
            <Button type="button" onClick={onClose}>
              {t("common.close")}
            </Button>
          </FormActions>
        </FormStack>
      ) : (
        <TrackingConsentGate onLeave={onClose}>
          <GivenConsent withdraw={withdraw} />
        </TrackingConsentGate>
      )}
    </Modal>
  );
};

export default TrackingConsentDialog;
