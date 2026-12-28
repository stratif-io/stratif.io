import { useEffect, useRef, type MouseEvent } from "react";
import { NO_NUMBER } from "../../lib/format";
import {
  bandOf,
  baseOf,
  bridged,
  dodge,
  flagOf,
  indexAt,
  linePath,
  pointsOf,
  scaleFor,
  sharesOf,
  xOf,
  yOf,
  type Frame,
} from "../../lib/geometry";
import { FOLLOW, FOLLOW_KEY } from "../../lib/sew";
import { useBox } from "../../lib/use-box";
import { useReading } from "../../lib/use-reading";
import { RELEASE, ZOOM, useStretch, type Stretch } from "../../lib/use-stretch";
import { useTween } from "../../lib/use-tween";
import { cn } from "../../lib/utils";
import { Band, Dates, Levels, Numbers, type Open } from "./Axes";
import { Curve, Flag } from "./Curve";

export interface CompareProps {
  /** What the line counts, for people who cannot see it: "People per week". */
  name: string;
  /** `null` for a period that has no number, as the average of nothing. */
  now: (number | null)[];
  /** The same moments, one period earlier. `null` where that period is shorter. */
  before?: (number | null)[];
  labels: string[];
  ticks: string[];
  format: (value: number) => string;
  /** This period, then the one before: at the end of each line, or under them on a phone. */
  names?: [now: string, before: string];
  /** The one thing to look at. */
  mark?: { at: number; text: string };
  open?: Open;
  /** Only the highest number on the side: for a small figure among others. */
  bare?: boolean;
  /** Colour of the line, when it stands for a value that has its own. */
  colour?: string;
  /** The part to look at. */
  lit?: Stretch | null;
  /** The period that people read, or none. */
  onRead?: (at: number | null) => void;
  /** Takes the people of a period. */
  onSelect?: (at: number) => void;
  /** Looks closer at some periods, those that the pointer goes over while it is held down. */
  onStretch?: (first: number, last: number) => void;
  className?: string;
}

const NAMES = 128;

const numbersOf = (values: (number | null)[]) =>
  values.map((value) => value ?? 0);

