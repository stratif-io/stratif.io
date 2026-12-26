import type { ReactNode } from "react";
import { count, percent } from "../../lib/format";
import {
  bandPath,
  baseOf,
  flagOf,
  indexAt,
  scaleFor,
  xOf,
  yOf,
  type Frame,
  type Point,
} from "../../lib/geometry";
import { ringsIn, roundUnder, seatsFor } from "../../lib/rings";
import { colourAt } from "../../lib/tones";
import { useBox } from "../../lib/use-box";
import { useReading } from "../../lib/use-reading";
import { useTween } from "../../lib/use-tween";
import { cn } from "../../lib/utils";
import { Dates, HALO, Levels, Numbers, type Open } from "./Axes";
import { Curve, Flag } from "./Curve";

export interface RingRow {
  name: string;
  /** One number per period. */
  values: number[];
  /** Over the whole period. It is not always their sum: see `apart`. */
  total: number;
  /** A CSS colour, from lib/tones. */
  fill: string;
}

export interface RingsProps {
  /** Everything together: the curve, above the rings. */
  whole: Omit<RingRow, "fill">;
  /** The biggest first. Those that have no place are drawn together. */
  rows: RingRow[];
  /** Each period in full: "week of Sep 14". */
  labels: string[];
  /** Each period as short as it gets: "Sep 14". */
  ticks: string[];
  /** How long a period is: "week". */
  per: string;
  /** What is counted: "events". */
  unit: string;
  /** A number of it: "20 events", "1 event". */
  says: (value: number) => string;
  format?: (value: number) => string;
  /** The rows overlap: somebody in two countries. Nobody can add them up. */
  apart?: boolean;
  /** The one thing to look at: the ring of a row, or a point of the curve. */
  mark?: { at: number; text: string; name?: string };
  open?: Open;
  className?: string;
}

const NARROW = 700;
const HEAD = 26; // the period that is read
const GAP = 22; // between the curve and the first row
const FOOT = 30; // the dates
const LOW = 110; // the curve, at least
const THIN = 37; // a row, at least: a name and its share
const LETTER = 7.4; // the width of one in a name, on average
const TIGHT = 12; // closer than that, rings are a blur
const KEY = 11; // the radius of the ring that says how much a ring is
const HOT = "hsl(var(--hot))";

const within = (value: number, low: number, high: number) =>
  Math.max(low, Math.min(high, value));

const isCut = (i: number, last: number, open?: Open) =>
  Boolean((open?.first && i === 0) || (open?.last && i === last));

/** The values that have no place, as one. */
const together = (rows: RingRow[]): RingRow => ({
  name: `${rows.length} others`,
  values: rows[0].values.map((_, i) =>
    rows.reduce((sum, { values }) => sum + values[i], 0),
  ),
  total: rows.reduce((sum, { total }) => sum + total, 0),
  fill: colourAt(-1),
});

