import type { ReactNode } from "react";
import { cn } from "../../lib/utils";
import { NextQuestion, type NextQuestionProps } from "./next-question";
import { Segmented } from "./segmented";
import { Skeleton } from "./skeleton";

const VIEWS = { chart: "Chart", table: "Table", sql: "SQL" } as const;
export type View = keyof typeof VIEWS;

export interface AnswerProps {
  /** What the figure shows, in one sentence. `null` until it is known. */
  title: string | null;
  detail?: string;
  next?: NextQuestionProps;
  /** The ways to read it. */
  views?: readonly View[];
  view?: View;
  onView?: (view: View) => void;
  /** Other buttons, on the right. */
  actions?: ReactNode;
  /** It answers the question before: the new one is on its way. */
  old?: boolean;
}

/** The answer to the question of the page. */
export function Answer({
  title,
  detail,
  next,
  views,
  view = "chart",
  onView,
  actions,
  old = false,
}: AnswerProps) {
  const fade = cn("transition-opacity duration-200", old && "opacity-40");
  return (
    <div className="mt-[18px] max-desk:mt-3.5">
      <div className="flex items-end justify-between gap-6 max-tablet:block">
        <h1
          aria-live="polite"
          className={cn("type-title min-w-0 wrap-anywhere", fade)}
        >
          {title ?? (
            <>
              <span className="sr-only">Asking your warehouse</span>
              <Skeleton className="h-9 w-[min(560px,80vw)] max-desk:h-7" />
            </>
          )}
        </h1>
        {(views || actions) && (
          <div className="flex shrink-0 items-center gap-2 max-tablet:mt-3.5">
            {actions}
            {views && (
              <Segmented
                label="Show it as"
                value={view}
                options={views.map((v) => ({ value: v, label: VIEWS[v] }))}
                onChange={(v) => onView?.(v as View)}
                className="max-tablet:grow"
              />
            )}
          </div>
        )}
      </div>
      {title === null ? (
        <Skeleton className="mt-2.5 h-4 w-[min(420px,60vw)]" />
      ) : (
        <p
          className={cn(
            // It has its line even when it says nothing: the figure does not jump.
            "mt-[7px] text-pretty text-[15.5px] text-muted-foreground wrap-anywhere desk:min-h-[1lh] max-desk:mt-3 max-desk:text-[15px] max-desk:empty:hidden",
            fade,
          )}
        >
          {/* The space is here: a link that goes to the line starts at its edge. */}
          {detail && <span className="mr-1.5 max-desk:mr-0">{detail}</span>}
          {detail && next && " "}
          {next && <NextQuestion {...next} />}
        </p>
      )}
    </div>
  );
}