function Lines({
  line: { numbers, known },
  before,
  frame,
  open,
  colour,
  lit,
}: Pick<CompareProps, "before" | "open" | "colour" | "lit"> & {
  line: ReturnType<typeof bridged>;
  frame: Frame;
}) {
  const [current, earlier] = useTween(
    [numbers, ...(before ? [numbersOf(before)] : [])].map((values) =>
      sharesOf(values, frame),
    ),
  ).map((shares) => pointsOf(shares, frame));
  return (
    <>
      {earlier && (
        <path
          d={linePath(earlier.filter((_, i) => before?.[i] !== null))}
          className="fill-none stroke-faint"
          strokeWidth={1.5}
          strokeDasharray="4 4"
        />
      )}
      {known && (
        <Curve
          points={current}
          base={baseOf(frame)}
          {...{ known, open, colour, lit }}
        />
      )}
    </>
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
  mark,
  open,
  bare = false,
  colour,
  lit,
  onRead,
  onSelect,
  onStretch,
  className,
}: CompareProps) {
  const { ref, width, height } = useBox<HTMLDivElement>();
  const canTake = (at: number | null) =>
    Boolean(onSelect && at !== null && now[at]);
  const take = (at: number) => canTake(at) && onSelect!(at);
  const { setRead, keys, ...reading } = useReading(now.length, {
    onTake: take,
  });
  const periodAt = ({ currentTarget, clientX }: MouseEvent) =>
    indexAt(frame, clientX - currentTarget.getBoundingClientRect().left);
  const { stretch, hold } = useStretch(periodAt, onStretch);
  const read = stretch ? null : reading.read;
  const said = useRef<number | null>(null);
  useEffect(() => {
    if (said.current === read) return;
    said.current = read;
    onRead?.(read);
  }, [read, onRead]);

  const small = width < 600;
  const line = bridged(now);
  const numbers = [0, ...line.numbers, ...numbersOf(before ?? [])];
  const lowest = Math.min(...numbers);
  const scale = scaleFor(Math.max(...numbers), 3, bare || small, lowest);
  const left = small ? 0 : 52;
  const under = small && before ? names : undefined;
  const whole: Frame = {
    left,
    top: bare ? 12 : 20,
    width: Math.max(1, width - left - (small ? 4 : names ? NAMES : 10)),
    height: Math.max(1, height - (under ? 76 : bare ? 40 : 48)),
    count: now.length,
    max: scale.top,
  };
  // What is under zero is on the same scale as the rest.
  const share = scale.top / (scale.top - lowest);
  const frame = { ...whole, height: whole.height * share };
  const points = pointsOf(sharesOf(line.numbers, frame), frame);
  const flag = mark && points[mark.at] && flagOf(points, mark, frame);
  const current = read === null ? null : now[read];
  const then = read === null ? null : (before?.[read] ?? null);
  /** Where the words are: beside the line, or in the band. */
  const noteAt = () => {
    if (stretch)
      return {
        top: whole.top + 2,
        left: Math.min(
          width - 230,
          Math.max(left, bandOf(frame, ...stretch)[0]) + 8,
        ),
      };
    if (read === null) return undefined;
    return {
      left: Math.min(width - 190, Math.max(left, xOf(frame, read) + 12)),
    };
  };

  return (
    <div
      ref={ref}
      role="group"
      aria-label={`${name}. Left and right arrows read each period${onSelect ? FOLLOW_KEY : ""}`}
      {...keys}
      className={cn("relative h-full min-w-0", className)}
    >
      {width > 0 && height > 0 && now.length > 0 && (
        <svg
          width={width}
          height={height}
          aria-hidden="true"
          className={cn(
            "absolute inset-0 block touch-pan-y select-none overflow-visible",
            canTake(read) && "cursor-needle",
            stretch && "cursor-ew-resize",
          )}
          {...hold}
          onPointerMove={(event) => setRead(periodAt(event))}
          onPointerLeave={() => setRead(null)}
          onClick={(event) => take(periodAt(event))}
        >
          {stretch && <Band isHeld frame={whole} stretch={stretch} />}
          <Levels frame={frame} scale={scale} />
          <Lines {...{ line, before, frame, open, colour, lit }} />
          <Numbers
            frame={frame}
            scale={scale}
            format={format}
            small={small}
            covered={small ? flag?.covered : undefined}
          />
          <Dates
            frame={whole}
            ticks={ticks}
            room={small ? 66 : 92}
            open={open}
          />
          {names && !small && (
            <Ends {...{ names, before, frame }} now={line.numbers} />
          )}
          {flag && !stretch && read === null && <Flag {...flag} />}
          {read !== null && (
            <g className="pointer-events-none">
              <path
                d={`M${xOf(frame, read)} ${frame.top}V${baseOf(whole)}`}
                className="stroke-foreground"
                strokeWidth={1.5}
              />
              {current !== null && (
                <circle
                  cx={xOf(frame, read)}
                  cy={yOf(frame, current)}
                  r={4.5}
                  className="fill-data stroke-background"
                  style={{ fill: colour }}
                  strokeWidth={2}
                />
              )}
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
          !stretch && read === null && "opacity-0",
        )}
        style={noteAt()}
      >
        {stretch && (
          <>
            {`${labels[stretch[0]]} to ${labels[stretch[1]]}`}
            <span className="block text-faint">{RELEASE}</span>
          </>
        )}
        {read !== null && (
          <>
            <b className="font-[640]">
              {current === null ? NO_NUMBER : format(current)}
            </b>{" "}
            {labels[read]}
            {then !== null && (
              <span className="block text-faint">
                {format(then)} the period before
              </span>
            )}
            {canTake(read) && (
              <span className="block text-faint max-desk:hidden">{FOLLOW}</span>
            )}
            {onStretch && (
              <span className="block text-faint max-desk:hidden pointer-coarse:hidden">
                {ZOOM}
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
