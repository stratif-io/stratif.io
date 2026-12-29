import type { ReactNode } from "react";
import { cn } from "../../lib/utils";
import { NextQuestion, type NextQuestionProps } from "./next-question";
import { Segmented } from "./segmented";

const VIEWS = { chart: "Chart", table: "Table", sql: "SQL" } as const;
export type View = keyof typeof VIEWS;

export interface AnswerProps {
  /** What the figure shows, in one sentence. `null` until it is known. */
  title: string | null;
  detail?: ReactNode;
  next?: NextQuestionProps;
  /** The ways to read it. */
  views?: readonly View[];
  view?: View;
  onView?: (view: View) => void;
  /** Other buttons, on the right. */
  actions?: ReactNode;
  /** It answers the question before: the new one is on its way. */
  old?: boolean;
  /** What goes on until then, in place of the details. */
  waiting?: ReactNode;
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
  waiting,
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
            <span className="animate-late text-faint">
              Asking your warehouse
            </span>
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
      {/* They have a line even when they say nothing: the figure does not jump. */}
      <div className="mt-[7px] grid text-[15.5px] text-muted-foreground *:col-start-1 *:row-start-1 *:min-w-0 desk:min-h-[1lh] max-desk:mt-3 max-desk:text-[15px]">
        {title !== null && (
          <p
            className={cn(
              "text-pretty wrap-anywhere max-desk:empty:hidden",
              fade,
              old && waiting && "delay-[400ms] opacity-0",
            )}
          >
            {/* The space is here: a link that goes to the line starts at its edge. */}
            {detail && <span className="mr-1.5 max-desk:mr-0">{detail}</span>}
            {detail && next && " "}
            {next && <NextQuestion {...next} />}
          </p>
        )}
        {(title === null || old) && waiting && (
          <div className="animate-late">{waiting}</div>
        )}
      </div>
    </div>
  );
}
