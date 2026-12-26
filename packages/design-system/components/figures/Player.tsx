import type { CSSProperties } from "react";
import { Pause, Play } from "lucide-react";
import type { usePlayer } from "../../lib/use-player";
import { cn } from "../../lib/utils";

interface PlayerProps extends ReturnType<typeof usePlayer> {
  days: string[];
  /** How many came on each day. */
  visits: number[];
  /** The room on the left, for the button. */
  gutter: number;
  className?: string;
}

/** The days, with how many came on each of them, and where we are. */
export function Player({
  day,
  isPlaying,
  toggle,
  choose,
  days,
  visits,
  gutter,
  className,
}: PlayerProps) {
  const most = Math.max(1, ...visits);
  const each = 100 / days.length;
  const gap = Math.min(0.2, days.length / 450);
  const Icon = isPlaying ? Pause : Play;
  return (
    <div className={cn("flex", className)}>
      <div style={{ width: gutter }}>
        <button
          type="button"
          onClick={toggle}
          aria-label={isPlaying ? "Pause" : "Play the days"}
          className="grid size-10 place-items-center rounded-full bg-foreground text-background transition-transform active:scale-95"
        >
          <Icon
            size={16}
            fill="currentColor"
            strokeWidth={1.5}
            className={isPlaying ? undefined : "translate-x-px"}
          />
        </button>
      </div>
      <div className="min-w-0 flex-1">
        <div className="relative h-10 rounded-sm has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring">
          <svg
            aria-hidden="true"
            preserveAspectRatio="none"
            viewBox={`0 0 ${days.length} 1`}
            className="absolute inset-0 h-full w-full"
          >
            {visits.map((visit, i) => (
              <rect
                key={i}
                x={i + gap / 2}
                width={1 - gap}
                y={1 - Math.max(0.04, visit / most)}
                height={1}
                className={i <= day ? "fill-data" : "fill-border"}
              />
            ))}
          </svg>
          <span
            aria-hidden="true"
            className="absolute -inset-y-1 w-0.5 -translate-x-1/2 rounded-full bg-foreground"
            style={{ left: `${(day + 0.5) * each}%` }}
          />
          <input
            type="range"
            aria-label="Day"
            aria-valuetext={days[day]}
            min={0}
            max={days.length - 1}
            value={day}
            onChange={({ target }) => choose(Number(target.value))}
            // The thumb is as wide as a day: the day under the pointer is the one that is chosen.
            style={{ "--day": `${each}%` } as CSSProperties}
            className="absolute inset-0 m-0 h-full w-full cursor-ew-resize appearance-none opacity-0 [&::-moz-range-thumb]:h-full [&::-moz-range-thumb]:w-(--day) [&::-webkit-slider-runnable-track]:h-full [&::-webkit-slider-thumb]:h-full [&::-webkit-slider-thumb]:w-(--day) [&::-webkit-slider-thumb]:appearance-none"
          />
        </div>
        <p className="mt-1 flex justify-between text-xs font-medium text-faint">
          <span>{days[0]}</span>
          {days.length > 1 && <span>{days[days.length - 1]}</span>}
        </p>
      </div>
    </div>
  );
}
