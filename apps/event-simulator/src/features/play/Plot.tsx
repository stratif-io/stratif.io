import type { PointerEvent, ReactNode } from "react";
import type { Tick } from "@/features/shared/dates";
import type { Moment } from "@/model/moments";
import { COUNTED } from "./colors";

export interface Line {
  name: string;
  color: string;
  /** What the formula gives for each day. */
  expected: number[];
  /** What it gave before the last setting moved. */
  before?: number[];
  counted: number[];
}

interface Props {
  /** The days in sight: the first one, and how many. */
  from: number;
  days: number;
  day: number;
  ticks: Tick[];
  moments: Moment[];
  lines: Line[];
  max: number;
  format: (value: number) => string;
  onDayChange: (day: number) => void;
  /** The lives, above the curves that add them up. */
  children: ReactNode;
}

const HEIGHT = 130;

/** Lives and curves share their days: a column of one is a point of the other. */
export function Plot(props: Props) {
  const { from, days, day, ticks, moments, lines, max, format } = props;
  const share = (d: number) => `${((d - from) / days) * 100}%`;
  const path = (values: number[]) =>
    values
      .slice(from, from + days)
      .map((value, d) => `${d + 0.5},${HEIGHT * (1 - value / max)}`)
      .join(" ");

  const choose = (e: PointerEvent<HTMLDivElement>) => {
    if (e.type === "pointermove" && e.buttons === 0) return;
    const { left, width } = e.currentTarget.getBoundingClientRect();
    const share = Math.max(0, Math.min(0.999, (e.clientX - left) / width));
    props.onDayChange(from + Math.floor(share * days));
  };

  return (
    <div className="flex text-xs text-muted-foreground">
      <div className="relative w-10 shrink-0">
        {[1, 0.5, 0].map((part) => (
          <span
            key={part}
            className="absolute right-2 translate-y-1/2 tabular-nums"
            style={{ bottom: 20 + part * HEIGHT }}
          >
            {format(max * part)}
          </span>
        ))}
      </div>
      <div
        className="relative min-w-0 flex-1 cursor-crosshair touch-pan-y select-none"
        onPointerDown={choose}
        onPointerMove={choose}
      >
        <div className="absolute inset-x-0 bottom-5 top-0 overflow-hidden">
          {moments.map((moment, i) => (
            <div
              key={i}
              className="absolute inset-y-0 bg-foreground/[0.07]"
              style={{
                left: share(moment.day),
                width: `${(moment.days / days) * 100}%`,
              }}
            />
          ))}
        </div>
        <div className="relative">{props.children}</div>
        <svg
          viewBox={`0 0 ${days} ${HEIGHT}`}
          preserveAspectRatio="none"
          className="relative mt-3 block w-full overflow-visible"
          style={{ height: HEIGHT }}
          aria-hidden
        >
          {[0, 0.5, 1].map((part) => (
            <line
              key={part}
              x2={days}
              y1={part * HEIGHT}
              y2={part * HEIGHT}
              stroke="hsl(var(--border))"
              vectorEffect="non-scaling-stroke"
            />
          ))}
          {lines.map(({ name, color, expected, before, counted }) => (
            <g
              key={name}
              fill="none"
              strokeLinejoin="round"
              className="[&>*]:[vector-effect:non-scaling-stroke]"
            >
              {before && (
                <polyline
                  points={path(before)}
                  stroke="hsl(var(--muted-foreground))"
                  strokeWidth={1.5}
                  strokeDasharray="4 3"
                />
              )}
              <polyline
                points={path(counted.slice(0, day + 1))}
                stroke={COUNTED}
                strokeWidth={1.5}
              />
              <polyline
                points={path(expected)}
                stroke={color}
                strokeWidth={2}
              />
            </g>
          ))}
        </svg>
        <div className="relative h-5">
          {ticks.map(({ day: d, name }) => (
            <span
              key={d}
              className="absolute top-1 whitespace-nowrap"
              style={{ left: share(d) }}
            >
              {name}
            </span>
          ))}
        </div>
        <div
          className="pointer-events-none absolute bottom-5 top-0 w-px bg-foreground/60"
          style={{ left: share(day + 0.5) }}
        />
      </div>
    </div>
  );
}
