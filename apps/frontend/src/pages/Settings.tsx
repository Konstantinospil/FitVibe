import type React from "react";
import { lazy, Suspense, useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, InputControl, SelectControl, Switch, TextareaControl } from "@fitvibe/ui";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { loadLanguageTranslations } from "../i18n/config";
import {
  get2FAStatus,
  getCurrentUser,
  getPrivacySettings,
  getUserPreferences,
  updatePrivacySettings,
  updateProfile,
  updateUserPreferences,
} from "../services/api";
import { RetryErrorPanel, StatusPanel } from "../components/composites/StatusPanel";
import { loadMeasurementsPanel } from "../components/profile/loadMeasurementsPanel";
import type { VibeformTemplateCode } from "@fitvibe/types";
import { getMyVibeformProfile, updateMyVibeformPreferences } from "../lib/vibeform/api";
import {
  DEFAULT_VIBEFORM_TEMPLATE,
  VIBEFORM_TEMPLATE_CODES,
} from "../lib/vibeform/templates/codes";
import { useLargestPaintSettled } from "../hooks/useAfterLargestPaint";
import { FormFeedback } from "../components/composites/FormStack";
import { TrainingPanel } from "../components/composites/TrainingSurface";
import { AvatarEditor } from "../components/profile/AvatarEditor";
import { CookiePreferences } from "../components/CookieConsent";
import { DataExportButton } from "../components/profile/DataExportButton";
import { MEASUREMENTS_QUERY_KEY } from "../lib/measurements/queryKey";
import { LateTrainingPanel } from "../components/composites/LateTrainingPanel";
import { DateOfBirthSetting } from "../components/profile/DateOfBirthSetting";
import { CURRENT_USER_QUERY_KEY } from "../lib/auth/useCurrentUserId";
import { UnitField } from "../components/composites/UnitField";
import {
  BODY_WEIGHT_UNITS,
  bodyWeightFieldUnits,
  bodyWeightUnitLabel,
  type BodyWeightUnit,
} from "../lib/units/bodyWeight";
import { LOAD_UNITS, loadUnitFor, type LoadUnit, type MeasurementSystem } from "../lib/units/load";
import {
  profileChanges,
  profileForm,
  profileSaveProblem,
  type ProfileProblem,
} from "../lib/account/profileChanges";
import { apiErrorCode } from "../services/httpApi";

// A preview, not part of the page's main content: it waits for the largest paint.
const VibeformRenderer = lazy(async () => ({
  default: (await import("../lib/vibeform/components")).VibeformRenderer,
}));
// Opened from the Privacy section; nothing of it loads before that.
const TrackingConsentDialog = lazy(() => import("../components/tracking/TrackingConsentDialog"));
// Last on the page and not part of its main content.
const MeasurementsPanel = lazy(loadMeasurementsPanel);
const TwoFactorManagement = lazy(async () => ({
  default: (await import("../components/profile/TwoFactorManagement")).TwoFactorManagement,
}));

/** Holds the preview's place while it loads. */
const VIBEFORM_PREVIEW_PLACEHOLDER = (
  <div aria-busy="true" className="vibeform-preview vibeform-preview--loading" />
);

type SettingsSection = "profile" | "preferences" | "privacy" | "vibeform";

