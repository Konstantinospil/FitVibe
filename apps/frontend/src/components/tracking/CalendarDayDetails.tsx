import type React from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { Button } from "@fitvibe/ui";
import { FormFeedback } from "../composites/FormStack";
import { TrainingSummaryCard } from "../composites/TrainingSurface";
import { useLoadUnit } from "../../hooks/useLoadUnit";
import { useIsAdult } from "../../lib/auth/useIsAdult";
import { formatMeasurement } from "../../lib/measurements/format";
import { MEASUREMENTS_QUERY_KEY } from "../../lib/measurements/queryKey";
import { localDateKey } from "../../lib/scheduling/sessionSchedule";
import { fastLength, fastSpan } from "../../lib/tracking/fastText";
import {
  dayBounds,
  FASTS_QUERY_KEY,
  JOURNAL_FIELDS,
  JOURNAL_QUERY_KEY,
  journalPath,
} from "../../lib/tracking/tracking";
import { listFastsInRange, listJournal, listMeasurementsInRange } from "../../services/trackingApi";

/** What a day holds besides its workouts: Journal, measurements and fasts (US-25.4-AC03). */
const CalendarDayDetails: React.FC<{ day: string }> = ({ day }) => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const adult = useIsAdult();
  const units = useLoadUnit();
  const recordable = day <= localDateKey(new Date());

  const journal = useQuery({
    queryKey: [...JOURNAL_QUERY_KEY, day],
    queryFn: async () => (await listJournal({ from: day, to: day }))[0] ?? null,
    enabled: recordable,
  });
  const measurements = useQuery({
    queryKey: [...MEASUREMENTS_QUERY_KEY, "day", day, i18n.language],
    queryFn: () => listMeasurementsInRange(dayBounds(day), i18n.language),
    enabled: recordable,
  });
  const fasts = useQuery({
    queryKey: [...FASTS_QUERY_KEY, "day", day],
    queryFn: () => listFastsInRange(dayBounds(day)),
    enabled: recordable && adult === true,
  });

  // Nothing can be recorded for a day to come.
  if (!recordable) {
    return null;
  }
  const entry = journal.data;
  return (
    <>
      {entry ? (
        <TrainingSummaryCard
          meta={t("journal.title")}
          title={JOURNAL_FIELDS.filter((field) => entry[field] !== null)
            .map((field) =>
              t("journal.summary", {
                field: t(`journal.fields.${field}`),
                value: t(`journal.scales.${field}.${entry[field]}`),
              }),
            )
            .join(" · ")}
        />
      ) : null}
      {units.ready && measurements.data?.length ? (
        <TrainingSummaryCard
          meta={t("measurements.title")}
          title={
            <ul className="stack-list">
              {measurements.data.map((value) => (
                <li key={value.id}>
                  {t("journal.summary", {
                    field: value.label,
                    value: formatMeasurement(value, value.valueNumber, units, i18n.language),
                  })}
                </li>
              ))}
            </ul>
          }
        />
      ) : null}
      {fasts.data?.map((fast) => (
        <TrainingSummaryCard
          key={fast.id}
          meta={t("fasting.title")}
          title={fastLength(t, fast, Date.now())}
          supporting={fastSpan(t, fast, i18n.language)}
        />
      ))}
      {journal.isError || measurements.isError || fasts.isError ? (
        <FormFeedback tone="danger">{t("calendarSurface.marks.dayError")}</FormFeedback>
      ) : null}
      <Button variant="secondary" size="sm" onClick={() => void navigate(journalPath(day))}>
        {t("calendarSurface.marks.openJournal")}
      </Button>
    </>
  );
};

export default CalendarDayDetails;
