import { useState, type CSSProperties } from "react";
import { count, percent } from "../../lib/format";
import { spacedIndexes } from "../../lib/geometry";
import { FOLLOW } from "../../lib/sew";
import { useBox } from "../../lib/use-box";
import { cn } from "../../lib/utils";

export interface ColumnsProps {
  /** Each step of the scale, in its order. It can take the people that it counts. */
  rows: { name: string; value: number; onSelect?: () => void }[];
  /** What the steps are: "Days". */
  scale: string;
  className?: string;
}

const DIGIT = 8.6; // the width of one, in a number
const LETTER = 6.7; // and of a letter, in a name
const longest = (words: string[]) =>
  Math.max(...words.map((word) => word.length));

/** How many there are at each step of a scale: one column each, side by side. */
export function Columns({ rows, scale, className }: ColumnsProps) {
  const { ref, width } = useBox<HTMLDivElement>();
  const [read, setRead] = useState<number | null>(null);

  const values = rows.map(({ value }) => value);
  const highest = Math.max(1, ...values);
  const all = Math.max(
    1,
    values.reduce((sum, value) => sum + value, 0),
  );
  const names = rows.map(({ name }) => name);
  const room = width / rows.length;
  const hasNumbers = room >= DIGIT * longest(values.map(count)) + 4;
  const hasNames = room >= LETTER * longest(names.join(" ").split(" ")) + 2;
  const named = spacedIndexes(
    rows.length,
    width - room,
    LETTER * longest(names) + 12,
  );
  const main = read ?? values.indexOf(Math.max(...values));

  return (
    <div
      ref={ref}
      className={cn("flex h-full min-w-0 flex-col", className)}
      onPointerLeave={() => setRead(null)}
    >
      <ol
        className={cn(
          "grid min-h-0 flex-1 auto-cols-fr grid-flow-col grid-rows-[minmax(0,1fr)_auto]",
          hasNumbers ? "gap-x-2" : "gap-x-[3px]",
        )}
      >
        {rows.map(({ name, value, onSelect }, i) => {
          // What is too wide for its column stays inside the figure.
          const place = cn(
            "whitespace-nowrap",
            i === 0 && "self-start",
            i === rows.length - 1 && "self-end",
          );
          const isNamed =
            hasNames || (read === null ? named.includes(i) : read === i);
          return (
            <li
              key={name}
              onPointerEnter={() => setRead(i)}
              className={cn(
                "relative row-span-2 grid min-w-0 grid-rows-subgrid transition-opacity duration-150",
                read !== null && read !== i && "opacity-45",
              )}
            >
              <div className="flex min-h-0 min-w-0 flex-col items-center justify-end border-b border-mark">
                <b
                  className={cn(
                    "text-[15px] font-[640] leading-5",
                    onSelect &&
                      read === i &&
                      "underline decoration-[1.5px] underline-offset-4",
                    !hasNumbers && (i === main ? place : "sr-only"),
                  )}
                >
                  {count(value)}
                </b>
                <small
                  className={cn(
                    "mb-1 text-[12.5px] leading-[18px] text-muted-foreground",
                    !hasNumbers && (i === main ? place : "sr-only"),
                  )}
                >
                  {percent(value / all)}
                </small>
                <i
                  aria-hidden="true"
                  className="h-[calc((100%-42px)*var(--share))] w-full max-w-28 shrink-0 bg-data-solid transition-[height] duration-500 motion-reduce:transition-none"
                  style={{ "--share": value / highest } as CSSProperties}
                />
              </div>
              <span
                className={cn(
                  "mt-2 text-center text-xs font-medium text-faint",
                  !hasNames && (isNamed ? "flex justify-center" : "sr-only"),
                )}
              >
                {hasNames ? (
                  name
                ) : (
                  <span className="whitespace-nowrap">{name}</span>
                )}
              </span>
              {onSelect && (
                <button
                  type="button"
                  title={FOLLOW}
                  aria-label={`${name}: ${count(value)}`}
                  onClick={onSelect}
                  onFocus={() => setRead(i)}
                  onBlur={() => setRead(null)}
                  className="absolute inset-0 cursor-needle rounded-md"
                />
              )}
            </li>
          );
        })}
      </ol>
      <p className="mt-1.5 text-center text-[13px] text-muted-foreground">
        {scale}
      </p>
    </div>
  );
}
