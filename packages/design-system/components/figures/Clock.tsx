import type { MouseEvent } from "react";
import { arcPath, hourAt, petalPath, pointOf, reachOf } from "../../lib/clock";
import { FOLLOW, FOLLOW_KEY } from "../../lib/sew";
import { useBox } from "../../lib/use-box";
import { useReading } from "../../lib/use-reading";
import { useTween } from "../../lib/use-tween";
import { cn } from "../../lib/utils";

export interface ClockDay {
  name: string;
  /** From midnight, one for each hour. Nothing when nobody knows it yet. */
  values: (number | null)[];
}

export interface ClockProps {
  /** The whole week first: it stays behind the day that is looked at. */
  days: ClockDay[];
  /** Which one is looked at. */
  day?: number;
  /** Looks at another one. */
  onDay?: (day: number) => void;
  /** A number in words: "41 people". */
  says: (value: number, day: ClockDay) => string;
  /** Takes the people of an hour, on a day of the list. */
  onSelect?: (choice: { day: number; hour: number }) => void;
  className?: string;
}

const NARROW = 700;
const EDGE = 30; // around the clock, for its hours
const HOLE = 0.34; // of the clock: the middle, where the words are...
const WORDS = 56; // ...and what they need
const NIGHT = [21, 31] as [number, number]; // from nine to seven
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

const within = (value: number, low: number, high: number) =>
  Math.max(low, Math.min(high, value));
const timeOf = (hour: number) => `${String(hour).padStart(2, "0")}:00`;

/** When people come: a petal for each hour, on the whole week or on one of its days. */
export function Clock({
  days,
  day: at = 0,
  onDay,
  says,
  onSelect,
  className,
}: ClockProps) {
  const { ref, width, height } = useBox<HTMLDivElement>();
  const { name, values } = days[at];
  const numbers = values.map(Number);
  const busiest = numbers.indexOf(Math.max(...numbers));

  const { read, setRead, keys } = useReading(24, {
    shown: busiest,
    onTake: take,
  });
  const hour = read ?? busiest;
  const canTake = (hour: number) => Boolean(onSelect && numbers[hour]);
  function take(hour: number) {
    if (canTake(hour)) onSelect?.({ day: at, hour });
  }

  const small = width < NARROW;
  const size = small
    ? Math.min(width, 420)
    : Math.min(within(height, 400, 600), 0.5 * width);
  const middle = size / 2;
  const outer = middle - EDGE;
  const inner = Math.max(HOLE * outer, WORDS);

  // Every day is on the same scale: a quiet one has a small flower.
  const most = Math.max(...days.flatMap((day) => day.values.map(Number))) || 1;
  const sharesOf = (day: ClockDay) =>
    day.values.map((value) => Number(value) / most);
  const shares = sharesOf(days[at]);
  const [petals] = useTween([shares], { of: JSON.stringify([at, days]) });

  /** Nothing in the middle, nor outside. */
  const hourOf = ({ currentTarget, clientX, clientY }: MouseEvent) => {
    const box = currentTarget.getBoundingClientRect();
    const [x, y] = [clientX - box.left, clientY - box.top];
    const far = Math.hypot(x - middle, y - middle);
    return far > inner && far < middle ? hourAt([x, y], middle) : null;
  };

  return (
    <div
      ref={ref}
      className={cn(
        "flex h-full min-w-0",
        small
          ? "flex-col items-center gap-6"
          : "items-center justify-center gap-[6%]",
        className,
      )}
    >
      {width > 0 && (
        <div
          role="group"
          aria-label={`${name}, hour by hour. Left and right arrows read each hour${onSelect ? FOLLOW_KEY : ""}`}
          {...keys}
          className="relative shrink-0 rounded-full"
          style={{ width: size, height: size }}
        >
          <svg
            width={size}
            height={size}
            aria-hidden="true"
            className={cn(
              "block touch-pan-y select-none",
              read !== null && canTake(read) && "cursor-needle",
            )}
            onPointerMove={(event) => setRead(hourOf(event))}
            onPointerLeave={() => setRead(null)}
            onClick={(event) => {
              const hour = hourOf(event);
              if (hour !== null) take(hour);
            }}
          >
            <Face {...{ middle, inner, outer }} />
            {petals.map((share, i) => (
              <path
                key={i}
                d={petalPath(i, inner, reachOf(share, inner, outer), middle, 3)}
                className={i === hour ? "fill-foreground" : "fill-data-solid"}
              />
            ))}
            {(at > 0 ? sharesOf(days[0]) : []).map((share, i) => (
              <path
                key={i}
                d={arcPath(
                  [i + 0.12, i + 0.88],
                  reachOf(share, inner, outer),
                  middle,
                )}
                className={cn(
                  "fill-none stroke-2",
                  share < shares[i]
                    ? "stroke-background"
                    : "stroke-muted-foreground",
                )}
              />
            ))}
            {HOURS.map((hour) => (
              <Tick key={hour} {...{ hour, middle, outer }} />
            ))}
          </svg>
          <p
            role="status"
            className="pointer-events-none absolute inset-0 mx-auto grid place-content-center place-items-center text-center"
            style={{ width: 1.7 * inner }}
          >
            <b
              className="type-title leading-none"
              style={{ fontSize: 0.56 * inner }}
            >
              {timeOf(hour)}
            </b>
            <span className="mt-1.5 text-balance text-[13px] leading-[17px] text-muted-foreground">
              {values[hour] === null
                ? "not known yet"
                : says(numbers[hour], days[at])}
            </span>
          </p>
        </div>
      )}
      <div className={cn("grid gap-4", small ? "w-full" : "min-w-0 flex-1")}>
        <ul
          aria-label="Days"
          className="grid grid-cols-4 gap-x-1 gap-y-2 max-tablet:-mx-1"
        >
          {days.map((day, i) =>
            day.values.every((value) => value === null) ? null : (
              <li key={day.name} className="grid min-w-0">
                <button
                  type="button"
                  aria-pressed={i === at}
                  onClick={() => onDay?.(i)}
                  className="grid min-w-0 justify-items-center gap-2 rounded-xl px-1 pb-2.5 pt-3 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground aria-pressed:bg-cloth aria-pressed:text-foreground"
                >
                  <MiniClock shares={sharesOf(day)} />
                  <span className="max-w-full truncate">{day.name}</span>
                </button>
              </li>
            ),
          )}
        </ul>
        <p className="px-2 text-[13px] text-faint">
          {read !== null && canTake(read) && !small
            ? `${timeOf(read)}: ${FOLLOW}`
            : at > 0
              ? "The line is an average day of the week."
              : "The bigger the petal, the more people. The night is grey."}
        </p>
      </div>
    </div>
  );
}

