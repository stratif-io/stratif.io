import { useId, type ReactNode } from "react";
import { Slider } from "./slider";
import { cn } from "../../lib/utils";

export interface ParameterSliderProps {
  label: string;
  /** Its letter in a formula, shown beside the label. */
  symbol?: ReactNode;
  /** What the setting changes, in one sentence. */
  hint?: string;
  value: number;
  /** The value as people read it, e.g. "40%". */
  display: string;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  className?: string;
}

/** A setting to play with: its name, its value, and what it means. */
export function ParameterSlider({
  label,
  symbol,
  hint,
  value,
  display,
  min,
  max,
  step,
  onChange,
  className,
}: ParameterSliderProps) {
  const hintId = useId();
  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <div className="flex items-baseline justify-between gap-4">
        <span className="text-sm font-medium">
          {label}
          {symbol && (
            <span className="ml-1.5 text-muted-foreground">{symbol}</span>
          )}
        </span>
        <span className="font-mono text-sm tabular-nums">{display}</span>
      </div>
      <Slider
        value={[value]}
        min={min}
        max={max}
        step={step}
        onValueChange={([next]) => onChange(next)}
        thumbProps={{
          "aria-label": label,
          "aria-valuetext": display,
          "aria-describedby": hint ? hintId : undefined,
        }}
        className="py-2"
      />
      {hint && (
        <p id={hintId} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
    </div>
  );
}
