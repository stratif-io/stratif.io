import { Fragment } from "react";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "./tooltip";
import { takeNext } from "../../lib/arrows";
import { cn } from "../../lib/utils";

export interface SegmentedOption {
  value: string;
  label: string;
  tooltip?: string;
}

interface SegmentedProps {
  options: SegmentedOption[];
  value: string;
  onChange: (value: string) => void;
  className?: string;
  defaultValue?: string;
  /** What is chosen here, for people who cannot see it. */
  label?: string;
}

export function Segmented({
  options,
  value,
  onChange,
  className,
  defaultValue,
  label,
}: SegmentedProps) {
  return (
    <TooltipProvider delayDuration={200}>
      <div
        role="radiogroup"
        aria-label={label}
        onKeyDown={takeNext}
        className={cn(
          "inline-flex items-center rounded-[9px] bg-muted p-[3px]",
          className,
        )}
      >
        {options.map((opt) => {
          const active = opt.value === value;
          const isDefault =
            defaultValue !== undefined && opt.value === defaultValue && !active;
          const button = (
            <button
              type="button"
              role="radio"
              aria-checked={active}
              data-active={active}
              onClick={() => onChange(opt.value)}
              className={cn(
                "h-7 grow rounded-md px-3 text-sm font-[560] transition-colors max-desk:h-9",
                active
                  ? "bg-background text-foreground dark:bg-selected"
                  : "text-muted-foreground hover:text-foreground",
                isDefault && "ring-1 ring-muted-foreground/40",
              )}
            >
              {opt.label}
            </button>
          );
          return opt.tooltip ? (
            <Tooltip key={opt.value}>
              <TooltipTrigger asChild>{button}</TooltipTrigger>
              <TooltipContent side="bottom">{opt.tooltip}</TooltipContent>
            </Tooltip>
          ) : (
            <Fragment key={opt.value}>{button}</Fragment>
          );
        })}
      </div>
    </TooltipProvider>
  );
}
