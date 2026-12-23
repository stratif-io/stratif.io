import { useEffect, useRef, useState } from "react";

const LENGTH = 620;
const sameShape = (a: number[][], b: number[][]) =>
  a.length === b.length && a.every((row, i) => row.length === b[i].length);
const stayStill = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * The numbers to draw now: when `target` changes and keeps its shape, they go
 * from the old ones to the new ones, so that the figure changes instead of
 * being replaced.
 */
export function useTween(target: number[][]): number[][] {
  const key = JSON.stringify(target);
  const [drawn, setDrawn] = useState({ key, values: target });
  const current = useRef(target);

  const moves = sameShape(current.current, target) && !stayStill();
  useEffect(() => {
    const from = current.current;
    const to = JSON.parse(key) as number[][];
    if (!sameShape(from, to) || stayStill()) {
      current.current = to;
      return setDrawn({ key, values: to });
    }
    const begin = performance.now();
    let frame = 0;
    const step = () => {
      const time = Math.min(1, (performance.now() - begin) / LENGTH);
      const eased = 1 - (1 - time) ** 4;
      const values = to.map((row, i) =>
        row.map((v, j) => from[i][j] + (v - from[i][j]) * eased),
      );
      current.current = values;
      setDrawn({ key, values });
      if (time < 1) frame = requestAnimationFrame(step);
    };
    step();
    return () => cancelAnimationFrame(frame);
  }, [key]);

  return drawn.key === key || moves ? drawn.values : target;
}
