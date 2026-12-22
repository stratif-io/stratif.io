import type { Moment } from "@/model/moments";
import { DAYS } from "./useDays";

const X = (day: number) => 36 + day * (405 / DAYS);

export interface Line {
  color: string;
  /** What the formula gives for each day. */
  expected: number[];
  /** What it gave before the last concept moved. */
  before?: number[];
  /** What is counted in the dots. */
  counted?: number[];
}

interface Props {
  lines: Line[];
  moments?: Moment[];
  day: number;
  max: number;
  format: (value: number) => string;
  caption: string;
}

/** Formulas as lines, and the people counted so far as dots. */
export function Curve({
  lines,
  moments = [],
  day,
  max,
  format,
  caption,
}: Props) {
  const Y = (value: number) => 92 - (value / max) * 84;
  const points = (values: number[]) =>
    values.map((value, d) => `${X(d)},${Y(value)}`).join(" ");
  return (
    <figure>
      <svg
        viewBox="0 0 450 110"
        className="block w-full text-[11px]"
        aria-hidden
      >
        {moments.map((moment, i) => (
          <rect
            key={i}
            x={X(moment.day)}
            y={Y(max)}
            width={X(Math.min(DAYS, moment.day + moment.days)) - X(moment.day)}
            height={Y(0) - Y(max)}
            fill="hsl(var(--foreground))"
            fillOpacity={0.07}
          />
        ))}
        {[0, max / 2, max].map((value) => (
          <g key={value}>
            <line
              x1={X(0)}
              x2={X(DAYS)}
              y1={Y(value)}
              y2={Y(value)}
              stroke="hsl(var(--border))"
            />
            <text
              x={30}
              y={Y(value) + 4}
              textAnchor="end"
              className="fill-muted-foreground"
            >
              {format(value)}
            </text>
          </g>
        ))}
        {[7, 30, 60, DAYS].map((d) => (
          <text
            key={d}
            x={X(d)}
            y={107}
            textAnchor={d === DAYS ? "end" : "middle"}
            className="fill-muted-foreground"
          >
            D{d}
          </text>
        ))}
        {lines.map(({ color, expected, before, counted }) => (
          <g key={color}>
            {before && (
              <polyline
                points={points(before)}
                fill="none"
                stroke="hsl(var(--muted-foreground))"
                strokeWidth={1.5}
                strokeDasharray="4 3"
              />
            )}
            {counted?.slice(0, day + 1).map((value, d) => (
              <circle
                key={d}
                cx={X(d)}
                cy={Y(value)}
                r={2.2}
                fill="hsl(var(--chart-3))"
              />
            ))}
            <polyline
              points={points(expected)}
              fill="none"
              stroke={color}
              strokeWidth={2}
            />
          </g>
        ))}
        <line
          x1={X(day)}
          x2={X(day)}
          y1={Y(max)}
          y2={Y(0)}
          stroke="hsl(var(--foreground))"
          strokeOpacity={0.5}
        />
      </svg>
      <figcaption className="pb-1.5 text-right text-xs text-muted-foreground">
        {caption} Lines: formulas.
        {lines.some((line) => line.counted) && " Dots: counted."}
        {moments.length > 0 && " Grey: moments."}
        {lines.some((line) => line.before) && " Dashed: before."}
      </figcaption>
    </figure>
  );
}
