import { useState, type MouseEvent, type ReactNode } from "react";
import { NO_NUMBER, count, percent } from "../../lib/format";
import {
  bandPath,
  baseOf,
  bridged,
  flagOf,
  indexAt,
  pointsOf,
  scaleFor,
  sharesOf,
  xOf,
  type Frame,
  type Point,
} from "../../lib/geometry";
import { ringsIn, roundUnder, seatsFor } from "../../lib/rings";
import { FOLLOW, FOLLOW_KEY } from "../../lib/sew";
import { colourAt } from "../../lib/tones";
import { useBox } from "../../lib/use-box";
import { useLeaving } from "../../lib/use-leaving";
import { useReading } from "../../lib/use-reading";
import { RELEASE, ZOOM, useStretch } from "../../lib/use-stretch";
import { useTween } from "../../lib/use-tween";
import { cn } from "../../lib/utils";
import { Follow } from "../ui/follow";
import { ValueIcon, type IconName } from "../ui/value";
import { Band, Dates, HALO, Levels, Numbers, type Open } from "./Axes";
import { Curve, Flag } from "./Curve";

export interface RingRow {
  name: string;
  /** One number per period. */
  values: number[];
  /** Over the whole period. It is not always their sum: see `apart`. */
  total: number;
  /** A CSS colour, from lib/tones. */
  fill: string;
  icon?: IconName;
  /** What it is, for `onSelect`. Without it, nobody can take the row. */
  id?: string;
}

