import { useLayoutEffect, useRef, useState } from "react";

const LENGTH = 620;

/** For people who asked for less motion. */
export const staysStill = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export interface Tween {
  /**
   * What the numbers answer. They move when it changes, and only then: a
   * window of another size has its own numbers at once.
   */
  of?: string;
  /** Whose numbers each row has, when it can go to another place. */
  names?: string[];
  /** Where a row that was not there comes from. Without it, it is there at once. */
  start?: (row: number[]) => number[];
}

interface Rows {
  rows: number[][];
  names?: string[];
}

const itself = (row: number[]) => row;

/**
 * The numbers to draw now: they go from the last answer to this one, so that a
 * figure changes instead of being replaced.
 */
export function useTween(
  target: number[][],
  { of = JSON.stringify(target), names, start = itself }: Tween = {},
): number[][] {
  const [{ from, way }, setMove] = useState<{ from: Rows; way: number }>({
    from: { rows: [] },
    way: 1,
  });

  const rows = target.map((row, i) => {
    if (way === 1) return row;
    const at = names && from.names ? from.names.indexOf(names[i]) : i;
    const old = from.rows[at];
    const first = old?.length === row.length ? old : start(row);
    return row.map((to, j) => first[j] + (to - first[j]) * way);
  });

  // This first effect reads what is on the screen, before the next one writes it.
  const screen = useRef({ of, names, rows });
  useLayoutEffect(() => {
    const from = screen.current;
    if (from.of === of) return;
    if (staysStill()) return setMove({ from, way: 1 });
    const begin = performance.now();
    let frame = 0;
    const step = () => {
      const time = Math.min(1, (performance.now() - begin) / LENGTH);
      setMove({ from, way: 1 - (1 - time) ** 4 });
      if (time < 1) frame = requestAnimationFrame(step);
    };
    step();
    return () => cancelAnimationFrame(frame);
  }, [of]);
  useLayoutEffect(() => {
    screen.current = { of, names, rows };
  });

  return rows;
}
