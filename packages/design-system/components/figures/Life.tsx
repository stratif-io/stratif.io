import { useBox } from "../../lib/use-box";
import { cn } from "../../lib/utils";

export interface LifeEvent {
  /** Any number that grows with time. */
  at: number;
  name: string;
  /** Written under the moments that count. */
  label?: string;
}

export interface LifeProps {
  events: LifeEvent[];
  fill: (name: string) => string;
  className?: string;
}

const LETTER = 7.2; // pixels, near enough to know whether two labels touch
const ROW = 18;
const LINE = 2; // the width of a moment

interface Placed {
  label: string;
  x: number;
  row: number;
  flip: boolean;
}

/** Puts each label on the first row where it touches no other. */
function placeLabels(
  labels: { text: string; x: number }[],
  width: number,
): Placed[] {
  const ends: number[] = [];
  return labels.map(({ text, x }) => {
    const size = text.length * LETTER + 12;
    const flip = x + size > width;
    const start = flip ? x - size : x;
    const free = ends.findIndex((end) => end <= start);
    const row = free < 0 ? ends.length : free;
    ends[row] = start + size;
    return { label: text, x, row, flip };
  });
}

/** Everything one person did, on one line. */
export function Life({ events, fill, className }: LifeProps) {
  const { ref, width } = useBox<HTMLDivElement>();
  const first = events[0]?.at ?? 0;
  const length = Math.max(1, (events[events.length - 1]?.at ?? 0) - first);
  const share = (at: number) => 0.01 + (0.98 * (at - first)) / length;

  const labels = placeLabels(
    events.flatMap((event) =>
      event.label ? [{ text: event.label, x: share(event.at) * width }] : [],
    ),
    width,
  );
  const rows = Math.max(0, ...labels.map((label) => label.row + 1));
  const quietFirst = [...events].sort(
    (a, b) => Number(!!a.label) - Number(!!b.label),
  );

  return (
    <div
      ref={ref}
      className={cn("relative min-w-0", className)}
      style={{ paddingBottom: rows * ROW + 6 }}
    >
      <svg
        aria-hidden="true"
        className="block h-[72px] w-full rounded-lg bg-muted"
      >
        {width > 0 &&
          quietFirst.map((event, i) => (
            <rect
              key={i}
              x={Math.round(share(event.at) * width) - LINE / 2}
              width={LINE}
              height="100%"
              className={event.label ? "fill-hot" : undefined}
              style={event.label ? undefined : { fill: fill(event.name) }}
            />
          ))}
      </svg>
      {labels.map(({ label, x, row, flip }, i) => (
        <span
          key={i}
          className={cn(
            "absolute whitespace-nowrap text-[12.5px] font-semibold",
            flip && "-translate-x-full",
          )}
          style={{ left: x, top: 77 + row * ROW }}
        >
          {label}
        </span>
      ))}
    </div>
  );
}