export interface RingsProps {
  /** Everything together: the curve, above the rings. */
  whole: Omit<RingRow, "values" | "fill" | "id"> & {
    /** `null` for a period that has no number, as the average of nothing. */
    values: (number | null)[];
  };
  /**
   * The biggest first. Those that have no place are drawn together. Without
   * any, the curve has all the room.
   */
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
  /** Takes the people of a period, those of a row, or both where they cross. */
  onSelect?: (choice: { at?: number; id?: string }) => void;
  /** Looks closer at some periods, those that the pointer goes over while it is held down. */
  onStretch?: (first: number, last: number) => void;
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
const DASHED = 4; // the radius under which dashes are only crumbs
const HOT = "hsl(var(--hot))";

const within = (value: number, low: number, high: number) =>
  Math.max(low, Math.min(high, value));

/** A row that was not there: it is at its place, with nothing in it. */
const closed = ([middle, , ...radii]: number[]) => [
  middle,
  0,
  ...radii.map(() => 0),
];

/** Words come after the rings, when those that they replace are almost gone. */
const later = (opacity: number) => Math.max(0, 2 * opacity - 1);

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
  onSelect,
  onStretch,
  className,
}: RingsProps) {
  const { ref, width, height } = useBox<HTMLDivElement>();
  const { setRead, keys, ...reading } = useReading(labels.length, {
    onTake: (at) => take(at, -1),
  });
  const periodAt = ({ currentTarget, clientX }: MouseEvent) =>
    indexAt(frame, clientX - currentTarget.getBoundingClientRect().left);
  const { stretch, hold } = useStretch(periodAt, onStretch);
  const read = stretch ? null : reading.read;
  const noted = stretch ? stretch[0] : read; // where the words are
  const [aimed, setAimed] = useState(-1); // the row under the pointer, or the curve
  const last = labels.length - 1;
  const { numbers, known } = bridged(whole.values);
  const small = width < NARROW;
  const isAlone = !rows.length;

  const places = Math.floor((0.73 * height - HEAD - GAP - FOOT) / 55);
  const [shown, others] = seatsFor(
    rows,
    small ? 6 : within(places, 5, 8),
    mark?.name,
  );
  const isRest = others.length > 0 && !apart;
  const lines = isRest ? [...shown, together(others)] : shown;

  // From left to right: the names, the figure, the numbers. The longest name
  // does not count: the curve stays there when the names change.
  const names = small ? 0 : within(0.2 * width, 178, 260);
  const [before, after] = small ? [0, 0] : isAlone ? [46, 4] : [names, 92];
  const [left, right] = [before + 6, width - after - 6];
  const each = (right - left) / labels.length;
  const isRibbon = each < TIGHT;

  // From top to bottom: the curve, a row for each value, the dates.
  const label = small && !isAlone ? 22 : 0; // on a phone, a name is above its rings
  const said = label && mark && !mark.name ? 10 : 0; // the words of the flag, under the total
  const top = small ? HEAD + label + said + 16 : HEAD;
  const curve = small ? (isAlone ? 320 : 104) : within(0.27 * height, LOW, 210);
  const gap = isAlone ? 0 : GAP;
  const free = height - HEAD - curve - gap - FOOT;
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
  const first = top + tall + gap;
  const ends = heights.map((_, i) =>
    heights.slice(0, i + 1).reduce((sum, one) => sum + label + one, first),
  );
  const floor = ends[ends.length - 1] ?? first;
  const middles = heights.map((one, i) => ends[i] - one / 2);
  const lowest = HEAD + LOW + gap + THIN * lines.length + FOOT;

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
  // What is under zero is on the same scale as the rest.
  const under = Math.min(0, ...numbers);
  const levels = scaleFor(Math.max(0, ...numbers), small ? 2 : 3, false, under);
  const place: Frame = {
    left: left + reach(0),
    top,
    width: Math.max(1, right - reach(last) - left - reach(0)),
    height: (tall * levels.top) / (levels.top - under),
    count: labels.length,
    max: levels.top,
  };

  // When the question changes, everything goes from the last answer to this one.
  const of = JSON.stringify([
    [whole.name, whole.total, labels.length],
    ...rows.map(({ name, total }) => [name, total]),
  ]);
  const [[x, y, w, h, start, end, bottom, split], shares] = useTween(
    [
      [
        ...[place.left, place.top, place.width, place.height],
        ...[left, right, floor, isAlone ? 0 : 1],
      ],
      sharesOf(numbers, place),
    ],
    { of },
  );
  const chains = useTween(
    lines.map(({ values }, i) => [middles[i], 1, ...values.map(radius)]),
    { of, names: lines.map(({ name }) => name), start: closed },
  );
  const frame = { ...place, left: x, top: y, width: w, height: h };
  const wide = { ...frame, left: start, width: end - start };
  // A row comes out when the curve is gone from its place, and not over it.
  const ground = y + (h * (levels.top - under)) / levels.top;
  const seen = (middle: number) => within((middle - ground) / GAP, 0, 1);
  const points = pointsOf(shares, frame);

  const flag = mark && !mark.name ? flagOf(points, mark, frame) : undefined;
  const hotOf = ({ name }: RingRow) => {
    if (!mark || mark.name !== name || read !== null) return undefined;
    // On a phone, the name and the number of the row are on that line too.
    const x = xOf(frame, mark.at);
    const isFree = x > name.length * LETTER + 40 && x < width - 80;
    return small && !isFree ? { at: mark.at } : mark;
  };

  /** What a click takes: nobody is where there is no ring, nor in a row that has no id. */
  const choiceAt = (at: number | null, row: number) => {
    if (!onSelect || at === null) return undefined;
    const line = lines[row];
    if (!line) return whole.values[at] ? { at } : undefined;
    const { id, values } = line;
    return values[at] && id !== undefined ? { at, id } : undefined;
  };
  function take(at: number | null, row: number) {
    const choice = choiceAt(at, row);
    if (choice) onSelect?.(choice);
  }
  /** What is under the pointer: a period, and a row or the curve. */
  const placeOf = (event: MouseEvent) => {
    const box = event.currentTarget.getBoundingClientRect();
    const [x, y] = [event.clientX - box.left, event.clientY - box.top];
    const isIn = x >= left - 6 && x <= right + 6;
    const row = ends.findIndex(
      (end, i) => y >= end - heights[i] - label && y < end,
    );
    return [isIn ? periodAt(event) : null, row] as const;
  };
  const choice = choiceAt(read, aimed);
  /** What the pointer can do there. */
  const hintsOf = () => {
    if (stretch) return [RELEASE];
    if (small || read === null) return [];
    const row = lines[aimed] ? `${lines[aimed].name}: ` : "";
    return [
      ...(choice ? [`${row}${FOLLOW}`] : []),
      ...(onStretch ? [ZOOM] : []),
    ];
  };

  const numberOf = ({ values, total }: Omit<RingsProps["whole"], "name">) =>
    read === null ? total : (values[read] ?? 0);
  const readOf = (value: number | null) =>
    value === null ? NO_NUMBER : says(value);
  const share = (row: RingRow) =>
    `${percent(numberOf(row) / (numberOf(whole) || 1))} of the ${unit}`;
  const one = roundUnder((KEY / scale) ** power);

  const parts = lines.map((line, i) => {
    const [middle, opacity, ...radii] = chains[i];
    const { name, fill, icon, id } = line;
    return {
      name,
      fill,
      icon,
      chain: {
        ...{ radii, middle, opacity, frame, read, open, isRibbon },
        isAimed: choice && i === aimed,
      },
      onSelect:
        onSelect && id !== undefined ? () => onSelect({ id }) : undefined,
      hot: hotOf(line),
      words: {
        share: small ? undefined : share(line),
        number: format(numberOf(line)),
        at: small ? middle - heights[i] / 2 - label + 2 : middle,
        wide: names && names - 12,
        opacity: later(opacity),
      },
    };
  });
  const all = useLeaving(width > 0 ? parts : []);

  // What only makes sense beside the rows, and leaves with them.
  const key = {
    side: left,
    radius: radius(one),
    isRibbon,
    text: `${says(one)} in one ${per}. The ${isRibbon ? "thicker the ribbon" : "bigger the ring"}, the higher the number.`,
    more:
      others.length > 0 && apart
        ? `${others.length} others are not drawn: they overlap, so they cannot be added up.`
        : undefined,
  };
  const [around] = useLeaving(
    width > 0 && !isAlone
      ? [
          {
            name: "around",
            whole: {
              name: whole.name,
              number: format(numberOf(whole)),
              at: small ? HEAD : top + tall / 2,
              wide: names && names - 56,
              opacity: later(split),
            },
            opacity: split,
            key,
          },
        ]
      : [],
  );
  const { side, more, text, ...sample } = around?.key ?? key;

  return (
    <div className={cn("flex h-full min-w-0 flex-col", className)}>
      <div
        ref={ref}
        role="group"
        aria-label={`${whole.name} over time. Left and right arrows read each period${onSelect ? FOLLOW_KEY : ""}`}
        {...keys}
        className="relative flex-1"
        style={{ minHeight: small ? bottom + FOOT : lowest }}
      >
        {width > 0 && labels.length > 0 && (
          <>
            <svg
              width={width}
              height={bottom + FOOT}
              aria-hidden="true"
              className={cn(
                "absolute inset-0 block touch-pan-y select-none overflow-visible",
                choice && "cursor-needle",
                stretch && "cursor-ew-resize",
              )}
              {...hold}
              onPointerMove={(event) => {
                const [at, row] = placeOf(event);
                setRead(at);
                setAimed(row);
              }}
              onPointerLeave={() => {
                setRead(null);
                setAimed(-1);
              }}
              onClick={(event) => take(...placeOf(event))}
            >
              {(stretch || read !== null) && (
                <Band
                  frame={{ ...frame, top, height: bottom - top }}
                  stretch={stretch ?? [read!, read!]}
                  sides={[left - 6, right + 6]}
                  isHeld={Boolean(stretch)}
                />
              )}
              <Levels frame={wide} scale={levels} />
              {known && (
                <Curve
                  points={points}
                  base={baseOf(frame)}
                  {...{ known, open }}
                />
              )}
              <Numbers
                frame={wide}
                scale={levels}
                format={format}
                small={small}
                covered={small ? flag?.covered : undefined}
              />
              {flag && !stretch && read === null && <Flag {...flag} />}
              {read !== null && whole.values[read] !== null && (
                <circle
                  cx={points[read][0]}
                  cy={points[read][1]}
                  r={4.5}
                  className="fill-data stroke-background"
                  strokeWidth={2}
                />
              )}
              {all.map(({ name, fill, chain, hot, isGone }) => (
                <Chain
                  key={name}
                  {...chain}
                  {...{ fill, hot, isGone }}
                  opacity={chain.opacity * seen(chain.middle)}
                />
              ))}
              <Dates
                frame={{ ...frame, height: bottom - y }}
                ticks={ticks}
                room={small ? 62 : 84}
                open={open}
                sides={[start, end]}
              />
            </svg>

            <div
              className="pointer-events-none absolute inset-x-0 top-0 flex justify-end whitespace-nowrap text-[13px] text-faint"
              style={{ opacity: isAlone && noted !== null ? 1 : split }}
            >
              {isAlone && noted !== null && (
                // The words are next to their period, or as near as they fit.
                <i style={{ width: points[noted][0] + 12 }} />
              )}
              <p
                aria-live="polite"
                className={cn(
                  "shrink-0",
                  isAlone && noted !== null && "mr-auto",
                )}
              >
                {stretch && `${labels[stretch[0]]} to ${labels[stretch[1]]}`}
                {noted === null && around && "the whole period"}
                {read !== null && labels[read]}
                {read !== null && (
                  <span
                    className={
                      isAlone ? "font-semibold text-foreground" : "sr-only"
                    }
                  >{`: ${readOf(whole.values[read])}`}</span>
                )}
                {hintsOf().map((hint) => (
                  <span
                    key={hint}
                    aria-hidden="true"
                    className={cn(
                      "before:mx-1.5 before:content-['·']",
                      hint === ZOOM && "pointer-coarse:hidden",
                    )}
                  >
                    {hint}
                  </span>
                ))}
              </p>
            </div>
            <ul className="pointer-events-none">
              {around && (
                <Name
                  {...around.whole}
                  isGone={around.isGone}
                  onSelect={onSelect && (() => onSelect({}))}
                >
                  <i className="h-[2.5px] w-[11px] rounded-full bg-data" />
                </Name>
              )}
              {all.map(({ name, fill, icon, chain, words, isGone, ...row }) => (
                <Name
                  key={name}
                  {...words}
                  {...{ name, isGone }}
                  onSelect={row.onSelect}
                  opacity={words.opacity * seen(chain.middle)}
                >
                  {icon ? (
                    <ValueIcon name={icon} className="size-[18px]" />
                  ) : (
                    <i
                      className="size-[9px] rounded-full border-[1.5px]"
                      style={{ borderColor: fill }}
                    />
                  )}
                </Name>
              ))}
            </ul>
          </>
        )}
      </div>
      {width > 0 && (
        <p
          className={cn(
            "flex flex-wrap items-center gap-x-6 gap-y-1 pt-3 text-xs font-medium text-faint",
            around?.isGone && "animate-leave",
          )}
          style={{
            paddingLeft: side,
            opacity: around?.opacity,
            // It keeps its line: the curve has the same height without it.
            visibility: around ? undefined : "hidden",
          }}
        >
          <span className="flex items-center gap-2">
            <Sample {...sample} />
            <span className="first-letter:uppercase">{text}</span>
          </span>
          {more && <span>{more}</span>}
        </p>
      )}
    </div>
  );
}

