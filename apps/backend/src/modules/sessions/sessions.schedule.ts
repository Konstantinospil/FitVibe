import { HttpError } from "../../utils/http.js";

/**
 * Scheduling rules for planned sessions.
 *
 * A planned session occupies the half-open interval
 * `[planned_at, planned_at + planned_duration_min)`. Two sessions conflict when
 * their intervals overlap; back-to-back sessions (one ends when the next starts)
 * do not. Canceled and deleted sessions occupy no time.
 */

/** Bounds of `sessions.planned_duration_min`; the database enforces the same range. */
export const SESSION_DURATION_LIMITS = { min: 5, max: 720 } as const;

/** Largest energy use of one workout, in kilocalories (ADR-086): beyond 12 hours of racing. */
export const SESSION_CALORIES_MAX = 20000;

/** Length given to a session when none is planned; matches the column default. */
export const DEFAULT_SESSION_DURATION_MIN = 60;

const SECOND_MS = 1000;
const MINUTE_MS = 60 * SECOND_MS;

export interface ScheduleWindow {
  /** ISO instant the session starts. */
  start: string;
  durationMin: number;
}

export const windowBounds = ({ start, durationMin }: ScheduleWindow): [number, number] => {
  const startMs = new Date(start).getTime();
  return [startMs, startMs + durationMin * MINUTE_MS];
};

export const windowsOverlap = (a: ScheduleWindow, b: ScheduleWindow): boolean => {
  const [aStart, aEnd] = windowBounds(a);
  const [bStart, bEnd] = windowBounds(b);
  return aStart < bEnd && bStart < aEnd;
};

/** Index pairs of windows in one batch that overlap each other. */
export const overlappingPairs = (windows: readonly ScheduleWindow[]): Array<[number, number]> => {
  const order = windows
    .map((window, index) => ({ index, bounds: windowBounds(window) }))
    .sort((a, b) => a.bounds[0] - b.bounds[0]);
  const pairs: Array<[number, number]> = [];
  for (let i = 0; i < order.length; i += 1) {
    for (let j = i + 1; j < order.length && order[j].bounds[0] < order[i].bounds[1]; j += 1) {
      pairs.push([order[i].index, order[j].index]);
    }
  }
  return pairs;
};

/**
 * Start and end of a workout that was done (manual Log, ADR-042; correction, ADR-073):
 * it began in the past and lasted `durationMin` plus its pauses, but cannot end in
 * the future.
 */
export function performedTimes(
  startedAt: string,
  durationMin: number,
  now: Date,
  pausedSeconds = 0,
): { started_at: string; completed_at: string } {
  const start = new Date(startedAt).getTime();
  if (start > now.getTime()) {
    throw new HttpError(
      422,
      "E.SESSION.LOG_IN_FUTURE",
      "A logged workout must have started in the past",
    );
  }
  const end = start + durationMin * MINUTE_MS + pausedSeconds * SECOND_MS;
  return {
    started_at: new Date(start).toISOString(),
    completed_at: new Date(Math.min(end, now.getTime())).toISOString(),
  };
}
