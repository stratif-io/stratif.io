import { useMemo } from "react";
import { Slider } from "@stratif-io/design-system";
import { wholePercent } from "@/features/shared/format";
import { GONE } from "@/features/shared/colors";
import { useCanvas } from "@/features/shared/useCanvas";
import type { JourneyStep, Session } from "@/model/journey";

const COLUMNS = 100;

interface Props {
  journey: JourneyStep[];
  sessions: Session[];
  /** Fade the sessions that stop before the last step. */
  onlyConverted: boolean;
  onAdjust: (step: number, change: Partial<JourneyStep>) => void;
}

/** The same sessions at each step, the longest first. */
export function Funnel({ journey, sessions, onlyConverted, onAdjust }: Props) {
  const ordered = useMemo(
    () => [...sessions].sort((a, b) => b.length - a.length),
    [sessions],
  );
  return (
    <div className="space-y-3 sm:space-y-1.5">
      {journey.map(({ event, next, again }, i) => (
        <div
          key={i}
          className="grid grid-cols-2 gap-x-5 sm:grid-cols-[minmax(0,1fr)_10rem]"
        >
          <Lane
            event={event}
            step={i}
            last={journey.length}
            sessions={ordered}
            onlyConverted={onlyConverted}
          />
          <Chance
            name={`${event} again`}
            text="Do it again"
            value={again}
            max={0.95}
            onChange={(value) => onAdjust(i, { again: value })}
            className="[--color-primary:hsl(var(--chart-9))]"
          />
          {i < journey.length - 1 && (
            <Chance
              name={`${event} to ${journey[i + 1].event}`}
              text="Go on"
              value={next}
              max={1}
              onChange={(value) => onAdjust(i, { next: value })}
            />
          )}
        </div>
      ))}
    </div>
  );
}

interface ChanceProps {
  name: string;
  text: string;
  value: number;
  max: number;
  onChange: (value: number) => void;
  className?: string;
}

/** Beside its step, where its effect shows. */
const Chance = ({
  name,
  text,
  value,
  max,
  onChange,
  className,
}: ChanceProps) => (
  <div className={className}>
    <span className="flex justify-between text-xs">
      <span className="text-muted-foreground">{text}</span>
      <span className="font-mono tabular-nums">{wholePercent(value)}</span>
    </span>
    <Slider
      value={[value]}
      min={0}
      max={max}
      step={0.01}
      onValueChange={([chance]) => onChange(chance)}
      thumbProps={{
        "aria-label": name,
        "aria-valuetext": wholePercent(value),
      }}
      className="py-1.5"
    />
  </div>
);

interface LaneProps {
  event: string;
  step: number;
  last: number;
  sessions: Session[];
  onlyConverted: boolean;
}

function Lane({ event, step, last, sessions, onlyConverted }: LaneProps) {
  const reached = sessions.filter((session) => session.length > step).length;
  const { ref, height } = useCanvas(
    (width) => (width / COLUMNS) * Math.ceil(sessions.length / COLUMNS),
    (context, width, paint) => {
      const cell = width / COLUMNS;
      const lines = Math.ceil(sessions.length / COLUMNS);
      sessions.forEach((session, i) => {
        const here = session.length > step;
        const lit = here && (!onlyConverted || session.length === last);
        // From the lightest, done once, to the darkest, done five times.
        const dark = Math.min(100, 40 + (session[step] - 1) * 15);
        context.globalAlpha = here && !lit ? 0.2 : 1;
        context.fillStyle = paint(
          here
            ? `color-mix(in oklab, hsl(var(--primary)) ${dark}%, hsl(var(--background)))`
            : GONE,
        );
        context.beginPath();
        // Column after column: each step is a bar, that gets shorter.
        context.arc(
          (Math.floor(i / lines) + 0.5) * cell,
          ((i % lines) + 0.5) * cell,
          cell * (here ? 0.4 : 0.15),
          0,
          7,
        );
        context.fill();
      });
    },
  );
  return (
    <figure className="col-span-2 sm:col-span-1 sm:row-span-2">
      <figcaption className="flex items-baseline justify-between text-sm">
        <span className="font-medium">{event}</span>
        <span className="tabular-nums text-muted-foreground">
          {wholePercent(reached / sessions.length)}
        </span>
      </figcaption>
      <canvas
        ref={ref}
        role="img"
        aria-label={`${event}: ${reached} sessions`}
        className="block w-full"
        style={{ height: height || undefined }}
      />
    </figure>
  );
}
