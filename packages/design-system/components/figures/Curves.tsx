import { percent } from "../../lib/format";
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

export interface CurvesProps {
  /** Shares for unit 1, 2, 3… The one before is grey, the one since is not. */
  sets: { name: string; kind: "before" | "since"; shares: number[] }[];
  unit: string;
  className?: string;
}

const NAMES = 96;
const LETTER = 6.8; // the width of one, on average
const APART = 10; // between a curve and its name
const LEAST = 3; // percents, when almost nobody comes back
const TEXT = "fill-faint text-xs font-medium";

/** Two groups of people, unit after unit. */
export function Curves({ sets, unit, className }: CurvesProps) {
  const { ref, width, height } = useBox<HTMLDivElement>();
  const units = Math.max(1, ...sets.map((set) => set.shares.length));
  const longest = Math.max(...sets.map(({ name }) => name.length));
  const names = Math.max(NAMES, APART + LETTER * longest);
  const highest = 100 * Math.max(...sets.flatMap(({ shares }) => shares));
  // In percents: half of one would be written as the next one.
  const scale = scaleFor(Math.max(LEAST, highest), 3);
  const levels = scale.at.map((percents) => percents / 100);
  const frame: Frame = {
    left: 0,
    top: 14,
    width: Math.max(1, width - names),
    height: Math.max(1, height - 40),
    count: units,
    max: scale.top / 100,
  };
  const base = baseOf(frame);
  const lines = sets
    .map((set) => {
      const points = set.shares.map((share, i): Point => [
        xOf(frame, i),
        yOf(frame, share),
      ]);
      return { ...set, points, end: points[points.length - 1] };
    })
    .filter((line) => line.end);
  const byHeight = [...lines].sort((a, b) => a.end[1] - b.end[1]);
  const places = dodge(
    byHeight.map((line) => line.end[1]),
    18,
    frame.top,
    base,
  );
  const word = unit[0].toUpperCase() + unit.slice(1);
  /** Over its line, unless a curve ends there. */
  const besideLine = (line: number) =>
    lines.some(
      ({ end: [x, y] }) => x > frame.width - 34 && y > line - 20 && y <= line,
    )
      ? line + 15
      : line - 5;

  return (
    <div
      ref={ref}
      role="img"
      aria-label={`Share of people who came back, ${unit} after ${unit}`}
      className={cn("relative h-full min-w-0", className)}
    >
      {width > 0 && height > 0 && (
        <svg
          width={width}
          height={height}
          className="absolute inset-0 block overflow-visible"
        >
          {levels.map((share) => (
            <g key={share}>
              <path
                d={`M0 ${yOf(frame, share)}h${frame.width}`}
                className="stroke-border"
              />
              {share > 0 && (
                // Curves go down: the room is on the right.
                <text
                  x={frame.width}
                  y={besideLine(yOf(frame, share))}
                  textAnchor="end"
                  className={TEXT}
                >
                  {percent(share)}
                </text>
              )}
            </g>
          ))}
          <text x={0} y={base + 19} className={TEXT}>
            {word} 1
          </text>
          {units > 1 && (
            <text
              x={frame.width}
              y={base + 19}
              textAnchor="end"
              className={TEXT}
            >
              {word} {units}
            </text>
          )}
          {lines.map(({ name, kind, points, end }) => (
            <g key={name}>
              <path
                d={linePath(points)}
                strokeWidth={kind === "since" ? 2.5 : 2}
                className={cn(
                  "fill-none",
                  kind === "since" ? "stroke-data" : "stroke-faint",
                )}
              />
              <circle
                cx={end[0]}
                cy={end[1]}
                r={4}
                className={kind === "since" ? "fill-data" : "fill-faint"}
              />
              <text
                x={end[0] + APART}
                y={places[byHeight.findIndex((l) => l.name === name)] + 4}
                className={cn(
                  "text-[13px] font-semibold",
                  kind === "since"
                    ? "fill-foreground"
                    : "fill-muted-foreground",
                )}
              >
                {name}
              </text>
            </g>
          ))}
        </svg>
      )}
    </div>
  );
}
