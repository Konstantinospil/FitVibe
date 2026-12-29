import type React from "react";
import { lazy } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { IconButton, InputControl } from "@fitvibe/ui";
import { LateTrainingPanel } from "../components/composites/LateTrainingPanel";
import { loadMeasurementsPanel } from "../components/profile/loadMeasurementsPanel";
import { TrainingPanel } from "../components/composites/TrainingSurface";
import { JournalEntryPanel } from "../components/tracking/JournalEntryPanel";
import {
  TrackingConsentGate,
  useTrackingConsent,
} from "../components/tracking/TrackingConsentGate";
import { useIsAdult } from "../lib/auth/useIsAdult";
import { addDays, dayFromKey, localDateKey } from "../lib/scheduling/sessionSchedule";

// Beside or below the entry and not part of the page's main content.
const MeasurementsPanel = lazy(loadMeasurementsPanel);
const FastingPanel = lazy(async () => ({
  default: (await import("../components/tracking/FastingPanel")).FastingPanel,
}));

/** A past day or today from `?date=`; anything else opens today. */
const readDay = (value: string | null, today: string): string => {
  const real = value !== null && /^\d{4}-\d{2}-\d{2}$/.test(value);
  return real && localDateKey(dayFromKey(value)) === value && value <= today ? value : today;
};

/**
 * One day: how it was, what was measured and, for adults, fasting (FR-018). The
 * entry and the fasts need the athlete's consent (ADR-068); measurements do not.
 */
const Journal: React.FC = () => {
  const { t, i18n } = useTranslation();
  const [params, setParams] = useSearchParams();
  const adult = useIsAdult();
  const consent = useTrackingConsent();
  const consented = consent.data?.given ?? false;
  const today = localDateKey(new Date());
  const day = readDay(params.get("date"), today);
  const open = (next: string) =>
    setParams(next && next < today ? { date: next } : {}, { replace: true });
  const step = (days: number) => open(localDateKey(addDays(dayFromKey(day), days)));

  return (
    <section className="training-page" aria-labelledby="journal-title" data-app-surface="journal">
      <h1 id="journal-title">{t("journal.title")}</h1>
      <div className="calendar-month__heading">
        <div className="calendar-month__nav">
          <IconButton
            icon={<ChevronLeft />}
            label={t("calendarSurface.navigation.previousDay")}
            size="sm"
            onClick={() => step(-1)}
          />
          <strong aria-live="polite">
            {new Intl.DateTimeFormat(i18n.language, { dateStyle: "full" }).format(dayFromKey(day))}
          </strong>
          <IconButton
            icon={<ChevronRight />}
            label={t("calendarSurface.navigation.nextDay")}
            size="sm"
            disabled={day === today}
            onClick={() => step(1)}
          />
        </div>
        <div>
          <InputControl
            type="date"
            aria-label={t("journal.day")}
            max={today}
            value={day}
            onChange={(event) => open(event.target.value)}
          />
        </div>
      </div>
      <div className="training-grid journal-surface__grid">
        {consented ? (
          <JournalEntryPanel
            day={day}
            pausedUntilAge={consent.data?.eligible ? undefined : consent.data?.minimumAgeYears}
          />
        ) : (
          <TrainingPanel title={t("trackingConsent.title")}>
            <TrackingConsentGate>{null}</TrackingConsentGate>
          </TrainingPanel>
        )}
        {/* The order is known before anything shows, so no panel moves another one. */}
        {adult && consented ? (
          <LateTrainingPanel title={t("fasting.title")}>
            <FastingPanel />
          </LateTrainingPanel>
        ) : null}
        {adult !== undefined && !consent.isPending ? (
          <LateTrainingPanel title={t("measurements.title")}>
            <MeasurementsPanel day={day} />
          </LateTrainingPanel>
        ) : null}
      </div>
    </section>
  );
};

export default Journal;
