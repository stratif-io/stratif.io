import { useState, type KeyboardEvent } from "react";

/**
 * Which of `count` periods people read, with the pointer or with the arrows.
 * The arrows start from `shown` when the figure already gives its numbers, or
 * else from the side that they leave. Enter takes the one that is read.
 */
export function useReading(
  count: number,
  { shown, onTake }: { shown?: number; onTake?: (at: number) => void } = {},
) {
  const [at, setAt] = useState<number | null>(null);
  const last = count - 1;
  const read = at === null || last < 0 ? null : Math.min(at, last);

  const onKeyDown = (event: KeyboardEvent) => {
    // What is inside the figure has its own use for this key.
    const isHere = event.target === event.currentTarget;
    if (event.key === "Enter" && isHere && read !== null) return onTake?.(read);
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const from = read ?? shown ?? (step > 0 ? -1 : count);
    setAt(Math.max(0, from + step));
  };
  return {
    read,
    setRead: setAt,
    /** For the element that takes the focus. */
    keys: { tabIndex: 0, onKeyDown, onBlur: () => setAt(null) },
  };
}
