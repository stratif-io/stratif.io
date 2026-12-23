import type { CSSProperties } from "react";
import { count } from "../../lib/format";
import { useBox } from "../../lib/use-box";
import { cn } from "../../lib/utils";
import { Name } from "./Name";

export interface Way {
  steps: string[];
  people: number;
}

export interface WaysProps<T extends Way> {
  /** The most common first. */
  rows: T[];
  /** The step that most of them share. */
  common?: string | null;
  onOpen: (way: T) => void;
  className?: string;
}

const THICKEST = 165; // a way alone does not have to fill the page
const THINNEST = 36; // two lines of text
const GAP = 12;

/** The ways from one event to another. The more people, the thicker. */
export function Ways<T extends Way>({
  rows,
  common,
  onOpen,
  className,
}: WaysProps<T>) {
  const { ref, width } = useBox<HTMLOListElement>();
  const small = width < 620;
  const longest = Math.max(...rows.map((row) => row.steps.length));
  const room = small ? (width + 2) / 70 : (width - 130) / 98;
  const columns = Math.min(longest, Math.max(1, Math.floor(room)));

  const most = Math.max(1, ...rows.map((row) => row.people));
  const drawn = rows.map((row) => {
    const lines = Math.ceil(row.steps.length / columns);
    const thick = Math.max(THINNEST, (row.people / most) * THICKEST);
    return { row, lines, thick, tall: thick * lines + (small ? 32 : 0) };
  });
  const all = drawn.reduce((sum, { tall }) => sum + tall + GAP, -GAP);

  return (
    <ol
      ref={ref}
      className={cn(
        "flex min-w-0 flex-col gap-3 max-desk:gap-5 desk:h-full desk:max-h-(--all)",
        className,
      )}
      style={px({ "--all": all })}
    >
      {drawn.map(({ row, lines, thick, tall }) => (
        <li
          key={row.steps.join(" > ")}
          className={cn(
            "grid desk:basis-0 desk:max-h-(--tall)",
            small ? "gap-1" : "grid-cols-[120px_1fr] gap-3",
          )}
          style={{
            flexGrow: row.people * lines,
            ...px({ "--tall": tall, "--low": Math.max(40, thick * 0.6) }),
          }}
        >
          <p className="self-center text-muted-foreground">
            <b className="type-number !text-2xl text-foreground">
              {count(row.people)}
            </b>{" "}
            {row.people === 1 ? "person" : "people"}
          </p>
          <button
            type="button"
            aria-label={row.steps.join(", then ")}
            title="See this way as a funnel"
            onClick={() => onOpen(row)}
            className="grid auto-rows-fr gap-0.5 text-left transition-opacity hover:opacity-85"
            style={{ gridTemplateColumns: `repeat(${columns}, 1fr)` }}
          >
            {row.steps.map((step, i) => (
              <span
                key={i}
                data-common={step === common}
                className={cn(
                  "flex min-h-9 min-w-0 items-center overflow-hidden bg-[hsl(var(--tone-3))] font-semibold leading-[1.15] text-[hsl(var(--on-tone-3))] data-[common=true]:bg-hot data-[common=true]:text-on-hot max-desk:h-(--low)",
                  small ? "px-1.5 text-[11.5px]" : "px-3.5 text-sm",
                )}
              >
                <span className="line-clamp-2 min-w-0 wrap-break-word">
                  <Name of={step} />
                </span>
              </span>
            ))}
          </button>
        </li>
      ))}
    </ol>
  );
}

const px = (sizes: Record<string, number>) =>
  Object.fromEntries(
    Object.entries(sizes).map(([name, size]) => [name, `${size}px`]),
  ) as CSSProperties;