/** Everything in one curve, then a chain of rings per value, on the same dates. */
export function Rings({
  whole,
  rows,
  labels,
  ticks,
  per,
  unit,
  says,
  format = count,
  apart = false,
  mark,
  open,
  className,
}: RingsProps) {
  const { ref, width, height } = useBox<HTMLDivElement>();
  const { read, setRead, keys } = useReading(labels.length);
  const last = labels.length - 1;
  const small = width < NARROW;

  const places = Math.floor((0.73 * height - HEAD - GAP - FOOT) / 55);
  const [shown, others] = seatsFor(
    rows,
    small ? 6 : within(places, 5, 8),
    mark?.name,
  );
  const isRest = others.length > 0 && !apart;
  const lines = isRest ? [...shown, together(others)] : shown;

  // From left to right: the names, the figure, the numbers.
  const longest = Math.max(...[whole, ...lines].map(({ name }) => name.length));
  const names = small ? 0 : within(longest * LETTER + 60, 170, 300);
  const [left, right] = [names + 6, width - (small ? 0 : 92) - 6];
  const each = (right - left) / labels.length;
  const isRibbon = each < TIGHT;

  // From top to bottom: the curve, a row for each value, the dates.
  const label = small ? 22 : 0; // on a phone, a name is above its rings
  const top = small ? HEAD + label + 16 : HEAD;
  const curve = small ? 104 : within(0.27 * height, LOW, 210);
  const free = height - HEAD - curve - GAP - FOOT;
  const power = isRibbon ? 1 : 2;
  const { radius, scale, heights } = ringsIn({
    rows: lines.map(({ values }) => values),
    power,
    room: small ? undefined : free,
    widest: isRibbon
      ? 60
      : within(each * (small ? 3 : 2.3), 20, small ? 44 : 92),
    least: small ? 24 : THIN,
    pad: small ? 8 : 12,
  });
  // What the rings do not take is for the curve.
  const rest = small ? 0 : free - heights.reduce((sum, one) => sum + one, 0);
  const tall = curve + Math.max(0, rest);
  const first = top + tall + GAP;
  const ends = heights.map((_, i) =>
    heights.slice(0, i + 1).reduce((sum, one) => sum + label + one, first),
  );
  const floor = ends[ends.length - 1] ?? first;
  const middles = heights.map((one, i) => ends[i] - one / 2);
  const lowest = HEAD + LOW + GAP + THIN * lines.length + FOOT;

  // The rings of both ends stay inside.
  const isRing = (i: number) => !isRibbon || isCut(i, last, open);
  const reach = (end: number) =>
    Math.max(
      8,
      ...lines.flatMap(({ values }) =>
        values.map((value, i) =>
          isRing(i) ? 2 + radius(value) - Math.abs(i - end) * each * 0.9 : 0,
        ),
      ),
    );
  const levels = scaleFor(Math.max(...whole.values, 1), small ? 2 : 3);
  const frame: Frame = {
    left: left + reach(0),
    top,
    width: Math.max(1, right - reach(last) - left - reach(0)),
    height: tall,
    count: labels.length,
    max: levels.top,
  };
  const wide = { ...frame, left, width: right - left };
  const step = frame.width / Math.max(1, last);
  const pointsOf = (values: number[]) =>
    values.map((v, i): Point => [xOf(frame, i), yOf(frame, v)]);

  const [all, ...drawn] = useTween(
    [whole, ...lines].map(({ values }) => values),
  );
  const flag =
    mark && !mark.name
      ? flagOf(pointsOf(whole.values), mark, frame)
      : undefined;
  const hotOf = ({ name }: RingRow) => {
    if (!mark || mark.name !== name || read !== null) return undefined;
    // On a phone, the name and the number of the row are on that line too.
    const x = xOf(frame, mark.at);
    const isFree = x > name.length * LETTER + 40 && x < width - 80;
    return small && !isFree ? { at: mark.at } : mark;
  };

  const numberOf = ({ values, total }: Omit<RingRow, "fill">) =>
    read === null ? total : values[read];
  const share = (row: RingRow) =>
    `${percent(numberOf(row) / (numberOf(whole) || 1))} of the ${unit}`;
  const one = roundUnder((KEY / scale) ** power);

  return (
    <div className={cn("flex h-full min-w-0 flex-col", className)}>
      <div
        ref={ref}
        role="group"
        aria-label={`${whole.name} over time. Left and right arrows read each period`}
        {...keys}
        className="relative flex-1"
        style={{ minHeight: small ? floor + FOOT : lowest }}
      >
        {width > 0 && labels.length > 0 && (
          <>
            <svg
              width={width}
              height={floor + FOOT}
              aria-hidden="true"
              className="absolute inset-0 block touch-pan-y overflow-visible"
              onPointerMove={(event) => {
                const box = event.currentTarget.getBoundingClientRect();
                const at = event.clientX - box.left;
                const isIn = at >= left - 6 && at <= right + 6;
                setRead(isIn ? indexAt(frame, at) : null);
              }}
              onPointerLeave={() => setRead(null)}
            >
              {read !== null && (
                <rect
                  x={xOf(frame, read) - Math.max(1, step / 2)}
                  y={top - 6}
                  width={Math.max(2, step)}
                  height={floor - top + 8}
                  rx={Math.min(4, step / 2)}
                  className="fill-foreground/5"
                />
              )}
              <Levels frame={wide} scale={levels} />
              <Curve points={pointsOf(all)} base={baseOf(frame)} open={open} />
              <Numbers
                frame={wide}
                scale={levels}
                format={format}
                small={small}
                covered={small ? flag?.covered : undefined}
              />
              {flag && read === null && <Flag {...flag} />}
              {read !== null && (
                <circle
                  cx={xOf(frame, read)}
                  cy={yOf(frame, whole.values[read])}
                  r={4.5}
                  className="fill-data stroke-background"
                  strokeWidth={2}
                />
              )}
              {lines.map((line, i) => (
                <Chain
                  key={line.name}
                  values={drawn[i] ?? line.values}
                  fill={line.fill}
                  middle={middles[i]}
                  {...{ frame, radius, read, open, isRibbon }}
                  hot={hotOf(line)}
                />
              ))}
              <Dates
                frame={{ ...frame, height: floor - top }}
                ticks={ticks}
                room={small ? 62 : 84}
                open={open}
                sides={[left, right]}
              />
            </svg>

            <p
              aria-live="polite"
              className="absolute right-0 top-0 whitespace-nowrap text-[13px] text-faint"
            >
              {read === null ? "the whole period" : labels[read]}
              {read !== null && (
                <span className="sr-only">{`: ${says(whole.values[read])}`}</span>
              )}
            </p>
            <ul className="pointer-events-none">
              <Name
                name={whole.name}
                number={format(numberOf(whole))}
                at={small ? HEAD : top + tall / 2}
                wide={names && names - 56}
              >
                <i className="mt-2 h-[2.5px] w-[11px] shrink-0 rounded-full bg-data" />
              </Name>
              {lines.map((line, i) => (
                <Name
                  key={line.name}
                  name={line.name}
                  share={small ? undefined : share(line)}
                  number={format(numberOf(line))}
                  at={small ? ends[i] - heights[i] - label + 2 : middles[i]}
                  wide={names && names - 12}
                >
                  <i
                    className="mx-px mt-[5px] size-[9px] shrink-0 rounded-full border-[1.5px]"
                    style={{ borderColor: line.fill }}
                  />
                </Name>
              ))}
            </ul>
          </>
        )}
      </div>
      {width > 0 && (
        <p
          className="flex flex-wrap items-center gap-x-6 gap-y-1 pt-3 text-xs font-medium text-faint"
          style={{ paddingLeft: left }}
        >
          <span className="flex items-center gap-2">
            <Sample radius={radius(one)} isRibbon={isRibbon} />
            <span className="first-letter:uppercase">
              {`${says(one)} in one ${per}. The ${isRibbon ? "thicker the ribbon" : "bigger the ring"}, the higher the number.`}
            </span>
          </span>
          {others.length > 0 && apart && (
            <span>{`${others.length} others are not drawn: they overlap, so they cannot be added up.`}</span>
          )}
        </p>
      )}
    </div>
  );
}

