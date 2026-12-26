import { useState } from "react";
import { count } from "../../lib/format";
import { linePath, spacedIndexes, type Point } from "../../lib/geometry";
import { AIM } from "../../lib/sew";
import { useBox } from "../../lib/use-box";
import { useTween } from "../../lib/use-tween";
import { cn } from "../../lib/utils";

export interface HillPoint {
  id: string;
  /** In full: "week of Sep 14". */
  name: string;
  /** As short as it gets: "Sep 14". */
  short: string;
  value: number;
  /** The one thing to look at. */
  hot?: boolean;
}

export interface HillProps {
  /** One for each period, in their order. */
  points: HillPoint[];
  onSelect: (id: string) => void;
  className?: string;
}

const NUMBERS = 28; // pixels, above the highest point
const NAMES = 26; // and under the ground
const DIGIT = 8.8; // the width of one, in a number
const LETTER = 6.7; // and of a letter, in a name
const longest = (words: string[]) =>
  Math.max(...words.map((word) => word.length));

/** How many there were in each period. A click takes one. */
export function Hill({ points, onSelect, className }: HillProps) {
  const { ref, width, height } = useBox<HTMLDivElement>();
  const [read, setRead] = useState<number | null>(null);

  const values = points.map(({ value }) => value);
  const most = Math.max(1, ...values);
  const [shares] = useTween([values.map((value) => value / most)]);
  const band = width / points.length;
  const ground = height - NAMES;
  const tops = shares.map((share, i): Point => [
    band * (i + 0.5),
    ground - share * (ground - NUMBERS),
  ]);
  const line: Point[] = [
    [0, tops[0]?.[1]],
    ...tops,
    [width, tops[tops.length - 1]?.[1]],
  ];

  const hasNumbers = band >= DIGIT * longest(values.map(count)) + 6;
  const named = spacedIndexes(
    points.length,
    width - band,
    LETTER * longest(points.map(({ short }) => short)) + 14,
  );
  const hot = points.findIndex((point) => point.hot);
  const main = read ?? (hot < 0 ? values.indexOf(most) : hot);

  return (
    <div
      ref={ref}
      className={cn("relative h-[190px] min-w-0", className)}
      onPointerLeave={() => setRead(null)}
    >
      {width > 0 && points.length > 0 && (
        <>
          <svg
            width={width}
            height={height}
            aria-hidden="true"
            className="absolute inset-0 block"
          >
            <path
              d={`${linePath(line)}V${ground}H0Z`}
              className="fill-data-solid"
            />
          </svg>
          {points.map(({ id, name, short, value, hot: isHot }, i) => {
            const isRead = read === i;
            const isNamed =
              named.length === points.length ||
              (read === null ? named.includes(i) : isRead);
            // What is too wide for its band stays inside the figure.
            const side =
              i < points.length / 4
                ? "left-0"
                : i >= (3 * points.length) / 4
                  ? "right-0"
                  : "left-1/2 -translate-x-1/2";
            const place = (isWide: boolean) =>
              cn(
                "absolute whitespace-nowrap",
                isWide ? side : "inset-x-0 text-center",
              );
            return (
              <button
                key={id}
                type="button"
                aria-label={`${name}: ${count(value)}`}
                disabled={!value}
                onClick={() => onSelect(id)}
                onPointerEnter={() => setRead(i)}
                onFocus={() => setRead(i)}
                onBlur={() => setRead(null)}
                {...AIM}
                style={{ left: band * i, width: band }}
                className={cn(
                  "absolute inset-y-0 rounded-md transition-colors focus-visible:outline-offset-0",
                  isRead && value > 0 && "bg-foreground/[0.07]",
                )}
              >
                {value > 0 && (hasNumbers || i === main) && (
                  <b
                    style={{ top: tops[i][1] - 25 }}
                    className={cn(
                      place(!hasNumbers),
                      "text-[15px] font-[660] leading-5",
                      isHot && "text-hot-ink",
                      isRead &&
                        "underline decoration-[1.5px] underline-offset-4",
                    )}
                  >
                    {count(value)}
                  </b>
                )}
                {isNamed && (
                  <span
                    className={cn(
                      place(named.length < points.length),
                      "bottom-0 text-xs font-medium",
                      isRead ? "text-foreground" : "text-faint",
                    )}
                  >
                    {isRead ? name : short}
                  </span>
                )}
              </button>
            );
          })}
        </>
      )}
    </div>
  );
}
