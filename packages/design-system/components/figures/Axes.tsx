import {
  baseOf,
  spacedIndexes,
  xOf,
  yOf,
  type Frame,
  type Scale,
} from "../../lib/geometry";

const TEXT = "fill-faint text-xs font-medium";

/** A line across the figure for each round number, behind the data. */
export function Levels({ frame, scale }: { frame: Frame; scale: Scale }) {
  return (
    <g className="fill-none stroke-border">
      {scale.at
        .filter((value) => value > 0)
        .map((value) => (
          <path
            key={value}
            d={`M${frame.left} ${yOf(frame, value)}h${frame.width}`}
          />
        ))}
    </g>
  );
}

/** The round numbers. On a phone they are over the lines, and over the data. */
export function Numbers({
  frame,
  scale,
  format,
  small,
  covered = 0,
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
        .filter((value) => (value > 0 || !small) && value >= covered)
        .map((value) => (
          <text
            key={value}
            x={small ? 0 : frame.left - 12}
            y={yOf(frame, value) + (small ? -5 : 4)}
            textAnchor={small ? "start" : "end"}
            className={TEXT}
          >
            {format(value)}
          </text>
        ))}
    </g>
  );
}

const LETTER = 6.7; // the width of one, on average

/** Dates along the bottom, as many as fit. */
export function Dates({
  frame,
  ticks,
  room,
}: {
  frame: Frame;
  ticks: string[];
  room: number;
}) {
  const last = ticks.length - 1;
  // The first one starts at the edge, and the next one is centred: one and a half.
  const longest = Math.max(...ticks.map((tick) => tick.length)) * LETTER;
  const each = Math.max(room, 1.5 * longest + 8);
  return (
    <g>
      {spacedIndexes(ticks.length, frame.width, each).map((i) => (
        <text
          key={i}
          x={xOf(frame, i)}
          y={baseOf(frame) + 21}
          textAnchor={
            last === 0
              ? "middle"
              : i === 0
                ? "start"
                : i === last
                  ? "end"
                  : "middle"
          }
          className={TEXT}
        >
          {ticks[i]}
        </text>
      ))}
    </g>
  );
}

export interface OpenEndsProps {
  frame: Frame;
  /** Ends that are not whole periods. `isNow` when the last one is going on. */
  open?: { first: boolean; last: boolean; isNow?: boolean };
}

/** Fades the ends that are not whole periods: they are no rise, and no fall. */
export function OpenEnds({ frame, open }: OpenEndsProps) {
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
      {open.last && open.isNow && (
        <text
          x={xOf(frame, last) - 8}
          y={frame.top - 7}
          textAnchor="end"
          className="fill-muted-foreground text-[12.5px] font-medium"
        >
          not over yet
        </text>
      )}
    </g>
  );
}
