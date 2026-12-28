import {
  bandOf,
  baseOf,
  spacedIndexes,
  xOf,
  yOf,
  type Frame,
  type Scale,
} from "../../lib/geometry";
import type { Stretch } from "../../lib/use-stretch";
import { cn } from "../../lib/utils";

const TEXT = "fill-faint text-xs font-medium";

/** Keeps the words that are over a figure readable. */
export const HALO = "stroke-background [paint-order:stroke] [stroke-width:4px]";

/** The ends that are not whole periods. `isNow` when the last one is going on. */
export interface Open {
  first: boolean;
  last: boolean;
  isNow?: boolean;
}

/** A line across the figure for each round number, behind the data. */
export function Levels({ frame, scale }: { frame: Frame; scale: Scale }) {
  return (
    <g className="fill-none stroke-border">
      {scale.at.map((value) => (
        <path
          key={value}
          d={`M${frame.left} ${yOf(frame, value)}h${frame.width}`}
        />
      ))}
    </g>
  );
}

/** Some periods, behind the data. */
export function Band({
  frame,
  stretch: [first, last],
  sides = [frame.left, frame.left + frame.width],
  isHeld = false,
}: {
  frame: Frame;
  stretch: Stretch;
  /** It stays between them. */
  sides?: [left: number, right: number];
  /** The pointer holds them. */
  isHeld?: boolean;
}) {
  const [start, end] = bandOf(frame, first, last);
  const left = Math.max(sides[0], start);
  const width = Math.min(sides[1], end) - left;
  return (
    <rect
      data-held={isHeld || undefined}
      x={left}
      y={frame.top - 6}
      width={width}
      height={frame.height + 8}
      rx={Math.min(4, width / 2)}
      className={isHeld ? "fill-foreground/[0.07]" : "fill-foreground/5"}
    />
  );
}

/** The round numbers. On a phone they are over the lines, and over the data. */
export function Numbers({
  frame,
  scale,
  format,
  small,
  covered = -Infinity,
}: {
  frame: Frame;
  scale: Scale;
  format: (value: number) => string;
  small: boolean;
  /** The numbers under this one would be on the figure. */
  covered?: number;
}) {
  return (
    <g>
      {scale.at
        .filter((value) => (value || !small) && value >= covered)
        .map((value) => (
          <text
            key={value}
            x={small ? 0 : frame.left - 12}
            y={yOf(frame, value) + (small ? -5 : 4)}
            textAnchor={small ? "start" : "end"}
            className={small ? cn(TEXT, HALO) : TEXT}
          >
            {format(value)}
          </text>
        ))}
    </g>
  );
}

const LETTER = 6.7; // the width of one, on average
const widthOf = (text: string) => text.length * LETTER;
const NOW = { text: "not over yet", width: 68 };
const APART = 12; // between a date and these words

/** Says the year once, then again where it changes: "Dec 2025", "Jan 2026", "Feb". */
function withYearOnce(texts: string[]) {
  const years = texts.map((text) => text.match(/,? (\d{4})$/));
  return texts.map((text, i) =>
    years[i] && years[i][1] === years[i - 1]?.[1]
      ? text.slice(0, years[i].index)
      : text,
  );
}

/**
 * Dates along the bottom, as many as fit. The first period has none when it is
 * not whole, and the one that is going on says so instead.
 */
export function Dates({
  frame,
  ticks,
  room,
  open,
  sides = [frame.left, frame.left + frame.width],
}: {
  frame: Frame;
  ticks: string[];
  room: number;
  open?: Open;
  /** What the words do not cross, when they have more room than the dates. */
  sides?: [left: number, right: number];
}) {
  const last = ticks.length - 1;
  const isNow = last > 0 && open?.last && open.isNow;
  const from = last > 0 && open?.first ? 1 : 0;
  const [left, right] = sides;
  // The first one can start at the edge, and the next one is centred.
  const each = Math.max(room, 1.5 * Math.max(...ticks.map(widthOf)) + 8);
  const wide = xOf(frame, last) - xOf(frame, from);
  const shown = spacedIndexes(last - from + 1, wide, each).map((i) => i + from);
  const texts = withYearOnce(shown.map((i) => ticks[i]));
  const dates = shown
    .map((i, k) => ({ x: xOf(frame, i), text: texts[k] }))
    .filter(
      ({ x, text }) =>
        !isNow || x + widthOf(text) / 2 + APART < right - NOW.width,
    );
  if (isNow) dates.push({ x: right, text: NOW.text });
  return (
    <g>
      {dates.map(({ x, text }) => {
        const half = widthOf(text) / 2;
        const isFirst = x - half < left;
        const isLast = x + half > right;
        return (
          <text
            key={x}
            x={x}
            y={baseOf(frame) + 21}
            textAnchor={
              isFirst === isLast ? "middle" : isFirst ? "start" : "end"
            }
            className={TEXT}
          >
            {text}
          </text>
        );
      })}
    </g>
  );
}

/** Fades the ends that are not whole periods: they are no rise, and no fall. */
export function OpenEnds({ frame, open }: { frame: Frame; open?: Open }) {
  const last = frame.count - 1;
  if (!open || last < 2) return null;
  const veil = (from: number) => (
    <rect
      x={xOf(frame, from)}
      y={frame.top}
      width={xOf(frame, from + 1) - xOf(frame, from) + 1}
      height={frame.height}
      opacity={0.62}
    />
  );
  return (
    <g className="pointer-events-none fill-background">
      {open.first && veil(0)}
      {open.last && veil(last - 1)}
    </g>
  );
}
