import { useEffect, useState } from "react";
import { cn } from "../../lib/utils";

export interface ComputingProps {
  /** How many answers were asked for, and how many are there. */
  asked: number;
  answered: number;
  /** How many are being computed now, and what they are about: "Visits". */
  running: number;
  names: string[];
  /** When it began, in milliseconds. */
  since: number;
}

const SECOND = 1000;
const LOOKS = {
  there: "bg-data",
  now: "animate-breathe bg-data opacity-40",
  later: "scale-75 bg-mark opacity-50",
};

/** What goes on between a question and its answers. Each one of them has a bead. */
export function Computing({
  asked,
  answered,
  running,
  names,
  since,
}: ComputingProps) {
  const seconds = useSeconds(since);
  if (!asked) return null;
  const stateOf = (i: number) =>
    i < answered ? "there" : i < answered + running ? "now" : "later";
  const share = `${answered} of ${asked} answers`;
  const what = names.length > 0 && `. Computing ${names.join(", ")}`;
  return (
    <div className="flex items-center gap-x-3 gap-y-1.5 max-tablet:flex-wrap">
      <span
        role="progressbar"
        aria-label="Answers"
        aria-valuemin={0}
        aria-valuemax={asked}
        aria-valuenow={answered}
        aria-valuetext={share}
        className="flex shrink-0 flex-wrap gap-1"
      >
        {Array.from({ length: asked }, (_, i) => (
          <i
            key={i}
            data-state={stateOf(i)}
            className={cn(
              "size-2 rounded-full transition-[background-color,opacity,scale] duration-300",
              LOOKS[stateOf(i)],
            )}
          />
        ))}
      </span>
      <span className="min-w-0 truncate tabular-nums">
        {asked === 1
          ? ["Computing", ...names, seconds > 0 && `for ${seconds} s`]
              .filter(Boolean)
              .join(" ")
          : [share, seconds > 0 && ` in ${seconds} s`, what]}
      </span>
    </div>
  );
}

/** How many went by. */
function useSeconds(since: number) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), SECOND);
    return () => clearInterval(timer);
  }, []);
  return Math.max(0, Math.floor((now - since) / SECOND));
}
