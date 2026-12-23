import { Suspense, type HTMLAttributes } from "react";
import { useTranslation } from "react-i18next";
import type { VibeformProfile } from "@fitvibe/types";
import { calculateVibeformParameters } from "../manipulation";
import { adaptVibeformProfile } from "../normalization-adapter";
import { BUILD_VIEW } from "../templates/buildSize";
import { DEFAULT_VIBEFORM_TEMPLATE, isVibeformTemplate, VIBEFORM_TEMPLATES } from "../templates";

/** Holds the place of a build while its outlines download. */
const BUILD_PLACEHOLDER_STYLE = {
  aspectRatio: `${BUILD_VIEW.width} / ${BUILD_VIEW.height}`,
} as const;

export interface VibeformRendererProps extends HTMLAttributes<HTMLDivElement> {
  profile: VibeformProfile;
  accessibleLabel?: string;
}

export function VibeformRenderer({
  profile,
  accessibleLabel,
  ...containerProps
}: VibeformRendererProps) {
  const { t } = useTranslation();
  const input = adaptVibeformProfile(profile);
  const parameters = calculateVibeformParameters(input);
  const requestedTemplate = profile.preferences.templateCode as string;
  const usesFallback = !isVibeformTemplate(requestedTemplate);
  const Template = VIBEFORM_TEMPLATES[usesFallback ? DEFAULT_VIBEFORM_TEMPLATE : requestedTemplate];

  return (
    <div
      {...containerProps}
      data-vibeform-version={profile.preferences.templateVersion}
      data-vibeform-template-fallback={usesFallback || undefined}
    >
      <Suspense fallback={<div aria-busy="true" style={BUILD_PLACEHOLDER_STYLE} />}>
        <Template
          parameters={parameters}
          motionEnabled={profile.preferences.motionEnabled}
          aria-label={accessibleLabel ?? t("dashboard.vibeformAccessibleLabel")}
        />
      </Suspense>
    </div>
  );
}