const Settings: React.FC = () => {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();

  const profileQuery = useQuery({
    queryKey: CURRENT_USER_QUERY_KEY,
    queryFn: getCurrentUser,
  });
  const preferencesQuery = useQuery({
    queryKey: ["settings", "preferences"],
    queryFn: getUserPreferences,
    refetchOnMount: "always",
  });
  const weightUnit = preferencesQuery.data?.bodyWeightUnit ?? "kg";
  const privacyQuery = useQuery({
    queryKey: ["settings", "privacy"],
    queryFn: getPrivacySettings,
  });
  const twoFactorQuery = useQuery({
    queryKey: ["settings", "2fa-status"],
    queryFn: get2FAStatus,
  });
  const previewReady = useLargestPaintSettled();
  const vibeformQuery = useQuery({
    queryKey: ["vibeform", "me"],
    queryFn: getMyVibeformProfile,
  });

  const [displayName, setDisplayName] = useState("");
  const [alias, setAlias] = useState("");
  const [bio, setBio] = useState("");
  const [weight, setWeight] = useState("");
  const [fitnessLevel, setFitnessLevel] = useState("");
  const [trainingFrequency, setTrainingFrequency] = useState("");
  const [language, setLanguage] = useState("en");
  const [measurementSystem, setMeasurementSystem] = useState<MeasurementSystem>("metric");
  const [bodyWeightUnit, setBodyWeightUnit] = useState<BodyWeightUnit>("kg");
  const [loadUnit, setLoadUnit] = useState<LoadUnit>("kg");
  const [defaultVisibility, setDefaultVisibility] = useState("private");
  const [allowFollowers, setAllowFollowers] = useState(false);
  const [showEmail, setShowEmail] = useState(false);
  const [showWeight, setShowWeight] = useState(false);
  const [showFitnessLevel, setShowFitnessLevel] = useState(false);
  const [showOnLeaderboard, setShowOnLeaderboard] = useState(false);
  const [vibeformTemplate, setVibeformTemplate] =
    useState<VibeformTemplateCode>(DEFAULT_VIBEFORM_TEMPLATE);
  const [vibeformBodyProfile, setVibeformBodyProfile] = useState<
    "shoulder-dominant" | "balanced" | "hip-dominant"
  >("balanced");
  const [vibeformMotionEnabled, setVibeformMotionEnabled] = useState(true);
  const [vibeformUsesBody, setVibeformUsesBody] = useState(false);
  const [managingConsent, setManagingConsent] = useState(false);
  const [savingSection, setSavingSection] = useState<SettingsSection | null>(null);
  const [feedback, setFeedback] = useState<{
    section: SettingsSection;
    tone: "success" | "danger";
    /** A key, not a text: saving a language changes the language of its own message. */
    messageKey: string;
    values?: ProfileProblem["values"];
  } | null>(null);

  // One effect per stored field: a refetch that changes another field, such as a
  // weight recorded in Measurements, must not reset what is being typed here.
  const stored = profileQuery.data ? profileForm(profileQuery.data, weightUnit) : null;
  const storedDisplayName = stored?.displayName;
  const storedAlias = stored?.alias;
  const storedBio = stored?.bio;
  const storedFitnessLevel = stored?.fitnessLevel;
  const storedTrainingFrequency = stored?.trainingFrequency;
  const storedWeight = stored?.weight;
  useEffect(() => setDisplayName(storedDisplayName ?? ""), [storedDisplayName]);
  useEffect(() => setAlias(storedAlias ?? ""), [storedAlias]);
  useEffect(() => setBio(storedBio ?? ""), [storedBio]);
  useEffect(() => setFitnessLevel(storedFitnessLevel ?? ""), [storedFitnessLevel]);
  useEffect(() => setTrainingFrequency(storedTrainingFrequency ?? ""), [storedTrainingFrequency]);
  useEffect(() => setWeight(storedWeight ?? ""), [storedWeight]);

  useEffect(() => {
    if (!preferencesQuery.data) {
      return;
    }
    setLanguage(preferencesQuery.data.language);
    setMeasurementSystem(preferencesQuery.data.measurementSystem);
    setBodyWeightUnit(preferencesQuery.data.bodyWeightUnit);
    setLoadUnit(preferencesQuery.data.loadUnit);
  }, [preferencesQuery.data]);

  useEffect(() => {
    if (!privacyQuery.data) {
      return;
    }
    setDefaultVisibility(privacyQuery.data.defaultVisibility);
    setAllowFollowers(privacyQuery.data.allowFollowers);
    setShowEmail(privacyQuery.data.showEmail);
    setShowWeight(privacyQuery.data.showWeight);
    setShowFitnessLevel(privacyQuery.data.showFitnessLevel);
    setShowOnLeaderboard(privacyQuery.data.showOnLeaderboard);
  }, [privacyQuery.data]);

  useEffect(() => {
    if (!vibeformQuery.data) {
      return;
    }
    setVibeformTemplate(vibeformQuery.data.preferences.templateCode);
    setVibeformBodyProfile(vibeformQuery.data.preferences.bodyProfile);
    setVibeformMotionEnabled(vibeformQuery.data.preferences.motionEnabled);
    setVibeformUsesBody(vibeformQuery.data.preferences.useBodyMeasurements);
  }, [vibeformQuery.data]);

  /** Saves one section and says beside its button how that went, once the server has answered. */
  const save = async (
    section: SettingsSection,
    savedKey: string,
    problemOf: (error: unknown) => ProfileProblem,
    request: () => Promise<void>,
  ) => {
    setSavingSection(section);
    setFeedback(null);
    try {
      await request();
      setFeedback({ section, tone: "success", messageKey: savedKey });
    } catch (error) {
      setFeedback({ section, tone: "danger", ...problemOf(error) });
    } finally {
      setSavingSection(null);
    }
  };

  const saveActions = (section: SettingsSection, onSave: () => Promise<void>) => (
    <>
      {feedback?.section === section ? (
        <FormFeedback tone={feedback.tone}>
          {t(feedback.messageKey, feedback.values ?? {})}
        </FormFeedback>
      ) : null}
      <Button
        type="button"
        onClick={() => void onSave()}
        isLoading={savingSection === section}
        disabled={savingSection !== null}
      >
        {t(`settings.${section}.saveButton`)}
      </Button>
    </>
  );

  const saveProfile = async () => {
    const edited = { displayName, alias, bio, weight, fitnessLevel, trainingFrequency };
    const result = profileChanges(profileQuery.data!, edited, weightUnit, i18n.language);
    if ("problem" in result) {
      setFeedback({ section: "profile", tone: "danger", ...result.problem });
      return;
    }
    await save(
      "profile",
      "settings.profile.savedMessage",
      (error) => profileSaveProblem(apiErrorCode(error)),
      async () => {
        await updateProfile(result.changes);
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: CURRENT_USER_QUERY_KEY }),
          queryClient.invalidateQueries({ queryKey: MEASUREMENTS_QUERY_KEY }),
        ]);
      },
    );
  };

  const savePreferences = () =>
    save(
      "preferences",
      "settings.preferences.saveSuccess",
      () => ({ messageKey: "settings.preferences.saveError" }),
      async () => {
        const saved = await updateUserPreferences({
          language: language as "en" | "de" | "fr" | "es" | "el",
          measurementSystem,
          bodyWeightUnit,
          loadUnit,
        });
        queryClient.setQueryData(["settings", "preferences"], saved);
        await loadLanguageTranslations(saved.language);
        await i18n.changeLanguage(saved.language);
      },
    );

  const saveVibeform = () =>
    save(
      "vibeform",
      "settings.vibeform.savedMessage",
      () => ({ messageKey: "settings.vibeform.saveError" }),
      async () => {
        await updateMyVibeformPreferences({
          templateCode: vibeformTemplate,
          bodyProfile: vibeformBodyProfile,
          motionEnabled: vibeformMotionEnabled,
          useBodyMeasurements: vibeformUsesBody,
        });
        await queryClient.invalidateQueries({ queryKey: ["vibeform", "me"] });
      },
    );

  const savePrivacy = () =>
    save(
      "privacy",
      "settings.privacy.savedMessage",
      () => ({ messageKey: "settings.privacy.saveError" }),
      async () => {
        await updatePrivacySettings({
          defaultVisibility: defaultVisibility as "private" | "followers" | "public",
          allowFollowers,
          showEmail,
          showWeight,
          showFitnessLevel,
          showOnLeaderboard,
        });
        await queryClient.invalidateQueries({ queryKey: ["settings", "privacy"] });
      },
    );

  const primaryError =
    profileQuery.isError ||
    preferencesQuery.isError ||
    privacyQuery.isError ||
    twoFactorQuery.isError ||
    vibeformQuery.isError;

  // The panels appear together: one that resolved early must not be painted and
  // then pushed down when a panel above it grows from its loading line into a
  // form (the Lighthouse /settings CLS of ~0.4).
  const panelsLoading =
    profileQuery.isLoading ||
    preferencesQuery.isLoading ||
    privacyQuery.isLoading ||
    twoFactorQuery.isLoading ||
    vibeformQuery.isLoading;

  if (primaryError) {
    return (
      <section className="training-page" data-app-surface="settings">
        <RetryErrorPanel
          message={t("settings.description")}
          retryLabel={t("actions.retry")}
          onRetry={() => {
            void Promise.all([
              profileQuery.refetch(),
              preferencesQuery.refetch(),
              privacyQuery.refetch(),
              twoFactorQuery.refetch(),
              vibeformQuery.refetch(),
            ]);
          }}
          isRetrying={
            profileQuery.isFetching ||
            preferencesQuery.isFetching ||
            privacyQuery.isFetching ||
            twoFactorQuery.isFetching ||
            vibeformQuery.isFetching
          }
        />
      </section>
    );
  }

  return (
    <section className="training-page" aria-labelledby="settings-title" data-app-surface="settings">
      <div>
        <h1 id="settings-title">{t("settings.title")}</h1>
        <p>{t("settings.introDescription")}</p>
      </div>

      {panelsLoading ? (
        <StatusPanel kind="loading">{t("common.loading")}</StatusPanel>
      ) : (
        <div className="training-grid">
          <TrainingPanel title={t("settings.profile.title")}>
            <div className="form">
              <AvatarEditor
                currentAvatarUrl={profileQuery.data?.avatarUrl}
                displayName={displayName}
                username={profileQuery.data?.username ?? ""}
                onChanged={() => profileQuery.refetch()}
              />
              <label className="form-label">
                <span className="form-label-text">{t("settings.profile.displayName")}</span>
                <InputControl
                  value={displayName}
                  onChange={(event) => setDisplayName(event.target.value)}
                />
              </label>
              <label className="form-label">
                <span className="form-label-text">{t("settings.profile.alias")}</span>
                <InputControl value={alias} onChange={(event) => setAlias(event.target.value)} />
              </label>
              <label className="form-label">
                <span className="form-label-text">{t("settings.profile.bio")}</span>
                <TextareaControl value={bio} onChange={(event) => setBio(event.target.value)} />
              </label>
              <UnitField
                label={t("settings.profile.bodyWeight", { unit: bodyWeightUnitLabel(weightUnit) })}
                units={bodyWeightFieldUnits(weightUnit)}
                value={weight}
                onChange={setWeight}
              />
              <label className="form-label">
                <span className="form-label-text">{t("settings.profile.fitnessLevel")}</span>
                <SelectControl
                  value={fitnessLevel}
                  onChange={(event) => setFitnessLevel(event.target.value)}
                >
                  {/* A stored choice can be changed, not taken back. */}
                  <option value="" disabled={Boolean(profileQuery.data?.fitnessLevel)}>
                    {t("common.select")}
                  </option>
                  <option value="beginner">{t("settings.profile.fitnessLevelBeginner")}</option>
                  <option value="intermediate">
                    {t("settings.profile.fitnessLevelIntermediate")}
                  </option>
                  <option value="advanced">{t("settings.profile.fitnessLevelAdvanced")}</option>
                  <option value="elite">{t("settings.profile.fitnessLevelElite")}</option>
                </SelectControl>
              </label>
              <label className="form-label">
                <span className="form-label-text">{t("settings.profile.trainingFrequency")}</span>
                <SelectControl
                  value={trainingFrequency}
                  onChange={(event) => setTrainingFrequency(event.target.value)}
                >
                  <option value="" disabled={Boolean(profileQuery.data?.trainingFrequency)}>
                    {t("common.select")}
                  </option>
                  <option value="rarely">{t("settings.profile.trainingFrequencyRarely")}</option>
                  <option value="1_2_per_week">{t("settings.profile.trainingFrequency1_2")}</option>
                  <option value="3_4_per_week">{t("settings.profile.trainingFrequency3_4")}</option>
                  <option value="5_plus_per_week">
                    {t("settings.profile.trainingFrequency5Plus")}
                  </option>
                </SelectControl>
              </label>
              {saveActions("profile", saveProfile)}
              <DateOfBirthSetting
                dateOfBirth={profileQuery.data?.dateOfBirth}
                onSaved={() =>
                  setFeedback({
                    section: "profile",
                    tone: "success",
                    messageKey: "settings.profile.dateOfBirth.saved",
                  })
                }
              />
            </div>
          </TrainingPanel>

          <TrainingPanel title={t("settings.preferences.title")}>
            <div className="form">
              <label className="form-label">
                <span className="form-label-text">{t("settings.preferences.language")}</span>
                <SelectControl
                  value={language}
                  onChange={(event) => setLanguage(event.target.value)}
                >
                  <option value="en">English</option>
                  <option value="de">Deutsch</option>
                  <option value="fr">Français</option>
                  <option value="es">Español</option>
                  <option value="el">Ελληνικά</option>
                </SelectControl>
              </label>
              <label className="form-label">
                <span className="form-label-text">{t("settings.preferences.units")}</span>
                <SelectControl
                  value={measurementSystem}
                  onChange={(event) => {
                    const system = event.target.value as MeasurementSystem;
                    setMeasurementSystem(system);
                    setBodyWeightUnit(loadUnitFor(system));
                    setLoadUnit(loadUnitFor(system));
                  }}
                >
                  <option value="metric">{t("settings.preferences.systemMetric")}</option>
                  <option value="imperial">{t("settings.preferences.systemImperial")}</option>
                </SelectControl>
              </label>
              <label className="form-label">
                <span className="form-label-text">{t("settings.preferences.bodyWeightUnit")}</span>
                <SelectControl
                  value={bodyWeightUnit}
                  onChange={(event) => setBodyWeightUnit(event.target.value as BodyWeightUnit)}
                >
                  {BODY_WEIGHT_UNITS.map((unit) => (
                    <option key={unit} value={unit}>
                      {bodyWeightUnitLabel(unit)}
                    </option>
                  ))}
                </SelectControl>
              </label>
              <label className="form-label">
                <span className="form-label-text">{t("settings.preferences.loadUnit")}</span>
                <SelectControl
                  value={loadUnit}
                  onChange={(event) => setLoadUnit(event.target.value as LoadUnit)}
                >
                  {LOAD_UNITS.map((unit) => (
                    <option key={unit} value={unit}>
                      {unit}
                    </option>
                  ))}
                </SelectControl>
              </label>
              {saveActions("preferences", savePreferences)}
            </div>
          </TrainingPanel>

          <TrainingPanel title={t("settings.vibeform.title")}>
            <div className="form">
              {vibeformQuery.data && previewReady ? (
                <Suspense fallback={VIBEFORM_PREVIEW_PLACEHOLDER}>
                  <VibeformRenderer
                    profile={{
                      ...vibeformQuery.data,
                      preferences: {
                        ...vibeformQuery.data.preferences,
                        templateCode: vibeformTemplate,
                        bodyProfile: vibeformBodyProfile,
                        motionEnabled: vibeformMotionEnabled,
                      },
                    }}
                    className="vibeform-preview"
                  />
                </Suspense>
              ) : (
                VIBEFORM_PREVIEW_PLACEHOLDER
              )}
              <label className="form-label">
                <span className="form-label-text">{t("settings.vibeform.template")}</span>
                <SelectControl
                  value={vibeformTemplate}
                  onChange={(event) =>
                    setVibeformTemplate(event.target.value as VibeformTemplateCode)
                  }
                >
                  {VIBEFORM_TEMPLATE_CODES.map((code) => (
                    <option key={code} value={code}>
                      {t(`settings.vibeform.templates.${code}`)}
                    </option>
                  ))}
                </SelectControl>
              </label>
              <label className="form-label">
                <span className="form-label-text">{t("settings.vibeform.bodyProfile")}</span>
                <SelectControl
                  value={vibeformBodyProfile}
                  onChange={(event) =>
                    setVibeformBodyProfile(
                      event.target.value as "shoulder-dominant" | "balanced" | "hip-dominant",
                    )
                  }
                >
                  <option value="shoulder-dominant">
                    {t("settings.vibeform.bodyProfiles.shoulderDominant")}
                  </option>
                  <option value="balanced">{t("settings.vibeform.bodyProfiles.balanced")}</option>
                  <option value="hip-dominant">
                    {t("settings.vibeform.bodyProfiles.hipDominant")}
                  </option>
                </SelectControl>
              </label>
              <Switch
                label={t("settings.vibeform.motion")}
                checked={vibeformMotionEnabled}
                onChange={(event) => setVibeformMotionEnabled(event.target.checked)}
              />
              <Switch
                label={t("settings.vibeform.useBodyMeasurements")}
                checked={vibeformUsesBody}
                onChange={(event) => setVibeformUsesBody(event.target.checked)}
              />
              <p>{t("settings.vibeform.description")}</p>
              {saveActions("vibeform", saveVibeform)}
            </div>
          </TrainingPanel>

          <TrainingPanel title={t("settings.privacy.title")}>
            <div className="form">
              <label className="form-label">
                <span className="form-label-text">{t("settings.privacy.defaultVisibility")}</span>
                <SelectControl
                  value={defaultVisibility}
                  onChange={(event) => setDefaultVisibility(event.target.value)}
                >
                  <option value="private">{t("visibility.labels.private")}</option>
                  <option value="followers">{t("visibility.labels.followers")}</option>
                  <option value="public">{t("visibility.labels.public")}</option>
                </SelectControl>
              </label>
              <Switch
                label={t("settings.privacy.allowFollowers")}
                checked={allowFollowers}
                onChange={(event) => setAllowFollowers(event.target.checked)}
              />
              <Switch
                label={t("settings.privacy.showEmail")}
                checked={showEmail}
                onChange={(event) => setShowEmail(event.target.checked)}
              />
              <Switch
                label={t("settings.privacy.showWeight")}
                checked={showWeight}
                onChange={(event) => setShowWeight(event.target.checked)}
              />
              <Switch
                label={t("settings.privacy.showFitnessLevel")}
                checked={showFitnessLevel}
                onChange={(event) => setShowFitnessLevel(event.target.checked)}
              />
              <p className="typography-supporting text-secondary">
                {t("settings.privacy.profileFieldsHelp")}
              </p>
              <Switch
                label={t("settings.privacy.showOnLeaderboard")}
                checked={showOnLeaderboard}
                onChange={(event) => setShowOnLeaderboard(event.target.checked)}
              />
              {saveActions("privacy", savePrivacy)}
              <Button type="button" variant="secondary" onClick={() => setManagingConsent(true)}>
                {t("trackingConsent.manage")}
              </Button>
            </div>
          </TrainingPanel>

          <TrainingPanel title={t("settings.dataExport.title")}>
            <div className="form">
              <p>{t("settings.dataExport.description")}</p>
              <p>
                {t("settings.dataExport.rights")}{" "}
                <Link to="/privacy">{t("settings.dataExport.privacyLink")}</Link>
              </p>
              <DataExportButton />
            </div>
          </TrainingPanel>

          <TrainingPanel title={t("cookie.actions.managePreferences")}>
            <CookiePreferences />
          </TrainingPanel>

          {/* Last: these load on their own, so they must not push another panel down. */}
          <LateTrainingPanel title={t("settings.security.title")}>
            <TrainingPanel title={t("settings.security.title")}>
              <TwoFactorManagement
                enabled={twoFactorQuery.data?.enabled ?? false}
                onStatusChanged={() => twoFactorQuery.refetch()}
              />
            </TrainingPanel>
          </LateTrainingPanel>

          <LateTrainingPanel title={t("measurements.title")}>
            <MeasurementsPanel />
          </LateTrainingPanel>
        </div>
      )}
      {managingConsent ? (
        <Suspense fallback={null}>
          <TrackingConsentDialog onClose={() => setManagingConsent(false)} />
        </Suspense>
      ) : null}
    </section>
  );
};

export default Settings;
