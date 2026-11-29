import type React from "react";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Button, MetricCard } from "@fitvibe/ui";
import { TrainingPanel, TrainingSummaryCard } from "../components/composites/TrainingSurface";
import { RetryErrorPanel, StatusPanel } from "../components/composites/StatusPanel";
import { FormFeedback } from "../components/composites/FormStack";
import OptionSwitch from "../components/composites/OptionSwitch";
import TrendBarChart, { type TrendBarDatum } from "../components/composites/TrendBarChart";
import { TRAINING_TIME_UNITS } from "../config/trainingSurfaces";
import { useLoadUnit } from "../hooks/useLoadUnit";
import { fromStoredKg, type LoadUnit } from "../lib/units/load";
import { fillTrendBuckets } from "../lib/progress/trends";
import {
  INSIGHTS_DEFAULT_GROUPING,
  INSIGHTS_DEFAULT_PERIOD,
  progressQueryKeys,
} from "../lib/progress/queries";
import {
  PROGRESS_PERIODS,
  TREND_GROUPINGS,
  exportProgress,
  getPersonalRecords,
  getPointsBalance,
  getProgressSummary,
  getProgressTrends,
  type PersonalRecord,
  type ProgressPeriod,
  type TrendGroupBy,
} from "../services/api";
import { downloadBlob } from "../utils/downloadBlob";
import { logger } from "../utils/logger";

type TrendMeasure = "sessions" | "volume";
const TREND_MEASURES: readonly TrendMeasure[] = ["sessions", "volume"];

/** Volume reads as whole kilograms or pounds; a single load keeps one decimal. */
const VOLUME_DECIMALS = 0;
const LOAD_DECIMALS = 1;

/*
 * Every Insights query refetches when the page opens, so a workout saved a
 * moment ago shows at once (FR-007: analytics update when new data arrives).
 */
const freshOnOpen = { refetchOnMount: "always" } as const;

