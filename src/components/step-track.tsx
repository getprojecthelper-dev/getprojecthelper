import "@/components/step-track.css";
import type { CSSProperties } from "react";

/** Past this many steps the segments get too thin to read, so callers show a plain bar. */
export const MAX_TRACK_STEPS = 24;

/** One segment per build step: finished ones fill in order, the next one is outlined. */
export function StepTrack({ done, total }: { done: number; total: number }) {
  return (
    <span className="step-track" aria-hidden="true">
      {Array.from({ length: total }, (_, index) => (
        <span
          key={index}
          className={index < done ? "is-done" : index === done ? "is-next" : undefined}
          style={{ "--step": index } as CSSProperties}
        />
      ))}
    </span>
  );
}
