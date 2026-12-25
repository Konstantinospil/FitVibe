import type React from "react";
import { Suspense } from "react";
import { TrainingPanel } from "./TrainingSurface";
import { useLargestPaintSettled } from "../../hooks/useAfterLargestPaint";

export interface LateTrainingPanelProps {
  /** The panel's own title, shown while it is not there yet. */
  title: string;
  /** A lazily loaded panel; its code is requested once the page's largest paint has settled. */
  children: React.ReactNode;
}

/** Keeps a panel far down the page out of the page's first load (LCP), holding its place. */
export const LateTrainingPanel: React.FC<LateTrainingPanelProps> = ({ title, children }) => {
  const settled = useLargestPaintSettled();
  const placeholder = (
    <TrainingPanel title={title}>
      <div className="training-empty" aria-busy="true" />
    </TrainingPanel>
  );
  return settled ? <Suspense fallback={placeholder}>{children}</Suspense> : placeholder;
};
