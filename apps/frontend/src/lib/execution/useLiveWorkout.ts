import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  addSessionExercise,
  addSessionSet,
  deleteSession,
  getSession,
  pauseSession,
  recordSet,
  restartSetTimer,
  resumeSession,
  skipSessionExercise,
  updateSession,
  uploadSessionPhoto,
  type AddedExercisePosition,
  type RecordSetRequest,
  type SessionCompletionOutcome,
  type SessionSetPlannedValues,
  type SessionWithExercises,
} from "../../services/sessionApi";
import { generateIdempotencyKey } from "../../utils/idempotency";
import { CALENDAR_QUERY_KEY } from "../scheduling/calendarQuery";
import { liveSessionQueryKey } from "./livePaths";
import { markPhotoUploadFailed } from "../sessions/workoutPhoto";

export type LiveCommand =
  | { kind: "start" }
  | { kind: "pause" }
  | { kind: "resume" }
  | { kind: "restartSetTimer" }
  | { kind: "record"; setId: string; payload: RecordSetRequest }
  | { kind: "addSet"; exerciseRowId: string; planned: SessionSetPlannedValues | null }
  | { kind: "addExercise"; exerciseId: string; position: AddedExercisePosition }
  | { kind: "skipExercise"; exerciseRowId: string };

export type FinishChoice =
  | {
      kind: "save";
      outcome: SessionCompletionOutcome;
      /** The athlete's note and photo (ADR-044); both optional. */
      resultNote?: string;
      calories?: number | null;
      photo?: File | null;
    }
  | { kind: "discard" };

/**
 * Data for the live workout (ADR-043). Every command returns the whole session,
 * which replaces the cached one, so the screen always shows what the server stored.
 */
export function useLiveWorkout(sessionId: string | undefined) {
  const queryClient = useQueryClient();
  const queryKey = liveSessionQueryKey(sessionId ?? "");

  const query = useQuery({
    queryKey,
    queryFn: () => getSession(sessionId!),
    enabled: Boolean(sessionId),
  });

  const store = (session: SessionWithExercises) => {
    queryClient.setQueryData(queryKey, session);
    queryClient.setQueryData(["session-detail", session.id], session);
  };

  const refreshLists = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: CALENDAR_QUERY_KEY }),
      queryClient.invalidateQueries({ queryKey: ["home", "recent-sessions"] }),
    ]);

  // After a failure the stored workout decides what the screen shows: the change may
  // have been saved although its answer was lost, or the workout ended elsewhere.
  const reload = () => {
    void queryClient.invalidateQueries({ queryKey });
  };

  const command = useMutation({
    mutationFn: (input: LiveCommand): Promise<SessionWithExercises> => {
      const id = sessionId!;
      switch (input.kind) {
        case "start":
          return updateSession(id, { status: "in_progress" });
        case "pause":
          return pauseSession(id);
        case "resume":
          return resumeSession(id);
        case "restartSetTimer":
          return restartSetTimer(id);
        case "record":
          return recordSet(id, input.setId, input.payload);
        case "addSet":
          // A new key per action: a retried request then adds the set once.
          return addSessionSet(id, input.exerciseRowId, input.planned, generateIdempotencyKey());
        case "addExercise":
          return addSessionExercise(id, input.exerciseId, input.position, generateIdempotencyKey());
        case "skipExercise":
          return skipSessionExercise(id, input.exerciseRowId);
      }
    },
    onSuccess: async (session, input) => {
      store(session);
      if (input.kind === "start") {
        await refreshLists();
      }
    },
    onError: reload,
  });

  const finish = useMutation({
    mutationFn: async (choice: FinishChoice): Promise<SessionWithExercises | null> => {
      const id = sessionId!;
      if (choice.kind === "discard") {
        await deleteSession(id);
        return null;
      }
      const note = choice.resultNote?.trim();
      const saved = await updateSession(id, {
        status: "completed",
        completion_outcome: choice.outcome,
        ...(note ? { result_note: note } : {}),
        ...(choice.calories ? { calories: choice.calories } : {}),
      });
      if (!choice.photo) {
        return saved;
      }
      // The workout is saved either way; a failed photo is reported on the
      // session page, where it can be added again (ADR-044).
      try {
        return { ...saved, photo: await uploadSessionPhoto(id, choice.photo) };
      } catch {
        markPhotoUploadFailed(id);
        return saved;
      }
    },
    onSuccess: async (session) => {
      if (session) {
        store(session);
      } else {
        queryClient.removeQueries({ queryKey });
        queryClient.removeQueries({ queryKey: ["session-detail", sessionId] });
      }
      await refreshLists();
    },
    onError: reload,
  });

  // `update` shows a change made outside the commands, such as intake (ADR-045).
  return { query, command, finish, update: store };
}
