import type React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { Button } from "@fitvibe/ui";
import { FormActions, FormFeedback, FormStack } from "../composites/FormStack";
import { RetryErrorPanel, StatusPanel } from "../composites/StatusPanel";
import { TRAINING_DATA_CONFIG } from "../../config/trainingSurfaces";
import { TRACKING_CONSENT_QUERY_KEY } from "../../lib/tracking/tracking";
import { getTrackingConsent, giveTrackingConsent } from "../../services/trackingApi";

/** The athlete's consent to daily tracking, shared by every place that needs it. */
export const useTrackingConsent = () =>
  useQuery({
    queryKey: TRACKING_CONSENT_QUERY_KEY,
    queryFn: getTrackingConsent,
    // Another device may have withdrawn it.
    refetchOnMount: "always",
  });

/** What is kept, why, and how to withdraw, with one button to agree (US-25.5-AC01). */
const TrackingConsentQuestion: React.FC<{ eligible: boolean; onLeave?: () => void }> = ({
  eligible,
  onLeave,
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const agree = useMutation({
    mutationFn: giveTrackingConsent,
    onSuccess: (consent) => queryClient.setQueryData(TRACKING_CONSENT_QUERY_KEY, consent),
  });

  return (
    <FormStack as="div">
      <p>{t("trackingConsent.intro")}</p>
      <p>{t("trackingConsent.data")}</p>
      <p>{t("trackingConsent.purpose")}</p>
      <p>{t("trackingConsent.voluntary")}</p>
      <p>{t("trackingConsent.withdrawal")}</p>
      {eligible ? null : (
        <FormFeedback tone="info">
          {t("trackingConsent.ageNeeded", { age: TRAINING_DATA_CONFIG.trackingConsentAgeYears })}
        </FormFeedback>
      )}
      {agree.isError ? (
        <FormFeedback tone="danger">{t("trackingConsent.saveError")}</FormFeedback>
      ) : null}
      <FormActions>
        {eligible ? (
          <Button type="button" isLoading={agree.isPending} onClick={() => agree.mutate()}>
            {t("trackingConsent.agree")}
          </Button>
        ) : (
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              onLeave?.();
              void navigate("/settings");
            }}
          >
            {t("trackingConsent.openSettings")}
          </Button>
        )}
      </FormActions>
    </FormStack>
  );
};

/**
 * Shows its children once the athlete has consented, and the question until then.
 * The server checks every request again (ADR-068).
 */
export const TrackingConsentGate: React.FC<{
  children: React.ReactNode;
  /** Called before the app goes to Settings, so a dialog can close. */
  onLeave?: () => void;
}> = ({ children, onLeave }) => {
  const { t } = useTranslation();
  const consent = useTrackingConsent();
  if (consent.data?.given) {
    return children;
  }
  if (consent.data) {
    return <TrackingConsentQuestion eligible={consent.data.eligible} onLeave={onLeave} />;
  }
  return consent.isError ? (
    <RetryErrorPanel
      message={t("trackingConsent.loadError")}
      retryLabel={t("actions.retry")}
      onRetry={() => void consent.refetch()}
      isRetrying={consent.isFetching}
    />
  ) : (
    <StatusPanel kind="loading">{t("common.loading")}</StatusPanel>
  );
};
