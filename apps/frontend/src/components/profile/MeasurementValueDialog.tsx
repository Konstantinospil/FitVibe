import type React from "react";
import { useId, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Button, InputControl } from "@fitvibe/ui";
import { FormActions, FormFeedback, FormStack } from "../composites/FormStack";
import { UnitField } from "../composites/UnitField";
import { Modal } from "../composites/Modal";
import { bodyWeightFieldUnits } from "../../lib/units/bodyWeight";
import { TRAINING_DATA_CONFIG } from "../../config/trainingSurfaces";
import { CURRENT_USER_QUERY_KEY } from "../../lib/auth/useCurrentUserId";
import {
  formatMeasuredOn,
  formatMeasurement,
  inStones,
  measurementUnit,
  toStoredMeasurement,
  type AthleteUnits,
} from "../../lib/measurements/format";
import { localDateKey, localDateTimeToIso } from "../../lib/scheduling/sessionSchedule";
import { MEASUREMENTS_QUERY_KEY } from "../../lib/measurements/queryKey";
import {
  addMeasurementValue,
  listMeasurementValues,
  type MeasurementAttribute,
  type MeasurementCategory,
} from "../../services/api";

/** The profile's weight field reads this definition's latest value. */
const BODY_WEIGHT_KEY = "weight_kg";

/** An earlier day is stored at its local noon, so no time zone moves it to another day. */
const EARLIER_DAY_TIME = "12:00";

interface MeasurementValueDialogProps {
  category: MeasurementCategory;
  attribute: MeasurementAttribute;
  units: AthleteUnits;
  /** The local day to start with; today without it. */
  day?: string;
  onClose: () => void;
}

/** Records a value for one measurement and shows what was recorded before (US-21.2). */
export const MeasurementValueDialog: React.FC<MeasurementValueDialogProps> = ({
  category,
  attribute,
  units,
  day,
  onClose,
}) => {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const today = localDateKey(new Date());
  const [value, setValue] = useState("");
  const [date, setDate] = useState(day ?? today);
  const [invalid, setInvalid] = useState(false);
  const helpId = useId();

  const { minValue: min, maxValue: max } = attribute;
  const kind = { ...attribute, category };
  const unit = measurementUnit(kind, units);
  const show = (number: number, mode?: "up" | "down") =>
    formatMeasurement(kind, number, units, i18n.language, mode);
  const range =
    min !== null && max !== null
      ? t("measurements.range", { min: show(min, "up"), max: show(max, "down") })
      : t("measurements.unit", { unit });

  const history = useQuery({
    queryKey: [...MEASUREMENTS_QUERY_KEY, "history", category, attribute.id],
    queryFn: () =>
      listMeasurementValues(category, attribute.id, TRAINING_DATA_CONFIG.measurementHistoryLimit),
  });

  const save = useMutation({
    mutationFn: (valueNumber: number) =>
      addMeasurementValue(category, attribute.id, {
        valueNumber,
        // Without a time the server records the value as measured now.
        measuredAt:
          date === today ? undefined : (localDateTimeToIso(date, EARLIER_DAY_TIME) ?? undefined),
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: MEASUREMENTS_QUERY_KEY }),
        queryClient.invalidateQueries({ queryKey: ["vibeform", "me"] }),
        ...(attribute.key === BODY_WEIGHT_KEY
          ? [queryClient.invalidateQueries({ queryKey: CURRENT_USER_QUERY_KEY })]
          : []),
      ]);
      onClose();
    },
  });

  const change = (next: string) => {
    setValue(next);
    setInvalid(false);
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const number = toStoredMeasurement(kind, value, units);
    if (number === null) {
      setInvalid(true);
      return;
    }
    const outside =
      (min !== null && number < min) || (max !== null && number > max) || !date || date > today;
    setInvalid(outside);
    if (!outside) {
      save.mutate(number);
    }
  };

  return (
    <Modal open width="md" title={attribute.label} onClose={onClose}>
      <FormStack as="div">
        <FormStack onSubmit={submit} noValidate>
          {inStones(kind, units) ? (
            <UnitField
              label={t("measurements.value", { unit })}
              units={bodyWeightFieldUnits("st")}
              value={value}
              onChange={change}
              invalid={invalid}
              describedBy={helpId}
            />
          ) : (
            <label className="form-label">
              <span className="form-label-text">{t("measurements.value", { unit })}</span>
              <InputControl
                type="number"
                inputMode="decimal"
                step="any"
                value={value}
                variant={invalid ? "error" : "default"}
                aria-invalid={invalid ? "true" : undefined}
                aria-describedby={helpId}
                onChange={(event) => change(event.target.value)}
              />
            </label>
          )}
          <p id={helpId} className="typography-supporting text-secondary">
            {range}
          </p>
          <label className="form-label">
            <span className="form-label-text">{t("measurements.date")}</span>
            <InputControl
              type="date"
              max={today}
              value={date}
              onChange={(event) => {
                setDate(event.target.value);
                setInvalid(false);
              }}
            />
          </label>
          {invalid ? (
            <FormFeedback tone="danger">{t("measurements.invalid", { range })}</FormFeedback>
          ) : null}
          {save.isError ? (
            <FormFeedback tone="danger">{t("measurements.saveError")}</FormFeedback>
          ) : null}
          <FormActions>
            <Button type="submit" disabled={save.isPending}>
              {t("measurements.save")}
            </Button>
          </FormActions>
        </FormStack>

        <h3 className="typography-card-title">{t("measurements.history")}</h3>
        {history.isError ? (
          <FormFeedback tone="danger">{t("measurements.historyError")}</FormFeedback>
        ) : history.data?.length ? (
          <ul className="stack-list">
            {history.data.map((entry) => (
              <li key={`${entry.measuredAt}-${entry.valueNumber}`}>
                {t("measurements.entry", {
                  value: show(entry.valueNumber),
                  date: formatMeasuredOn(entry.measuredAt, i18n.language),
                })}
              </li>
            ))}
          </ul>
        ) : (
          <p className="typography-supporting text-secondary">
            {history.isLoading ? t("common.loading") : t("measurements.noValue")}
          </p>
        )}
      </FormStack>
    </Modal>
  );
};
