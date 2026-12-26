import type React from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { Button } from "@fitvibe/ui";
import { Play } from "lucide-react";
import { TrainingSummaryCard } from "./TrainingSurface";
import { START_WORKOUT_PATH } from "../../lib/execution/liveWorkout";
import { useStartSession } from "../../lib/execution/useStartSession";
import { CALENDAR_QUERY_KEY } from "../../lib/scheduling/calendarQuery";
import { localDateKey } from "../../lib/scheduling/sessionSchedule";
import { dayBounds } from "../../lib/tracking/tracking";
import { listSessions } from "../../services/api";

/**
 * Home's Start (ADR-069): continues the workout in progress, or starts one planned for
 * today. Shows nothing without either, or while that isn't known.
 */
export const DueWorkouts: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const today = localDateKey(new Date());

  const running = useQuery({
    queryKey: [...CALENDAR_QUERY_KEY, "in-progress"],
    queryFn: () => listSessions({ status: "in_progress" }),
  });
  const planned = useQuery({
    queryKey: [...CALENDAR_QUERY_KEY, "planned", today],
    queryFn: () => {
      const { from, to } = dayBounds(today);
      return listSessions({ status: "planned", planned_from: from, planned_to: to });
    },
  });
  const start = useStartSession((id: string) => Promise.resolve(id));

  if ((running.data?.data.length ?? 0) > 0) {
    return (
      <Button fullWidth leadingIcon={<Play />} onClick={() => void navigate(START_WORKOUT_PATH)}>
        {t("sessionDetail.continue")}
      </Button>
    );
  }
  if (!running.isSuccess) {
    return null;
  }

  const time = new Intl.DateTimeFormat(i18n.language, { timeStyle: "short" });
  // The server lists the latest first.
  const due = [...(planned.data?.data ?? [])].sort((a, b) =>
    a.planned_at.localeCompare(b.planned_at),
  );
  return due.map((session) => {
    const title = session.title || t("homeSurface.session.workout");
    return (
      <TrainingSummaryCard
        key={session.id}
        title={title}
        meta={`${t("sessionDetail.planned")} · ${time.format(new Date(session.planned_at))}`}
        trailing={
          <Button
            size="sm"
            leadingIcon={<Play />}
            aria-label={`${t("workoutEditor.actions.start")}: ${title}`}
            isLoading={start.isPending && start.variables === session.id}
            disabled={start.isPending}
            onClick={() => start.mutate(session.id)}
          >
            {t("workoutEditor.actions.start")}
          </Button>
        }
      />
    );
  });
};
