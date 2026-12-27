import { useId } from "react";
import {
  baseOf,
  dodge,
  linePath,
  scaleFor,
  xOf,
  yOf,
  type Frame,
  type Point,
} from "../../lib/geometry";
import { useBox } from "../../lib/use-box";
import { cn } from "../../lib/utils";
import { HALO } from "./Axes";

interface Line {
  /** One for each week. `null` when there is nothing to say. */
  points: (number | null)[];
  /** What is written at its end, at the height of this number. */
  end: { value: number; text: string };
}

export interface FallProps {
  /** What it shows, for people who cannot see it. */
  label: string;
  /** Those to look at. */
  line: Line;
  /** All the others. */
  others?: Line;
  /** The week in which it starts, and the day: "Nov 16". */
  since: { at: number; day: string };
  /** A round number on the side: "100%", "30 people a week". */
  format: (value: number) => string;
  className?: string;
}

const LETTER = 7.2; // the width of one, on average
const APART = 10; // between a line and the words at its end
const DATE = 24; // half the width of the day

/** What goes wrong: a line that falls, red since then, next to the one of the others. */
export function Fall({
  label,
  line,
  others,
  since,
  format,
  className,
}: FallProps) {
  const id = useId();
  const { ref, width, height } = useBox<HTMLDivElement>();
  const lines = [...(others ? [others] : []), line];
  const longest = Math.max(...lines.map(({ end }) => end.text.length));
  const scale = scaleFor(
    Math.max(0, ...lines.flatMap(({ points }) => points.map((n) => n ?? 0))),
    5,
    true,
  );
  const frame: Frame = {
    left: 0,
    top: 14,
    width: Math.max(1, width - APART - LETTER * longest),
    height: Math.max(1, height - 38),
    count: line.points.length,
    max: scale.top,
  };
  const base = baseOf(frame);
  const pathOf = ({ points }: Line) =>
    linePath(
      points.flatMap((value, i): Point[] =>
        value === null ? [] : [[xOf(frame, i), yOf(frame, value)]],
      ),
    );
  // A point is a whole week: the first bad one starts halfway from the one before.
  const start = Math.max(0, xOf(frame, since.at - 0.5));
  const known = line.points.flatMap((value, i) => (value === null ? [] : i));
  const isLine = known.length > 1 && known[known.length - 1] >= since.at;
  const byHeight = [...lines].sort((a, b) => b.end.value - a.end.value);
  const places = dodge(
    byHeight.map(({ end }) => yOf(frame, end.value)),
    16,
    frame.top,
    base,
  );

  return (
    <div
      ref={ref}
      role="img"
      aria-label={label}
      className={cn("relative min-w-0", className)}
    >
      {width > 0 && height > 0 && (
        <svg
          width={width}
          height={height}
          className="absolute inset-0 block overflow-visible"
        >
          <clipPath id={id}>
            <rect x={start} y={-10} width={width} height={height + 20} />
          </clipPath>
          <path
            d={`M0 ${frame.top}h${frame.width}M0 ${base}h${frame.width}`}
            className="stroke-border"
          />
          {others && (
            <path
              data-others
              d={pathOf(others)}
              strokeWidth={2}
              className="fill-none stroke-faint/50"
            />
          )}
          <path
            d={pathOf(line)}
            strokeWidth={2}
            className="fill-none stroke-foreground"
          />
          <path
            d={`M${start} ${frame.top - 8}V${base + 6}`}
            className="stroke-hot/60"
          />
          <path
            d={pathOf(line)}
            strokeWidth={3}
            strokeLinecap="round"
            clipPath={`url(#${id})`}
            className="fill-none stroke-hot"
          />
          {!isLine && (
            <circle
              cx={frame.width}
              cy={yOf(frame, line.end.value)}
              r={4.5}
              className="fill-hot"
            />
          )}
          <text
            x={0}
            y={frame.top - 5}
            className={cn("fill-faint text-xs font-medium", HALO)}
          >
            {format(scale.top)}
          </text>
          <text
            x={start}
            y={base + 21}
            textAnchor={
              start < DATE
                ? "start"
                : start > frame.width - DATE
                  ? "end"
                  : "middle"
            }
            className="fill-foreground text-xs font-semibold"
          >
            {since.day}
          </text>
          {byHeight.map((one, i) => (
            <text
              key={one === line ? "line" : "others"}
              x={frame.width + APART}
              y={places[i] + 4}
              className={cn(
                "text-[13px]",
                one === line
                  ? "fill-hot-ink font-[660]"
                  : "fill-muted-foreground font-medium",
              )}
            >
              {one.end.text}
            </text>
          ))}
        </svg>
      )}
    </div>
  );
}