/** What is behind the petals: the day, and the night. */
function Face({
  middle,
  inner,
  outer,
}: {
  middle: number;
  inner: number;
  outer: number;
}) {
  const wide = outer - inner;
  return (
    <>
      <circle cx={middle} cy={middle} r={outer} className="fill-cloth" />
      <path
        d={arcPath(NIGHT, inner + wide / 2, middle)}
        className="fill-none stroke-mark/30"
        strokeWidth={wide}
      />
      <circle cx={middle} cy={middle} r={inner} className="fill-background" />
    </>
  );
}

/** Three hours in four are only a line. */
function Tick({
  hour,
  middle,
  outer,
}: {
  hour: number;
  middle: number;
  outer: number;
}) {
  const isMain = hour % 6 === 0;
  const isNamed = hour % 3 === 0;
  const [x1, y1] = pointOf(hour, outer + 2, middle);
  const [x2, y2] = pointOf(hour, outer + (isNamed ? 7 : 5), middle);
  const [x, y] = pointOf(hour, outer + 19, middle);
  return (
    <>
      <line {...{ x1, y1, x2, y2 }} className="stroke-mark" strokeWidth={1.5} />
      {isNamed && (
        <text
          x={x}
          y={y}
          dy="0.36em"
          textAnchor="middle"
          className={cn(
            "text-[13px]",
            isMain ? "fill-foreground font-[640]" : "fill-faint font-medium",
          )}
        >
          {hour}
        </text>
      )}
    </>
  );
}

/** The same flower in small, to choose a day. */
function MiniClock({ shares }: { shares: number[] }) {
  const [middle, inner, outer] = [40, 11, 38];
  return (
    <svg viewBox="0 0 80 80" aria-hidden="true" className="w-full max-w-24">
      <Face {...{ middle, inner, outer }} />
      <path
        d={shares
          .map((share, i) =>
            petalPath(i, inner, reachOf(share, inner, outer), middle, 1),
          )
          .join("")}
        className="fill-data-solid"
      />
    </svg>
  );
}
