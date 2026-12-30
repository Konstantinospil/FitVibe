import type React from "react";
import { Fragment } from "react";
import { useTranslation } from "react-i18next";
import { TrainingSummaryCard } from "./TrainingSurface";
import { useSetUnits } from "../../lib/units/useSetUnits";
import { blockCardProps } from "../../lib/sessions/blocks";
import { valuesSummary } from "../../lib/sessions/setSummary";
import type { WorkoutDetail } from "../../services/workoutApi";

/**
 * A workout's planned structure: exercises, their prescribed sets and the blocks
 * they form. Used in the Library and for a workout opened through a link.
 */
export const WorkoutStructure: React.FC<{
  workout: Pick<WorkoutDetail, "exercises" | "blocks">;
}> = ({ workout }) => {
  const { t } = useTranslation();
  const { unitsFor } = useSetUnits();
  const blocks = new Map(workout.blocks.map((block) => [block.id, block]));
  const openedBlocks = new Set<string>();
  return (
    <div data-component="library-detail">
      {workout.exercises.map((exercise) => {
        const block = exercise.blockId ? blocks.get(exercise.blockId) : undefined;
        const units = unitsFor({ id: exercise.exerciseId, profile: exercise.distanceProfile });
        const opensBlock = block !== undefined && !openedBlocks.has(block.id);
        if (block) {
          openedBlocks.add(block.id);
        }
        return (
          <Fragment key={exercise.order}>
            {opensBlock ? <TrainingSummaryCard {...blockCardProps(t, block)} /> : null}
            <TrainingSummaryCard
              title={exercise.name || t("workoutEditor.exerciseFallback")}
              meta={t("librarySurface.workouts.details.sets", { count: exercise.sets.length })}
              supporting={
                <ol className="stack-list" data-slot="workout-sets">
                  {exercise.sets.map((set) => (
                    <li key={set.order}>
                      {t("librarySurface.workouts.details.set", {
                        number: set.order,
                        values:
                          valuesSummary(t, set.planned, units) ||
                          t("librarySurface.workouts.details.noTarget"),
                      })}
                    </li>
                  ))}
                </ol>
              }
            />
          </Fragment>
        );
      })}
    </div>
  );
};
