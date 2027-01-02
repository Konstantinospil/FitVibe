import type React from "react";
import { useEffect, useRef, useState } from "react";
import { NavLink, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Avatar,
  Button,
  Checkbox,
  InputField,
  PasswordField,
  SelectField,
  TextLink,
} from "@fitvibe/ui";
import AuthPageLayout from "../components/AuthPageLayout";
import { PasswordStrengthFeedback } from "../components/PasswordStrengthFeedback";
import { FormFeedback, FormStack } from "../components/composites/FormStack";
import { StatusPanel } from "../components/composites/StatusPanel";
import { ImageFilePicker } from "../components/composites/ImageFilePicker";
import { UnitField } from "../components/composites/UnitField";
import { readImagePreview, type ImageFileProblem } from "../lib/media/imageFile";
import {
  completeRegistration,
  getRegistrationIntent,
  getRegistrationOptions,
  type RegistrationOptions,
} from "../services/api";
import { useRequiredFieldValidation } from "../hooks/useRequiredFieldValidation";
import { ACCOUNT_LIMITS } from "../config/account";
import {
  bodyWeightFieldUnits,
  bodyWeightKg,
  bodyWeightText,
  bodyWeightUnitLabel,
  formatBodyWeight,
  type BodyWeightUnit,
} from "../lib/units/bodyWeight";
import { formatHeight, heightCm, heightText, heightUnits } from "../lib/units/height";
import { loadUnitFor, type MeasurementSystem } from "../lib/units/load";
import { dateOfBirthBounds, isDateOfBirthInRange } from "../lib/account/dateOfBirth";

const AVATAR_PROBLEM_KEYS: Record<ImageFileProblem, string> = {
  invalidType: "auth.register.avatarInvalidType",
  tooLarge: "auth.register.avatarTooLarge",
};

/** Body weight units per system; the first is the default (ADR-087). */
const SYSTEM_WEIGHT_UNITS: Record<MeasurementSystem, readonly BodyWeightUnit[]> = {
  metric: ["kg"],
  imperial: ["lb", "st"],
};

type LinkState = "checking" | "ready" | "invalid" | "expired" | "done";

function usernameFromEmail(email: string): string {
  return email
    .split("@")[0]
    .replace(/[^a-zA-Z0-9_.-]/g, "_")
    .slice(0, ACCOUNT_LIMITS.aliasMaxLength);
}

function errorCodeOf(err: unknown): string | undefined {
  if (err && typeof err === "object" && "response" in err) {
    const response = (err as { response?: { data?: { error?: { code?: string } } } }).response;
    return response?.data?.error?.code;
  }
  return undefined;
}

function errorMessageOf(err: unknown): string | undefined {
  if (err && typeof err === "object" && "response" in err) {
    const response = (err as { response?: { data?: { error?: { message?: string } } } }).response;
    return response?.data?.error?.message;
  }
  return undefined;
}

/**
 * Step 2 of email-first registration (ADR-039). Reached from the link in the
 * "finish creating your account" email; the address comes from the link.
 */
