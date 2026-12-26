import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { updateSession } from "../../services/sessionApi";
import { CALENDAR_QUERY_KEY } from "../scheduling/calendarQuery";
import { liveSessionQueryKey, liveWorkoutPath } from "./liveWorkout";

/**
 * Starts a planned workout and opens it live. `plannedId` returns its id, and may
 * create it first: from a feed workout, a saved one, or nothing (ADR-069).
 *
 * Only a failure to get the workout is an error here. If just the start fails, the
 * live page opens with the stored workout and offers to start it, so trying again
 * never creates a second one.
 */
export function useStartSession<T = void>(
  plannedId: (input: T) => Promise<string>,
  options: { replace?: boolean } = {},
) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  return useMutation({
    mutationFn: async (input: T) => {
      const id = await plannedId(input);
      const started = await updateSession(id, { status: "in_progress" }).catch(() => null);
      return { id, started };
    },
    onSuccess: async ({ id, started }) => {
      if (started) {
        queryClient.setQueryData(liveSessionQueryKey(id), started);
      }
      await queryClient.invalidateQueries({ queryKey: CALENDAR_QUERY_KEY });
      void navigate(liveWorkoutPath(id), options);
    },
  });
}
