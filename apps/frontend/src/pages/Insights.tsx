import type React from "react";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Button, Checkbox, InputControl, MetricCard } from "@fitvibe/ui";
import { TrainingPanel, TrainingSummaryCard } from "../components/composites/TrainingSurface";
import { RetryErrorPanel, StatusPanel } from "../components/composites/StatusPanel";
import { FormActions, FormFeedback } from "../components/composites/FormStack";
import OptionSwitch from "../components/composites/OptionSwitch";
import TrendBarChart, { type TrendBarDatum } from "../components/composites/TrendBarChart";
import { VibeBalanceList } from "../components/domain/VibeBalanceList";
import { TRAINING_DATA_CONFIG, TRAINING_TIME_UNITS } from "../config/trainingSurfaces";
import { useLoadUnit } from "../hooks/useLoadUnit";
import { fromStoredKg, type LoadUnit } from "../lib/units/load";
import { fillTrendBuckets, lastDaysRange, rangeDays } from "../lib/progress/trends";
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
  getVibeBalance,
  type PersonalRecord,
  type ProgressPeriod,
  type ProgressRangeQuery,
  type TrendGroupBy,
} from "../services/api";
import { downloadBlob } from "../utils/downloadBlob";
import { logger } from "../utils/logger";

type TrendMeasure = "sessions" | "volume";
const TREND_MEASURES: readonly TrendMeasure[] = ["sessions", "volume"];

/** The period choices: the server's presets, then calendar dates. */
type PeriodChoice = ProgressPeriod | "custom";
const PERIOD_CHOICES: readonly PeriodChoice[] = [...PROGRESS_PERIODS, "custom"];

/** The chart caption key's suffix per grouping, e.g. `sessionsWeek`. */
const GROUPING_CAPTION: Record<TrendGroupBy, string> = { day: "Day", week: "Week", month: "Month" };

/** Volume reads as whole kilograms or pounds; a single load keeps one decimal. */
const VOLUME_DECIMALS = 0;
const LOAD_DECIMALS = 1;

/*
 * Every Insights query refetches when the page opens, so a workout saved a
 * moment ago shows at once (FR-007: analytics update when new data arrives).
 */
const freshOnOpen = { refetchOnMount: "always" } as const;

/** Why a custom range can't be shown yet, or null when it can. */
function customRangeProblem(from: string, to: string): "incomplete" | "order" | "tooLong" | null {
  const days = rangeDays(from, to);
  if (!from || !to || Number.isNaN(days)) {
    return "incomplete";
  }
  if (days < 1) {
    return "order";
  }
  return days > TRAINING_DATA_CONFIG.progressMaxRangeDays ? "tooLong" : null;
}