const CompleteRegistration: React.FC = () => {
  const { t, i18n } = useTranslation();
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const formRef = useRef<HTMLFormElement>(null);
  useRequiredFieldValidation(formRef, t);

  const [linkState, setLinkState] = useState<LinkState>("checking");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [system, setSystem] = useState<MeasurementSystem | "">("");
  const [weightUnit, setWeightUnit] = useState<BodyWeightUnit>("kg");
  const [weight, setWeight] = useState("");
  const [height, setHeight] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [gender, setGender] = useState("");
  const [activityIntensity, setActivityIntensity] = useState("");
  const [registrationOptions, setRegistrationOptions] = useState<RegistrationOptions | null>(null);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [passwordWarning, setPasswordWarning] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!token) {
      setLinkState("invalid");
      return;
    }
    void getRegistrationIntent(token)
      .then((intent) => {
        if (!active) {
          return;
        }
        setEmail(intent.email);
        setUsername((current) => current || usernameFromEmail(intent.email));
        setLinkState("ready");
      })
      .catch((err: unknown) => {
        if (active) {
          setLinkState(errorCodeOf(err) === "AUTH_TOKEN_EXPIRED" ? "expired" : "invalid");
        }
      });
    return () => {
      active = false;
    };
  }, [token]);

  useEffect(() => {
    let active = true;
    void getRegistrationOptions()
      .then((options) => {
        if (active) {
          setRegistrationOptions(options);
        }
      })
      .catch(() => {
        if (active) {
          setError(t("auth.register.optionsLoadError"));
        }
      });
    return () => {
      active = false;
    };
  }, [t]);

  const handleAvatarSelection = (file: File) => {
    readImagePreview(file).then(setAvatarPreview, () => setAvatarPreview(null));
    setAvatarFile(file);
    setError(null);
  };

  // What was typed stays the same weight and height in the other units.
  const chooseWeightUnit = (unit: BodyWeightUnit) => {
    setWeight(bodyWeightText(bodyWeightKg(weight, weightUnit), unit));
    setWeightUnit(unit);
  };
  const chooseSystem = (next: MeasurementSystem) => {
    if (system) {
      setHeight(heightText(heightCm(height, system), next));
    }
    chooseWeightUnit(loadUnitFor(next));
    setSystem(next);
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    if (
      !name.trim() ||
      !system ||
      !weight.trim() ||
      !dateOfBirth ||
      !gender ||
      !activityIntensity ||
      !password ||
      !confirmPassword
    ) {
      setError(t("auth.register.fillAllFields"));
      return;
    }

    if (!registrationOptions) {
      setError(t("auth.register.optionsLoadError"));
      return;
    }

    const { minKg, maxKg } = registrationOptions.weight;
    const weightKg = bodyWeightKg(weight, weightUnit);
    if (weightKg === null || weightKg < minKg || weightKg > maxKg) {
      setError(
        t("auth.register.weightRange", {
          min: formatBodyWeight(minKg, weightUnit, i18n.language, "up"),
          max: formatBodyWeight(maxKg, weightUnit, i18n.language, "down"),
        }),
      );
      return;
    }

    const typedHeight = heightCm(height, system);
    if (height && registrationOptions.height) {
      const { minCm, maxCm } = registrationOptions.height;
      if (typedHeight === null || typedHeight < minCm || typedHeight > maxCm) {
        setError(
          t("auth.register.heightRange", {
            min: formatHeight(minCm, system, i18n.language, "up"),
            max: formatHeight(maxCm, system, i18n.language, "down"),
          }),
        );
        return;
      }
    }

    if (!isDateOfBirthInRange(dateOfBirth, registrationOptions.ages.minimumYears)) {
      setError(t("auth.register.dateOfBirthInvalid"));
      return;
    }

    if (!termsAccepted || !privacyAccepted) {
      setError(t("auth.register.termsRequired"));
      return;
    }

    if (password !== confirmPassword) {
      setError(t("auth.register.passwordMismatch"));
      return;
    }

    // Passwords are evaluated as passphrases, not by mandatory character classes.
    if (
      password.length < ACCOUNT_LIMITS.passwordMinLength ||
      password.length > ACCOUNT_LIMITS.passwordMaxLength
    ) {
      setError(t("validation.passwordMinLength"));
      return;
    }

    const finalUsername = username.trim() || usernameFromEmail(email);
    if (
      finalUsername.length < ACCOUNT_LIMITS.aliasMinLength ||
      finalUsername.length > ACCOUNT_LIMITS.aliasMaxLength ||
      !/^[a-zA-Z0-9_.-]+$/.test(finalUsername)
    ) {
      setError(t("errors.USER_USERNAME_INVALID"));
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        token,
        password,
        username: finalUsername,
        terms_accepted: true,
        profile: {
          display_name: name.trim(),
          measurement_system: system,
          body_weight_unit: weightUnit,
          weight_kg: weightKg,
          ...(typedHeight === null ? {} : { height_cm: typedHeight }),
          date_of_birth: dateOfBirth,
          sex: gender,
          fitness_level: activityIntensity,
        },
      };
      const response = avatarFile
        ? await completeRegistration(payload, avatarFile)
        : await completeRegistration(payload);
      setPasswordWarning(response?.passwordWarning ?? null);
      setLinkState("done");
    } catch (err: unknown) {
      const code = errorCodeOf(err);
      if (code === "AUTH_TOKEN_EXPIRED") {
        setLinkState("expired");
      } else if (code === "AUTH_INVALID_TOKEN") {
        setLinkState("invalid");
      } else {
        setError(code ? t(`errors.${code}`) : errorMessageOf(err) || t("auth.register.error"));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  if (linkState === "checking") {
    return (
      <AuthPageLayout
        title={t("auth.registerComplete.title")}
        description={t("auth.registerComplete.checking")}
      >
        <StatusPanel kind="loading">{t("auth.registerComplete.checking")}</StatusPanel>
      </AuthPageLayout>
    );
  }

  if (linkState === "invalid" || linkState === "expired") {
    const prefix = linkState === "expired" ? "expired" : "invalid";
    return (
      <AuthPageLayout
        title={t(`auth.registerComplete.${prefix}Title`)}
        description={t(`auth.registerComplete.${prefix}Description`)}
      >
        <StatusPanel
          kind="warning"
          actions={
            <TextLink as={NavLink} to="/register">
              {t("auth.registerComplete.restart")}
            </TextLink>
          }
        >
          {t(`auth.registerComplete.${prefix}Description`)}
        </StatusPanel>
      </AuthPageLayout>
    );
  }

  if (linkState === "done") {
    return (
      <AuthPageLayout
        title={t("auth.registerComplete.successTitle")}
        description={t("auth.registerComplete.successDescription")}
      >
        <StatusPanel
          kind="success"
          actions={
            <TextLink as={NavLink} to="/login">
              {t("auth.registerComplete.signIn")}
            </TextLink>
          }
        >
          {t("auth.registerComplete.successDescription")}
        </StatusPanel>
        {passwordWarning ? (
          <FormFeedback tone="warning">
            {t(`passwordStrength.advisory.${passwordWarning}`)}
          </FormFeedback>
        ) : null}
      </AuthPageLayout>
    );
  }

  return (
    <AuthPageLayout
      title={t("auth.registerComplete.title")}
      description={t("auth.registerComplete.description")}
    >
      <FormStack
        ref={formRef}
        onSubmit={(event) => {
          void handleSubmit(event);
        }}
      >
        <InputField
          label={t("auth.register.emailLabel")}
          helperText={t("auth.registerComplete.emailHelp")}
          name="email"
          type="email"
          value={email}
          readOnly
          autoComplete="email"
        />

        <InputField
          label={t("auth.register.nameLabel")}
          name="name"
          type="text"
          placeholder={t("auth.placeholders.name")}
          required
          value={name}
          onChange={(event) => setName(event.target.value)}
          autoComplete="name"
          disabled={isSubmitting}
        />

        <div className="grid grid--gap-sm">
          <div className="flex flex--align-center flex--gap-md flex--wrap">
            <Avatar
              name={name.trim() || username.trim() || t("auth.register.avatarFallback")}
              src={avatarPreview ?? undefined}
              format={avatarPreview ? "photo" : "initials"}
              size="lg"
              status="unknown"
            />
            <div className="grid grid--gap-xs">
              <span className="form-label-text">{t("auth.register.photoLabel")}</span>
              <span className="text-sm text-muted">{t("auth.register.photoHelp")}</span>
            </div>
          </div>
          <ImageFilePicker
            name="avatar"
            label={avatarFile ? t("auth.register.photoChange") : t("auth.register.photoSelect")}
            onSelect={handleAvatarSelection}
            onReject={(problem) => setError(t(AVATAR_PROBLEM_KEYS[problem]))}
            disabled={isSubmitting}
          />
        </div>

        <SelectField
          label={t("auth.register.unitsLabel")}
          name="measurementSystem"
          required
          value={system}
          onChange={(event) => chooseSystem(event.target.value as MeasurementSystem)}
          disabled={isSubmitting}
        >
          <option value="" disabled>
            {t("auth.register.selectPlaceholder")}
          </option>
          <option value="metric">{t("auth.register.unitsMetric")}</option>
          <option value="imperial">{t("auth.register.unitsImperial")}</option>
        </SelectField>

        {system ? (
          <>
            {SYSTEM_WEIGHT_UNITS[system].length > 1 ? (
              <SelectField
                label={t("auth.register.bodyWeightUnitLabel")}
                name="bodyWeightUnit"
                value={weightUnit}
                onChange={(event) => chooseWeightUnit(event.target.value as BodyWeightUnit)}
                disabled={isSubmitting}
              >
                {SYSTEM_WEIGHT_UNITS[system].map((unit) => (
                  <option key={unit} value={unit}>
                    {bodyWeightUnitLabel(unit)}
                  </option>
                ))}
              </SelectField>
            ) : null}
            <UnitField
              label={t("auth.register.weightIn", { unit: bodyWeightUnitLabel(weightUnit) })}
              units={bodyWeightFieldUnits(weightUnit)}
              value={weight}
              onChange={setWeight}
              required
              disabled={isSubmitting}
            />
            {registrationOptions?.height ? (
              <UnitField
                label={t("auth.register.heightIn", { unit: heightUnits(system).join(", ") })}
                units={heightUnits(system)}
                value={height}
                onChange={setHeight}
                disabled={isSubmitting}
              />
            ) : null}
          </>
        ) : null}

        <InputField
          label={t("auth.register.dateOfBirthLabel")}
          helperText={
            registrationOptions
              ? t("auth.register.dateOfBirthHelp", {
                  adultAge: registrationOptions.ages.adultYears,
                })
              : undefined
          }
          name="dateOfBirth"
          type="date"
          min={dateOfBirthBounds(registrationOptions?.ages.minimumYears).min}
          max={dateOfBirthBounds(registrationOptions?.ages.minimumYears).max}
          required
          value={dateOfBirth}
          onChange={(event) => setDateOfBirth(event.target.value)}
          disabled={isSubmitting}
        />

        <SelectField
          label={t("auth.register.genderLabel")}
          name="gender"
          required
          value={gender}
          onChange={(event) => setGender(event.target.value)}
          disabled={isSubmitting}
        >
          <option value="">{t("auth.register.selectPlaceholder")}</option>
          {registrationOptions?.genders.map((option) => (
            <option key={option.code} value={option.code}>
              {option.description}
            </option>
          ))}
        </SelectField>

        <SelectField
          label={t("auth.register.activityIntensityLabel")}
          helperText={t("auth.register.activityIntensityHelp")}
          name="activityIntensity"
          required
          value={activityIntensity}
          onChange={(event) => setActivityIntensity(event.target.value)}
          disabled={isSubmitting}
        >
          <option value="">{t("auth.register.selectPlaceholder")}</option>
          {registrationOptions?.fitnessLevels.map((option) => (
            <option key={option.code} value={option.code}>
              {option.description}
            </option>
          ))}
        </SelectField>

        <InputField
          id="register-username"
          label={t("auth.register.usernameLabel")}
          helperText={t("auth.register.usernameHelp")}
          name="username"
          type="text"
          placeholder={t("auth.placeholders.username")}
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          autoComplete="username"
          disabled={isSubmitting}
          minLength={ACCOUNT_LIMITS.aliasMinLength}
          maxLength={ACCOUNT_LIMITS.aliasMaxLength}
          pattern="[a-zA-Z0-9_.\-]+"
        />

        <PasswordField
          id="register-password"
          label={t("auth.register.passwordLabel")}
          name="password"
          placeholder={t("auth.placeholders.password")}
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          autoComplete="new-password"
          disabled={isSubmitting}
          showPasswordLabel={t("auth.showPassword")}
          hidePasswordLabel={t("auth.hidePassword")}
        />
        <PasswordStrengthFeedback password={password} />

        <PasswordField
          id="register-confirm-password"
          label={t("auth.register.confirmPasswordLabel")}
          name="confirmPassword"
          placeholder={t("auth.placeholders.confirmPassword")}
          required
          value={confirmPassword}
          onChange={(event) => setConfirmPassword(event.target.value)}
          autoComplete="new-password"
          disabled={isSubmitting}
          showPasswordLabel={t("auth.showPassword")}
          hidePasswordLabel={t("auth.hidePassword")}
        />

        <Checkbox
          checked={termsAccepted}
          onChange={(event) => setTermsAccepted(event.target.checked)}
          disabled={isSubmitting}
          error={error && !termsAccepted ? t("auth.register.termsRequired") : undefined}
          label={
            <span>
              {t("auth.register.acceptTerms")}{" "}
              <TextLink
                as={NavLink}
                to="/terms"
                target="_blank"
                rel="noopener noreferrer"
                onClick={(event) => event.stopPropagation()}
              >
                {t("auth.register.termsLink")}
              </TextLink>
            </span>
          }
        />

        <Checkbox
          checked={privacyAccepted}
          onChange={(event) => setPrivacyAccepted(event.target.checked)}
          disabled={isSubmitting}
          label={
            <span>
              {t("auth.register.acceptTerms")}{" "}
              <TextLink
                as={NavLink}
                to="/privacy"
                target="_blank"
                rel="noopener noreferrer"
                onClick={(event) => event.stopPropagation()}
              >
                {t("auth.register.privacyLink")}
              </TextLink>
            </span>
          }
        />

        {error ? <FormFeedback tone="danger">{error}</FormFeedback> : null}

        <Button type="submit" fullWidth isLoading={isSubmitting} disabled={isSubmitting}>
          {isSubmitting ? t("auth.register.submitting") : t("auth.register.submit")}
        </Button>
      </FormStack>
    </AuthPageLayout>
  );
};

export default CompleteRegistration;