/** One value over time: a ring per period, or a ribbon when there are too many. */
function Chain({
  radii,
  fill,
  middle,
  opacity,
  frame,
  read,
  open,
  isRibbon,
  isAimed,
  hot,
  isGone,
}: {
  /** One per period, 0 when there was nothing. */
  radii: number[];
  fill: string;
  middle: number;
  opacity: number;
  frame: Frame;
  read: number | null;
  open?: Open;
  isRibbon: boolean;
  /** The pointer is on the ring that is read. */
  isAimed?: boolean;
  /** The number of this ring is written, unless there is something else there. */
  hot?: { at: number; text?: string };
  /** It was in the last answer. */
  isGone?: boolean;
}) {
  const isWhole = (i: number) => !isCut(i, radii.length - 1, open);
  /** The ring under the pointer first, then those of its period. */
  const fullness = (i: number) => {
    if (read === i && isAimed) return 0.85;
    if (!isWhole(i)) return 0;
    return read === i ? 0.45 : 0.17;
  };
  const side = (way: 1 | -1) =>
    radii
      .map((r, i): Point => [xOf(frame, i), middle + way * r])
      .filter((_, i) => isWhole(i));
  return (
    <g style={{ opacity }} className={isGone ? "animate-leave" : undefined}>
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
      {radii.map((r, i) => {
        if (r <= 0) return null;
        const isHot = hot?.at === i;
        const isLit = isHot || read === i;
        const x = xOf(frame, i);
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
            strokeDasharray={isWhole(i) || r < DASHED ? undefined : 3}
            fillOpacity={fullness(i)}
          />
        );
      })}
      {hot?.text && (
        <text
          x={xOf(frame, hot.at)}
          y={middle - radii[hot.at] - 7}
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
  opacity,
  isGone,
  onSelect,
  children,
}: {
  name: string;
  share?: string;
  number: string;
  at: number;
  /** Nothing on a phone, where the name has the whole line. */
  wide: number;
  opacity: number;
  /** It was in the last answer. */
  isGone?: boolean;
  /** Takes the people of the whole row. */
  onSelect?: () => void;
  /** What it looks like, or the colour that it has in the figure. */
  children: ReactNode;
}) {
  return (
    <li
      aria-hidden={isGone}
      className={cn(
        "absolute inset-x-0 flex items-center justify-between gap-3 leading-tight",
        wide && "-translate-y-1/2",
        isGone && "animate-leave",
      )}
      style={{ top: at, opacity }}
    >
      <span
        className="flex min-w-0 items-start gap-2"
        style={{ maxWidth: wide || undefined }}
      >
        <span className="grid size-[18px] shrink-0 place-items-center">
          {children}
        </span>
        <span className="min-w-0">
          <b
            title={name}
            className="pointer-events-auto block truncate text-[14px] font-semibold"
          >
            <Follow onSelect={isGone ? undefined : onSelect}>{name}</Follow>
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
