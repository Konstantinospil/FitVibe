import type React from "react";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Button } from "@fitvibe/ui";
import OptionSwitch from "../composites/OptionSwitch";
import { RetryErrorPanel, StatusPanel } from "../composites/StatusPanel";
import { TrainingPanel, TrainingSummaryCard } from "../composites/TrainingSurface";
import { MeasurementPickerDialog } from "./MeasurementPickerDialog";
import { MeasurementValueDialog } from "./MeasurementValueDialog";
import { ProgressPhotos } from "../tracking/ProgressPhotos";
import { WeightImportDialog } from "../tracking/WeightImportDialog";
import { useLoadUnit } from "../../hooks/useLoadUnit";
import { formatMeasuredOn, formatMeasurement } from "../../lib/measurements/format";
import { MEASUREMENTS_QUERY_KEY } from "../../lib/measurements/queryKey";
import { localDateKey } from "../../lib/scheduling/sessionSchedule";
import { dayBounds } from "../../lib/tracking/tracking";
import {
  listEnabledMeasurementAttributes,
  type MeasurementAttribute,
  type MeasurementCategory,
} from "../../services/api";

const CATEGORIES: readonly MeasurementCategory[] = ["bio", "perf"];

export interface MeasurementsPanelProps {
  /** Shows the values up to this local day and records for it; without it, today. */
  day?: string;
}

/** The athlete's chosen measurements with their latest values (E21). */
export const MeasurementsPanel: React.FC<MeasurementsPanelProps> = ({ day }) => {
  const { t, i18n } = useTranslation();
  const units = useLoadUnit();
  const [category, setCategory] = useState<MeasurementCategory>("bio");
  const [editing, setEditing] = useState<MeasurementAttribute | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [importing, setImporting] = useState(false);
  const asOf = day && day < localDateKey(new Date()) ? dayBounds(day).to : undefined;

  const measurements = useQuery({
    queryKey: [...MEASUREMENTS_QUERY_KEY, "enabled", category, i18n.language, asOf],
    queryFn: () => listEnabledMeasurementAttributes(category, i18n.language, asOf),
  });

  const latest = (attribute: MeasurementAttribute) =>
    attribute.latestValue
      ? t("measurements.entry", {
          value: formatMeasurement(
            { ...attribute, category },
            attribute.latestValue.valueNumber,
            units,
            i18n.language,
          ),
          date: formatMeasuredOn(attribute.latestValue.measuredAt, i18n.language),
        })
      : t("measurements.noValue");

  return (
    <TrainingPanel
      title={t("measurements.title")}
      footer={
        <>
          <Button type="button" variant="secondary" fullWidth onClick={() => setChoosing(true)}>
            {t("measurements.choose")}
          </Button>
          <Button type="button" variant="secondary" fullWidth onClick={() => setImporting(true)}>
            {t("weightImport.title")}
          </Button>
        </>
      }
    >
      <OptionSwitch
        options={CATEGORIES}
        value={category}
        onChange={setCategory}
        label={t("measurements.category")}
        optionLabel={(option) => t(`measurements.categories.${option}`)}
      />
      {measurements.isError ? (
        <RetryErrorPanel
          message={t("measurements.loadError")}
          retryLabel={t("actions.retry")}
          onRetry={() => void measurements.refetch()}
          isRetrying={measurements.isFetching}
        />
      ) : !measurements.data || !units.ready ? (
        <StatusPanel kind="loading">{t("common.loading")}</StatusPanel>
      ) : measurements.data.length === 0 ? (
        <div className="training-empty">{t("measurements.empty")}</div>
      ) : (
        <ul className="stack-list">
          {measurements.data.map((attribute) => (
            <li key={attribute.id}>
              <TrainingSummaryCard
                title={attribute.label}
                supporting={latest(attribute)}
                trailing={
                  attribute.derivedOperator ? (
                    <span className="typography-supporting text-secondary">
                      {t("measurements.calculated")}
                    </span>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      aria-label={t("measurements.addFor", { name: attribute.label })}
                      onClick={() => setEditing(attribute)}
                    >
                      {t("measurements.add")}
                    </Button>
                  )
                }
              />
            </li>
          ))}
        </ul>
      )}
      {/* A new day starts on its own first page. */}
      {category === "bio" ? <ProgressPhotos key={day} day={day} /> : null}
      {editing ? (
        <MeasurementValueDialog
          category={category}
          attribute={editing}
          units={units}
          day={day}
          onClose={() => setEditing(null)}
        />
      ) : null}
      {choosing ? (
        <MeasurementPickerDialog
          category={category}
          units={units}
          onClose={() => setChoosing(false)}
        />
      ) : null}
      {importing ? <WeightImportDialog onClose={() => setImporting(false)} /> : null}
    </TrainingPanel>
  );
};
