import { useState, type KeyboardEvent } from "react";
import {
  bandPath,
  baseOf,
  dodge,
  indexAt,
  linePath,
  scaleFor,
  xOf,
  yOf,
  type Frame,
  type Point,
} from "../../lib/geometry";
import { useBox } from "../../lib/use-box";
import { useTween } from "../../lib/use-tween";
import { cn } from "../../lib/utils";
import { Dates, Levels, Numbers, OpenEnds, type OpenEndsProps } from "./Axes";

export interface CompareProps {
  /** What the line counts, for people who cannot see it: "People per week". */
  name: string;
  now: number[];
  /** The same moments, one period earlier. `null` where that period is shorter. */
  before?: (number | null)[];
  labels: string[];
  ticks: string[];
  format: (value: number) => string;
  /** This period, then the one before: at the end of each line, or under them on a phone. */
  names?: [now: string, before: string];
  open?: OpenEndsProps["open"];
  /** Only the highest number on the side: for a small figure among others. */
  bare?: boolean;
  /** Colour of the line, when it stands for a value that has its own. */
  colour?: string;
  className?: string;
}

const NAMES = 128;

function Lines({
  now,
  before,
  frame,
  colour,
}: Pick<CompareProps, "now" | "before" | "colour"> & { frame: Frame }) {
  const [current, earlier] = useTween(
    before ? [now, before.map((value) => value ?? 0)] : [now],
  ).map((row) => row.map((v, i): Point => [xOf(frame, i), yOf(frame, v)]));
  const base = baseOf(frame);
  return (
    <g className="fill-none">
      <path
        d={bandPath(
          current,
          current.map(([x]) => [x, base]),
        )}
        className="fill-data/10"
      />
      {earlier && (
        <path
          d={linePath(earlier.filter((_, i) => before?.[i] !== null))}
          className="stroke-faint"
          strokeWidth={1.5}
          strokeDasharray="4 4"
        />
      )}
      <path
        d={linePath(current)}
        className="stroke-data"
        style={{ stroke: colour }}
        strokeWidth={2.25}
      />
    </g>
  );
}

/** One measure over time, against the period before. */
export function Compare({
  name,
  now,
  before,
  labels,
  ticks,
  format,
  names,
  open,
  bare = false,
  colour,
  className,
}: CompareProps) {
  const { ref, width, height } = useBox<HTMLDivElement>();
  const [at, setAt] = useState<number | null>(null);

  const small = width < 600;
  const last = now.length - 1;
  const highest = Math.max(0, ...now, ...(before ?? []).map((v) => v ?? 0));
  const scale = scaleFor(highest, 3, bare || small);
  const left = small ? 0 : 52;
  const under = small && before ? names : undefined;
  const frame: Frame = {
    left,
    top: bare ? 12 : 20,
    width: Math.max(1, width - left - (small ? 4 : names ? NAMES : 10)),
    height: Math.max(1, height - (under ? 76 : bare ? 40 : 48)),
    count: now.length,
    max: scale.top,
  };
  const read = at === null ? null : Math.min(at, last);
  const then = read === null ? null : (before?.[read] ?? null);

  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const from = read ?? (step > 0 ? -1 : last + 1);
    setAt(Math.min(last, Math.max(0, from + step)));
  };

  return (
    <div
      ref={ref}
      role="group"
      aria-label={`${name}. Left and right arrows read each period`}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onBlur={() => setAt(null)}
      className={cn("relative h-full min-w-0", className)}
    >
      {width > 0 && height > 0 && now.length > 0 && (
        <svg
          width={width}
          height={height}
          aria-hidden="true"
          className="absolute inset-0 block touch-pan-y overflow-visible"
          onPointerMove={(event) => {
            const box = event.currentTarget.getBoundingClientRect();
            setAt(indexAt(frame, event.clientX - box.left));
          }}
          onPointerLeave={() => setAt(null)}
        >
          <Levels frame={frame} scale={scale} />
          <Lines now={now} before={before} frame={frame} colour={colour} />
          <OpenEnds frame={frame} open={open} />
          <Numbers frame={frame} scale={scale} format={format} small={small} />
          <Dates frame={frame} ticks={ticks} room={small ? 66 : 92} />
          {names && !small && (
            <Ends names={names} now={now} before={before} frame={frame} />
          )}
          {read !== null && (
            <g className="pointer-events-none">
              <path
                d={`M${xOf(frame, read)} ${frame.top}V${baseOf(frame)}`}
                className="stroke-foreground"
                strokeWidth={1.5}
              />
              <circle
                cx={xOf(frame, read)}
                cy={yOf(frame, now[read])}
                r={4.5}
                className="fill-data stroke-background"
                strokeWidth={2}
              />
            </g>
          )}
        </svg>
      )}
      {under && (
        <ul className="absolute inset-x-0 bottom-0 flex flex-wrap gap-x-5 text-[13px] font-medium text-muted-foreground">
          {under.map((line, i) => (
            <li key={line} className="flex items-center gap-2">
              <svg width={18} height={2} aria-hidden="true">
                <path
                  d="M0 1h18"
                  className={i === 0 ? "stroke-data" : "stroke-faint"}
                  strokeWidth={i === 0 ? 2.25 : 1.5}
                  strokeDasharray={i === 0 ? undefined : "4 3"}
                />
              </svg>
              {line}
            </li>
          ))}
        </ul>
      )}
      <p
        role="status"
        className={cn(
          "pointer-events-none absolute top-1 whitespace-nowrap rounded-md bg-background px-2 py-1 text-[13px]",
          read === null && "opacity-0",
        )}
        style={
          read === null
            ? undefined
            : {
                left: Math.min(
                  width - 190,
                  Math.max(left, xOf(frame, read) + 12),
                ),
              }
        }
      >
        {read !== null && (
          <>
            <b className="font-[640]">{format(now[read])}</b> {labels[read]}
            {then !== null && (
              <span className="block text-faint">
                {format(then)} the period before
              </span>
            )}
          </>
        )}
      </p>
    </div>
  );
}

function Ends({
  names,
  now,
  before,
  frame,
}: Required<Pick<CompareProps, "names">> &
  Pick<CompareProps, "now" | "before"> & { frame: Frame }) {
  const lines = [now, ...(before ? [before] : [])]
    .map((values, i) => ({
      name: names[i],
      y: yOf(frame, values[values.length - 1] ?? 0),
      current: i === 0,
    }))
    .sort((a, b) => a.y - b.y);
  const places = dodge(
    lines.map((line) => line.y),
    18,
    frame.top,
    baseOf(frame),
  );
  return (
    <g>
      {lines.map((line, i) => (
        <text
          key={line.name}
          x={frame.left + frame.width + 10}
          y={places[i] + 4}
          className={cn(
            "text-[12.5px]",
            line.current
              ? "fill-foreground font-semibold"
              : "fill-muted-foreground font-medium",
          )}
        >
          {line.name}
        </text>
      ))}
    </g>
  );
}