/** One value over time: a ring per period, or a ribbon when there are too many. */
function Chain({
  values,
  fill,
  middle,
  frame,
  radius,
  read,
  open,
  isRibbon,
  hot,
}: {
  values: number[];
  fill: string;
  middle: number;
  frame: Frame;
  radius: (value: number) => number;
  read: number | null;
  open?: Open;
  isRibbon: boolean;
  /** The number of this ring is written, unless there is something else there. */
  hot?: { at: number; text?: string };
}) {
  const isWhole = (i: number) => !isCut(i, values.length - 1, open);
  const side = (way: 1 | -1) =>
    values
      .map((v, i): Point => [xOf(frame, i), middle + way * radius(v)])
      .filter((_, i) => isWhole(i));
  return (
    <g>
      <path
        d={`M${frame.left} ${middle}h${frame.width}`}
        className="stroke-border"
      />
      {isRibbon && (
        <path
          d={bandPath(side(-1), side(1))}
          style={{ fill, stroke: fill }}
          fillOpacity={0.3}
        />
      )}
      {values.map((value, i) => {
        if (value <= 0) return null;
        const isHot = hot?.at === i;
        const isLit = isHot || read === i;
        const [x, r] = [xOf(frame, i), radius(value)];
        const colour = isHot ? HOT : fill;
        if (isRibbon && isWhole(i))
          return (
            isLit && (
              <path
                key={i}
                d={`M${x} ${middle - r}v${2 * r}`}
                style={{ stroke: colour }}
                strokeWidth={3}
                strokeLinecap="round"
              />
            )
          );
        return (
          <circle
            key={i}
            cx={x}
            cy={middle}
            r={r}
            style={{ fill: colour, stroke: colour }}
            strokeWidth={isLit ? 2.25 : 1.5}
            strokeDasharray={isWhole(i) ? undefined : Math.min(3, 0.8 * r)}
            fillOpacity={isWhole(i) ? (read === i ? 0.55 : 0.17) : 0}
          />
        );
      })}
      {hot?.text && (
        <text
          x={xOf(frame, hot.at)}
          y={middle - radius(values[hot.at]) - 7}
          textAnchor="middle"
          className={cn("fill-foreground text-[13px] font-semibold", HALO)}
        >
          {hot.text}
        </text>
      )}
    </g>
  );
}

/** A name on the left, and its number on the right. */
function Name({
  name,
  share,
  number,
  at,
  wide,
  children,
}: {
  name: string;
  share?: string;
  number: string;
  at: number;
  /** Nothing on a phone, where the name has the whole line. */
  wide: number;
  children: ReactNode;
}) {
  return (
    <li
      className={cn(
        "absolute inset-x-0 flex items-center justify-between gap-3 leading-tight",
        wide && "-translate-y-1/2",
      )}
      style={{ top: at }}
    >
      <span
        className="flex min-w-0 items-start gap-2"
        style={{ maxWidth: wide || undefined }}
      >
        {children}
        <span className="min-w-0">
          <b
            title={name}
            className="pointer-events-auto block truncate text-[14px] font-semibold"
          >
            {name}
          </b>
          {share && (
            <span className="block text-[12.5px] text-faint">{share}</span>
          )}
        </span>
      </span>
      <b className="text-[15px] font-semibold">{number}</b>
    </li>
  );
}

/** How big one number is. */
function Sample({ radius, isRibbon }: { radius: number; isRibbon: boolean }) {
  const size = 2 * radius + 2;
  return (
    <svg
      width={size}
      height={size}
      aria-hidden="true"
      className="shrink-0 fill-current stroke-current"
      strokeWidth={1.5}
    >
      {isRibbon ? (
        <>
          <path d={`M0 1h${size}v${size - 2}H0`} stroke="none" opacity={0.3} />
          <path d={`M0 1h${size}M0 ${size - 1}h${size}`} strokeWidth={1} />
        </>
      ) : (
        <circle cx={size / 2} cy={size / 2} r={radius} fillOpacity={0.17} />
      )}
    </svg>
  );
}
