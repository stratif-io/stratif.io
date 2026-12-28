import type { ReactNode } from "react";
import { cn } from "../../lib/utils";
import { NextQuestion, type NextQuestionProps } from "./next-question";
import { Skeleton } from "./skeleton";

/** Some words, or a number and the way to its people. */
export type Told = string | { text: string; onSelect: () => void };

export interface ChaptersProps {
  label: string;
  /** Some `Chapter`s. Nothing until they are known. */
  children?: ReactNode;
  /** They answer the question before: the new ones are on their way. */
  old?: boolean;
}

const COLUMNS =
  "grid grid-cols-[repeat(auto-fit,minmax(176px,1fr))] gap-x-[34px] gap-y-[22px] max-tablet:grid-cols-1";
const WAITING = 4; // chapters

/** What happened, in a few moments that follow each other. */
export function Chapters({ label, children, old }: ChaptersProps) {
  if (children)
    return (
      <ol
        aria-label={label}
        className={cn(
          COLUMNS,
          "transition-opacity duration-200",
          old && "opacity-40",
        )}
      >
        {children}
      </ol>
    );
  return (
    <div className={COLUMNS}>
      <span className="sr-only">Asking your warehouse</span>
      {Array.from({ length: WAITING }, (_, i) => (
        <div key={i} className="grid gap-2 py-0.5">
          <Skeleton className="h-[17px] w-3/5" />
          <Skeleton className="h-3.5" />
          <Skeleton className="h-3.5 w-4/5" />
        </div>
      ))}
    </div>
  );
}

export interface ChapterProps {
  title: string;
  says: Told[];
  /** What is known a little later. */
  adds?: Told[];
  /** It is read somewhere else, on a curve. */
  lit?: boolean;
  /** The pointer or the keyboard comes to it, or leaves it. */
  onLight?: (isOn: boolean) => void;
}

/** A moment, and the numbers that made it: each one goes to its people. */
export function Chapter({ title, says, adds, lit, onLight }: ChapterProps) {
  return (
    <li
      onPointerEnter={() => onLight?.(true)}
      onPointerLeave={() => onLight?.(false)}
      onFocus={() => onLight?.(true)}
      onBlur={() => onLight?.(false)}
      // The texts of a row start at the same height.
      className="row-span-2 grid min-w-0 grid-rows-subgrid content-start gap-y-0"
    >
      <h2
        className={cn(
          "text-balance text-[17px] font-[640] leading-tight transition-colors duration-200 [font-stretch:92%]",
          lit && "text-data",
        )}
      >
        {title}
      </h2>
      <p className="mt-1.5 text-pretty text-[14.5px] leading-[1.55] text-muted-foreground">
        <Sayings of={says} />
        {adds?.length ? (
          <span className="transition-opacity duration-500 starting:opacity-0">
            {" "}
            <Sayings of={adds} />
          </span>
        ) : null}
      </p>
    </li>
  );
}

export interface HabitProps {
  says: Told[];
  next?: NextQuestionProps;
  old?: boolean;
}

/** What people do, whatever the moment. */
export function Habit({ says, next, old }: HabitProps) {
  return (
    <p
      className={cn(
        "text-pretty text-[17px] font-medium leading-[1.45] transition-opacity duration-200 wrap-anywhere",
        old && "opacity-40",
      )}
    >
      <Sayings of={says} />
      {next && (
        <>
          {" "}
          <NextQuestion {...next} />
        </>
      )}
    </p>
  );
}

const MARK = /^[,.:]/;

function Sayings({ of }: { of: Told[] }) {
  return of.map((one, i) => {
    // A comma stays with the number before it: it never starts a line.
    if (typeof one === "string")
      return typeof of[i - 1] === "object" ? one.replace(MARK, "") : one;
    const after = of[i + 1];
    return (
      <span key={i} className="whitespace-nowrap">
        <button
          type="button"
          onClick={one.onSelect}
          className="cursor-needle border-b-2 border-mark font-semibold leading-[1.3] text-foreground transition-colors hover:border-data hover:text-data focus-visible:rounded-[3px]"
        >
          {one.text}
          <span className="sr-only">: follow them</span>
        </button>
        {typeof after === "string" && after.match(MARK)}
      </span>
    );
  });
}