const Insights: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { unit } = useLoadUnit();
  const [periodChoice, setPeriodChoice] = useState<PeriodChoice>(INSIGHTS_DEFAULT_PERIOD);
  const [custom, setCustom] = useState(() =>
    lastDaysRange(TRAINING_DATA_CONFIG.progressCustomRangeDefaultDays),
  );
  const [grouping, setGrouping] = useState<TrendGroupBy>(INSIGHTS_DEFAULT_GROUPING);
  const [measure, setMeasure] = useState<TrendMeasure>("sessions");
  const [includePrivate, setIncludePrivate] = useState(false);

  const rangeProblem =
    periodChoice === "custom" ? customRangeProblem(custom.from, custom.to) : null;
  const range: ProgressRangeQuery =
    periodChoice === "custom" ? { from: custom.from, to: custom.to } : { period: periodChoice };
  const rangeReady = rangeProblem === null;

  const summary = useQuery({
    queryKey: progressQueryKeys.summary(range),
    queryFn: () => getProgressSummary(range),
    enabled: rangeReady,
    ...freshOnOpen,
  });
  const trends = useQuery({
    queryKey: progressQueryKeys.trends(range, grouping),
    queryFn: () => getProgressTrends(range, grouping),
    enabled: rangeReady,
    ...freshOnOpen,
  });
  const vibeBalance = useQuery({
    queryKey: progressQueryKeys.vibeBalance(range),
    queryFn: () => getVibeBalance(range),
    enabled: rangeReady,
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
    mutationFn: () => exportProgress(range, grouping, includePrivate),
    onSuccess: (blob) => {
      const label = "period" in range ? `${range.period}d` : `${range.from}_${range.to}`;
      downloadBlob(blob, `progress-report-${label}-${grouping}.csv`);
    },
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

  /** The metric cards' supporting line: which days the totals cover. */
  const rangeLabel = summary.data
    ? periodChoice === "custom"
      ? t("insightsSurface.supporting.dates", {
          from: formatDate(summary.data.from, { dateStyle: "medium" }),
          to: formatDate(summary.data.to, { dateStyle: "medium" }),
        })
      : t("insightsSurface.supporting.lastDays", { count: summary.data.period })
    : "";

  const bucketDetail = (date: string) => {
    if (grouping === "month") {
      return formatDate(date, { month: "long", year: "numeric" });
    }
    const full = formatDate(date, { dateStyle: "medium" });
    return grouping === "week" ? t("insightsSurface.chart.weekOf", { date: full }) : full;
  };
  const chartData: TrendBarDatum[] = trends.data
    ? fillTrendBuckets(trends.data.data, trends.data, grouping).map((point) => ({
        key: point.date,
        label:
          grouping === "month"
            ? formatDate(point.date, { month: "short", year: "2-digit" })
            : formatDate(point.date, { day: "numeric", month: "short" }),
        detail: bucketDetail(point.date),
        value: measure === "volume" ? fromStoredKg(point.volume, unit) : point.sessions,
      }))
    : [];
  const formatChartValue = (value: number) =>
    measure === "volume"
      ? t(`insightsSurface.values.${unit}`, { value: number(value) })
      : number(value);
  const chartCaption = t(`insightsSurface.chart.${measure}${GROUPING_CAPTION[grouping]}`);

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
    <section
      className="training-page insights-surface"
      aria-labelledby="insights-title"
      data-app-surface="insights"
    >
      {/* Like the Library: title and description, with the page's action beside them. */}
      <div data-component="insights-header">
        <div>
          <h1 id="insights-title">{t("insightsSurface.title")}</h1>
          <p>{t("insightsSurface.description")}</p>
        </div>
        <div className="insights-surface__export">
          <FormActions>
            <Checkbox
              label={t("insightsSurface.export.includePrivate")}
              checked={includePrivate}
              onChange={(event) => setIncludePrivate(event.target.checked)}
            />
            <Button
              type="button"
              variant="secondary"
              isLoading={csvExport.isPending}
              disabled={!rangeReady}
              onClick={() => csvExport.mutate()}
            >
              {t("insightsSurface.actions.export")}
            </Button>
          </FormActions>
          {includePrivate ? (
            <FormFeedback tone="warning">{t("insightsSurface.export.privateWarning")}</FormFeedback>
          ) : null}
          {csvExport.isError ? (
            <FormFeedback tone="danger">{t("insightsSurface.errors.export")}</FormFeedback>
          ) : null}
        </div>
      </div>

      <div className="insights-surface__filters">
        <OptionSwitch
          options={PERIOD_CHOICES}
          value={periodChoice}
          onChange={setPeriodChoice}
          label={t("insightsSurface.filters.period")}
          optionLabel={(option) => t(`insightsSurface.periods.${option}`)}
        />
        {periodChoice === "custom" ? (
          <>
            <label className="form-label">
              <span className="form-label-text">{t("insightsSurface.range.from")}</span>
              <InputControl
                type="date"
                value={custom.from}
                max={custom.to || undefined}
                onChange={(event) => setCustom({ ...custom, from: event.target.value })}
              />
            </label>
            <label className="form-label">
              <span className="form-label-text">{t("insightsSurface.range.to")}</span>
              <InputControl
                type="date"
                value={custom.to}
                min={custom.from || undefined}
                onChange={(event) => setCustom({ ...custom, to: event.target.value })}
              />
            </label>
          </>
        ) : null}
      </div>
      {rangeProblem ? (
        <FormFeedback tone="danger">
          {t(`insightsSurface.range.${rangeProblem}`, {
            count: TRAINING_DATA_CONFIG.progressMaxRangeDays,
          })}
        </FormFeedback>
      ) : null}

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
              supportingText={rangeLabel}
            />
            <MetricCard
              label={t("insightsSurface.metrics.duration")}
              value={duration(summary.data.total_duration_min)}
              supportingText={rangeLabel}
            />
            <MetricCard
              label={t("insightsSurface.metrics.volume")}
              value={load(summary.data.total_volume, unit)}
              supportingText={rangeLabel}
            />
            <MetricCard
              label={t("insightsSurface.metrics.reps")}
              value={number(summary.data.total_reps)}
              supportingText={rangeLabel}
            />
            <MetricCard
              label={t("insightsSurface.metrics.avgVolume")}
              value={load(summary.data.avg_volume_per_session, unit)}
              supportingText={rangeLabel}
            />
            <MetricCard
              label={t("insightsSurface.metrics.streak")}
              value={t("insightsSurface.values.days", {
                count: summary.data.current_streak_days,
              })}
              supportingText={t("insightsSurface.supporting.streak")}
            />
            {points.data ? (
              <MetricCard
                label={t("insightsSurface.metrics.points")}
                value={number(points.data.balance)}
                supportingText={t("insightsSurface.supporting.points")}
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
            dateHeading={t(`insightsSurface.chart.${grouping === "day" ? "date" : grouping}`)}
            valueHeading={t(`insightsSurface.measures.${measure}`)}
            formatValue={formatChartValue}
            showTableLabel={t("insightsSurface.chart.showTable")}
            hideTableLabel={t("insightsSurface.chart.hideTable")}
          />
        )}
      </TrainingPanel>

      <TrainingPanel title={t("insightsSurface.sections.vibeBalance")}>
        <p className="typography-supporting text-secondary">{t("vibeBalance.description")}</p>
        {vibeBalance.isError ? (
          <RetryErrorPanel
            message={t("insightsSurface.errors.vibeBalance")}
            retryLabel={t("actions.retry")}
            onRetry={() => void vibeBalance.refetch()}
            isRetrying={vibeBalance.isFetching}
          />
        ) : !vibeBalance.data ? (
          <StatusPanel kind="loading">{t("insightsSurface.loading")}</StatusPanel>
        ) : (
          <>
            {vibeBalance.data.sessions === 0 ? (
              <div className="training-empty">{t("vibeBalance.empty")}</div>
            ) : null}
            <VibeBalanceList vibes={vibeBalance.data.vibes} />
            <p className="typography-supporting text-secondary">{t("vibeBalance.formNote")}</p>
          </>
        )}
      </TrainingPanel>

      <TrainingPanel
        title={
          <>
            {t("insightsSurface.sections.records")}
            {records.data && records.data.data.length > 0 ? (
              <span className="typography-supporting text-secondary insights-surface__count">
                {t("insightsSurface.records.count", { count: records.data.data.length })}
              </span>
            ) : null}
          </>
        }
      >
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
    </section>
  );
};

export default Insights;
