import { getOne } from "./sessions.service.js";
import type { SessionWithExercises } from "./sessions.types.js";

export interface SessionEstimate {
  activeDurationSec: number | null;
  restDurationSec: number;
  minimumTotalDurationSec: number | null;
  complete: boolean;
  missingInputs: string[];
}

function finiteNonNegative(value: unknown): number | null {
  const numeric = Number(value);
  return Number.isFinite(numeric) && numeric >= 0 ? numeric : null;
}

function parseIntervalSeconds(value?: string | null): number | null {
  if (!value) {
    return null;
  }

  const hms = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value);
  if (hms) {
    const hasHours = hms[3] !== undefined;
    const hours = hasHours ? Number(hms[1]) : 0;
    const minutes = hasHours ? Number(hms[2]) : Number(hms[1]);
    const seconds = hasHours ? Number(hms[3]) : Number(hms[2]);
    return hours * 3600 + minutes * 60 + seconds;
  }

  const iso = /^P(?:\d+D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(value);
  if (!iso) {
    return null;
  }

  return Number(iso[1] ?? 0) * 3600 + Number(iso[2] ?? 0) * 60 + Number(iso[3] ?? 0);
}

/**
 * How long a workout takes, from the times it holds. A repetition has no time of its
 * own, so such a set counts as missing and the total stays empty. Calories follow with
 * issue 338 and need no MET value (US-2.11-AC05).
 */
export function estimateSessionComposition(session: SessionWithExercises): SessionEstimate {
  let activeDurationSec = 0;
  let restDurationSec = 0;
  const missing = new Set<string>();

  session.exercises.forEach((exercise, exerciseIndex) => {
    const timeMissing = () =>
      missing.add(`exercise:${exercise.exercise_id ?? exercise.id}:duration`);

    // Performed values where recorded, otherwise the set's prescription (ADR-042).
    // Skipped sets take no time.
    const sets = exercise.sets.filter((set) => set.status !== "skipped");
    if (sets.length > 0) {
      sets.forEach((set, setIndex) => {
        const duration = finiteNonNegative(set.duration_sec ?? set.planned?.duration_sec);
        if (duration) {
          activeDurationSec += duration;
        } else {
          timeMissing();
        }
        if (setIndex < sets.length - 1) {
          restDurationSec += finiteNonNegative(set.rest_sec ?? set.planned?.rest_sec) ?? 0;
        }
      });
    } else {
      const plannedDuration = parseIntervalSeconds(exercise.planned?.duration);
      if (plannedDuration) {
        activeDurationSec += plannedDuration;
      } else {
        timeMissing();
      }
      const plannedSets = finiteNonNegative(exercise.planned?.sets) ?? 1;
      const plannedRest = parseIntervalSeconds(exercise.planned?.rest);
      if (plannedRest !== null && plannedSets > 1) {
        restDurationSec += plannedRest * (plannedSets - 1);
      }
    }

    const restAfterExercise =
      typeof exercise.planned?.extras?.rest_after_exercise_sec === "number"
        ? finiteNonNegative(exercise.planned.extras.rest_after_exercise_sec)
        : null;
    if (exerciseIndex < session.exercises.length - 1 && restAfterExercise !== null) {
      restDurationSec += restAfterExercise;
    }
  });

  const complete = missing.size === 0;
  return {
    activeDurationSec: complete ? Math.round(activeDurationSec) : null,
    restDurationSec: Math.round(restDurationSec),
    minimumTotalDurationSec: complete ? Math.round(activeDurationSec + restDurationSec) : null,
    complete,
    missingInputs: [...missing].sort(),
  };
}

export async function getSessionEstimate(
  userId: string,
  sessionId: string,
): Promise<SessionEstimate> {
  return estimateSessionComposition(await getOne(userId, sessionId));
}
