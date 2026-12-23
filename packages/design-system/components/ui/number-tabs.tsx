import type { KeyboardEvent, ReactNode } from "react";
import { cn } from "../../lib/utils";
import { Skeleton } from "./skeleton";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "./tooltip";

export interface NumberTabsProps {
  /** What is chosen here, for people who cannot see it. */
  label: string;
  /** Some `NumberTab`s. */
  children: ReactNode;
  className?: string;
}

/** A few numbers side by side. The one that is open has its figure below. */
export function NumberTabs({ label, children, className }: NumberTabsProps) {
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const tabs = [
      ...event.currentTarget.querySelectorAll<HTMLElement>("[role=tab]"),
    ];
    const at = tabs.indexOf(event.target as HTMLElement);
    const next = tabs[(at + step + tabs.length) % tabs.length];
    next.focus();
    next.click();
  };
  return (
    <TooltipProvider delayDuration={400}>
      <div
        role="tablist"
        aria-label={label}
        onKeyDown={onKeyDown}
        className={cn(
          "grid gap-y-3.5 max-desk:grid-cols-[repeat(auto-fit,minmax(118px,1fr))] max-tablet:grid-cols-2",
          // The text of the first one lines up with the page. Its line is cut off.
          "desk:-ml-[19px] desk:grid-cols-[repeat(auto-fit,minmax(156px,1fr))] desk:[clip-path:inset(-4px_-4px_-4px_2px)]",
          className,
        )}
      >
        {children}
      </div>
    </TooltipProvider>
  );
}

export interface NumberTabProps {
  name: string;
  /** `null` until it is known. */
  value: string | null;
  /** How it changed. */
  note?: string;
  /** What it counts. */
  hint?: string;
  open: boolean;
  /** It answers the question before: the new number is on its way. */
  old?: boolean;
  onOpen: () => void;
}

export function NumberTab({
  name,
  value,
  note,
  hint,
  open,
  old,
  onOpen,
}: NumberTabProps) {
  const tab = (
    <button
      type="button"
      role="tab"
      aria-selected={open}
      tabIndex={open ? 0 : -1}
      onClick={onOpen}
      className={cn(
        "relative min-w-0 border-l border-border px-[18px] pb-3 pt-1 text-left max-desk:border-0 max-desk:px-0 max-desk:pb-2",
        "after:absolute after:inset-x-[18px] after:bottom-0 after:h-[3px] after:rounded-sm max-desk:after:left-0 max-desk:after:right-6",
        open
          ? "after:bg-foreground"
          : "transition-colors hover:after:bg-border",
      )}
    >
      <span
        className={cn(
          "block truncate text-sm",
          open ? "font-[640]" : "font-[520] text-muted-foreground",
        )}
      >
        {name}
      </span>
      {value === null ? (
        <Skeleton className="mb-[23px] mt-2 h-6 w-24" />
      ) : (
        <span
          className={cn(
            "block transition-opacity duration-200",
            old && "opacity-40",
          )}
        >
          <span className="type-number block truncate max-desk:text-[25px]">
            {value}
          </span>
          <span className="block min-h-[19px] text-[13px] text-muted-foreground">
            {note}
          </span>
        </span>
      )}
    </button>
  );
  return hint ? (
    <Tooltip>
      <TooltipTrigger asChild>{tab}</TooltipTrigger>
      <TooltipContent side="bottom" className="max-w-[280px] text-pretty">
        {hint}
      </TooltipContent>
    </Tooltip>
  ) : (
    tab
  );
}
