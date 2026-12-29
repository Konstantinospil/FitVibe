import type React from "react";
import { useId, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, InputControl } from "@fitvibe/ui";
import { useTranslation } from "react-i18next";
import { ConfirmDialog } from "../ConfirmDialog";
import { FormFeedback, FormStack } from "../composites/FormStack";
import { dateOfBirthBounds, isDateOfBirthInRange } from "../../lib/account/dateOfBirth";
import { CURRENT_USER_QUERY_KEY } from "../../lib/auth/useCurrentUserId";
import {
  apiErrorCode,
  getRegistrationOptions,
  setDateOfBirth,
  type UserProfile,
} from "../../services/api";

const ALREADY_SET_CODE = "E.USER.DATE_OF_BIRTH_ALREADY_SET";
const VALIDATION_CODE = "E.VALIDATION_ERROR";

interface DateOfBirthSettingProps {
  /** The saved date (`YYYY-MM-DD`), or null when the account has none. */
  dateOfBirth: string | null | undefined;
  onSaved?: (profile: UserProfile) => void;
}

/**
 * Set-once date of birth in Settings (US-24.1-AC01). An account without
 * one can add it once, after a confirmation; afterwards it is read-only, and
 * only an admin can correct it.
 */
export const DateOfBirthSetting: React.FC<DateOfBirthSettingProps> = ({ dateOfBirth, onSaved }) => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [value, setValue] = useState("");
  const [invalid, setInvalid] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const helpId = useId();
  const errorId = useId();

  const minimumAge = useQuery({
    queryKey: ["registration-options"],
    queryFn: getRegistrationOptions,
    enabled: !dateOfBirth,
  }).data?.ages.minimumYears;

  const save = useMutation({
    mutationFn: (date: string) => setDateOfBirth(date),
    onSuccess: async (profile) => {
      queryClient.setQueryData(CURRENT_USER_QUERY_KEY, profile);
      setConfirming(false);
      onSaved?.(profile);
      await queryClient.invalidateQueries({ queryKey: CURRENT_USER_QUERY_KEY });
    },
  });

  if (dateOfBirth) {
    return (
      <FormStack as="div">
        <label className="form-label">
          <span className="form-label-text">{t("settings.profile.dateOfBirth.label")}</span>
          <InputControl type="date" value={dateOfBirth} readOnly aria-describedby={helpId} />
        </label>
        <p id={helpId} className="typography-supporting text-secondary">
          {t("settings.profile.dateOfBirth.locked")}
        </p>
      </FormStack>
    );
  }

  const errorCode = save.isError ? apiErrorCode(save.error) : null;
  const saveError =
    errorCode === ALREADY_SET_CODE
      ? t("settings.profile.dateOfBirth.alreadySet")
      : errorCode === VALIDATION_CODE
        ? t("settings.profile.dateOfBirth.invalid")
        : save.isError
          ? t("settings.profile.dateOfBirth.saveError")
          : null;
  const bounds = dateOfBirthBounds(minimumAge);

  return (
    <FormStack as="div">
      <label className="form-label">
        <span className="form-label-text">{t("settings.profile.dateOfBirth.label")}</span>
        <InputControl
          type="date"
          name="dateOfBirth"
          min={bounds.min}
          max={bounds.max}
          value={value}
          variant={invalid ? "error" : "default"}
          aria-invalid={invalid ? "true" : undefined}
          aria-describedby={invalid ? `${errorId} ${helpId}` : helpId}
          onChange={(event) => {
            setValue(event.target.value);
            setInvalid(false);
          }}
        />
      </label>
      {invalid ? (
        <FormFeedback id={errorId}>{t("settings.profile.dateOfBirth.invalid")}</FormFeedback>
      ) : null}
      <p id={helpId} className="typography-supporting text-secondary">
        {t("settings.profile.dateOfBirth.help")}
      </p>
      <Button
        type="button"
        fullWidth
        onClick={() => {
          if (!isDateOfBirthInRange(value, minimumAge)) {
            setInvalid(true);
            return;
          }
          save.reset();
          setConfirming(true);
        }}
      >
        {t("settings.profile.dateOfBirth.save")}
      </Button>
      <ConfirmDialog
        isOpen={confirming}
        title={t("settings.profile.dateOfBirth.confirmTitle")}
        message={t("settings.profile.dateOfBirth.confirmMessage")}
        confirmLabel={t("settings.profile.dateOfBirth.confirm")}
        isConfirming={save.isPending}
        error={saveError}
        onConfirm={() => save.mutate(value)}
        onCancel={() => setConfirming(false)}
      />
    </FormStack>
  );
};