const Insights: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { unit } = useLoadUnit();
  const [period, setPeriod] = useState<ProgressPeriod>(INSIGHTS_DEFAULT_PERIOD);
  const [grouping, setGrouping] = useState<TrendGroupBy>(INSIGHTS_DEFAULT_GROUPING);
  const [measure, setMeasure] = useState<TrendMeasure>("sessions");

  const summary = useQuery({
    queryKey: progressQueryKeys.summary(period),
    queryFn: () => getProgressSummary(period),
    ...freshOnOpen,
  });
  const trends = useQuery({
    queryKey: progressQueryKeys.trends(period, grouping),
    queryFn: () => getProgressTrends(period, grouping),
    ...freshOnOpen,
  });
  const records = useQuery({
    queryKey: progressQueryKeys.records(),
    queryFn: getPersonalRecords,
    ...freshOnOpen,
  });
  const points = useQuery({
    queryKey: progressQueryKeys.points(),
    queryFn: getPointsBalance,
    ...freshOnOpen,
  });

  const csvExport = useMutation({
    mutationFn: () => exportProgress(period, grouping),
    onSuccess: (blob) => downloadBlob(blob, `progress-report-${period}d-${grouping}.csv`),
    onError: (error) =>
      logger.apiError("Failed to export progress", error, "/api/v1/progress/export", "GET"),
  });

  const number = (value: number, decimals = VOLUME_DECIMALS) =>
    new Intl.NumberFormat(i18n.language, { maximumFractionDigits: decimals }).format(value);
  const load = (kg: number, loadUnit: LoadUnit, decimals = VOLUME_DECIMALS) =>
    t(`insightsSurface.values.${loadUnit}`, {
      value: number(fromStoredKg(kg, loadUnit), decimals),
    });
  const duration = (totalMinutes: number) => {
    const rounded = Math.round(totalMinutes);
    const hours = Math.floor(rounded / TRAINING_TIME_UNITS.minutesPerHour);
    const minutes = rounded % TRAINING_TIME_UNITS.minutesPerHour;
    return hours > 0
      ? t("insightsSurface.values.hoursMinutes", { hours, minutes })
      : t("insightsSurface.values.minutes", { minutes });
  };
  const formatDate = (value: string, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(i18n.language, { ...options, timeZone: "UTC" }).format(new Date(value));
  const recordDate = (value: string) =>
    new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium" }).format(new Date(value));

  const chartData: TrendBarDatum[] = trends.data
    ? fillTrendBuckets(trends.data.data, period, grouping).map((point) => {
        const full = formatDate(point.date, { dateStyle: "medium" });
        return {
          key: point.date,
          label: formatDate(point.date, { day: "numeric", month: "short" }),
          detail: grouping === "week" ? t("insightsSurface.chart.weekOf", { date: full }) : full,
          value: measure === "volume" ? fromStoredKg(point.volume, unit) : point.sessions,
        };
      })
    : [];
  const formatChartValue = (value: number) =>
    measure === "volume"
      ? t(`insightsSurface.values.${unit}`, { value: number(value) })
      : number(value);
  const chartCaption = t(`insightsSurface.chart.${measure}${grouping === "week" ? "Week" : "Day"}`);

  const recordLines = (record: PersonalRecord) =>
    [
      record.heaviest
        ? record.heaviest.reps
          ? t("insightsSurface.records.heaviest", {
              load: load(record.heaviest.weight_kg, unit, LOAD_DECIMALS),
              reps: record.heaviest.reps,
              date: recordDate(record.heaviest.achieved_at),
            })
          : t("insightsSurface.records.heaviestNoReps", {
              load: load(record.heaviest.weight_kg, unit, LOAD_DECIMALS),
              date: recordDate(record.heaviest.achieved_at),
            })
        : null,
      record.most_reps
        ? record.most_reps.weight_kg
          ? t("insightsSurface.records.mostRepsAtLoad", {
              reps: record.most_reps.reps,
              load: load(record.most_reps.weight_kg, unit, LOAD_DECIMALS),
              date: recordDate(record.most_reps.achieved_at),
            })
          : t("insightsSurface.records.mostReps", {
              reps: record.most_reps.reps,
              date: recordDate(record.most_reps.achieved_at),
            })
        : null,
    ].filter((line): line is string => line !== null);

  return (
    <main
      className="training-page insights-surface"
      aria-labelledby="insights-title"
      data-app-surface="insights"
    >
      <div>
        <h1 id="insights-title">{t("insightsSurface.title")}</h1>
        <p>{t("insightsSurface.description")}</p>
      </div>

      <div className="insights-surface__filters">
        <OptionSwitch
          options={PROGRESS_PERIODS}
          value={period}
          onChange={setPeriod}
          label={t("insightsSurface.filters.period")}
          optionLabel={(option) => t(`insightsSurface.periods.${option}`)}
        />
        <Button
          type="button"
          size="sm"
          variant="secondary"
          isLoading={csvExport.isPending}
          onClick={() => csvExport.mutate()}
        >
          {t("insightsSurface.actions.export")}
        </Button>
        {csvExport.isError ? (
          <FormFeedback tone="danger">{t("insightsSurface.errors.export")}</FormFeedback>
        ) : null}
      </div>

      <TrainingPanel title={t("insightsSurface.sections.totals")}>
        {summary.isError ? (
          <RetryErrorPanel
            message={t("insightsSurface.errors.summary")}
            retryLabel={t("actions.retry")}
            onRetry={() => void summary.refetch()}
            isRetrying={summary.isFetching}
          />
        ) : !summary.data ? (
          <StatusPanel kind="loading">{t("insightsSurface.loading")}</StatusPanel>
        ) : (
          <div className="insights-surface__metrics">
            <MetricCard
              label={t("insightsSurface.metrics.sessions")}
              value={number(summary.data.sessions_completed)}
            />
            <MetricCard
              label={t("insightsSurface.metrics.duration")}
              value={duration(summary.data.total_duration_min)}
            />
            <MetricCard
              label={t("insightsSurface.metrics.volume")}
              value={load(summary.data.total_volume, unit)}
            />
            <MetricCard
              label={t("insightsSurface.metrics.reps")}
              value={number(summary.data.total_reps)}
            />
            <MetricCard
              label={t("insightsSurface.metrics.avgVolume")}
              value={load(summary.data.avg_volume_per_session, unit)}
            />
            <MetricCard
              label={t("insightsSurface.metrics.streak")}
              value={t("insightsSurface.values.days", {
                count: summary.data.current_streak_days,
              })}
            />
            {points.data ? (
              <MetricCard
                label={t("insightsSurface.metrics.points")}
                value={number(points.data.balance)}
              />
            ) : null}
          </div>
        )}
      </TrainingPanel>

      <TrainingPanel title={t("insightsSurface.sections.trend")}>
        <div className="insights-surface__filters">
          <OptionSwitch
            options={TREND_MEASURES}
            value={measure}
            onChange={setMeasure}
            label={t("insightsSurface.filters.measure")}
            optionLabel={(option) => t(`insightsSurface.measures.${option}`)}
          />
          <OptionSwitch
            options={TREND_GROUPINGS}
            value={grouping}
            onChange={setGrouping}
            label={t("insightsSurface.filters.grouping")}
            optionLabel={(option) => t(`insightsSurface.groupings.${option}`)}
          />
        </div>
        {trends.isError ? (
          <RetryErrorPanel
            message={t("insightsSurface.errors.trend")}
            retryLabel={t("actions.retry")}
            onRetry={() => void trends.refetch()}
            isRetrying={trends.isFetching}
          />
        ) : !trends.data ? (
          <StatusPanel kind="loading">{t("insightsSurface.loading")}</StatusPanel>
        ) : trends.data.data.length === 0 ? (
          <div className="training-empty">{t("insightsSurface.empty")}</div>
        ) : (
          <TrendBarChart
            data={chartData}
            caption={chartCaption}
            dateHeading={t(
              grouping === "week" ? "insightsSurface.chart.week" : "insightsSurface.chart.date",
            )}
            valueHeading={t(`insightsSurface.measures.${measure}`)}
            formatValue={formatChartValue}
            showTableLabel={t("insightsSurface.chart.showTable")}
            hideTableLabel={t("insightsSurface.chart.hideTable")}
          />
        )}
      </TrainingPanel>

      <TrainingPanel title={t("insightsSurface.sections.records")}>
        {records.isError ? (
          <RetryErrorPanel
            message={t("insightsSurface.errors.records")}
            retryLabel={t("actions.retry")}
            onRetry={() => void records.refetch()}
            isRetrying={records.isFetching}
          />
        ) : !records.data ? (
          <StatusPanel kind="loading">{t("insightsSurface.loading")}</StatusPanel>
        ) : records.data.data.length === 0 ? (
          <div className="training-empty">{t("insightsSurface.records.empty")}</div>
        ) : (
          <ul className="stack-list">
            {records.data.data.map((record) => (
              <li key={record.exercise_id ?? record.exercise_name}>
                <TrainingSummaryCard
                  title={record.exercise_name ?? t("insightsSurface.records.unnamed")}
                  supporting={recordLines(record).join(" · ")}
                />
              </li>
            ))}
          </ul>
        )}
      </TrainingPanel>
    </main>
  );
};

export default Insights;
