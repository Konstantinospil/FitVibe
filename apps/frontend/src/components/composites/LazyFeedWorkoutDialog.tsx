import type React from "react";
import { Suspense, lazy } from "react";
import type { FeedWorkoutDialogProps } from "./FeedWorkoutDialog";

const FeedWorkoutDialog = lazy(() =>
  import("./FeedWorkoutDialog").then((module) => ({ default: module.FeedWorkoutDialog })),
);

/**
 * The feed workout dialog, downloaded the first time a shared workout is opened, so
 * its code (comments, follow, start) stays out of the pages' initial load. Rendered
 * only while a workout is open.
 */
export const LazyFeedWorkoutDialog: React.FC<FeedWorkoutDialogProps> = (props) => (
  <Suspense fallback={null}>
    <FeedWorkoutDialog {...props} />
  </Suspense>
);
