import type { Point } from "./geometry";

/**
 * The way of a thread from hole to hole, as pure functions. It leaves each one and comes to the
 * next one flat, as cloth holds it, and goes straight down when they are one under the other.
 */

const tenth = (value: number) => Math.round(value * 10) / 10;
const LOOSE = 0.95; // how far a stitch goes on before it turns

export function seamPath(points: Point[]): string {
  return points
    .map(([x, y], i) => {
      if (i === 0) return `M${tenth(x)} ${tenth(y)}`;
      const [fromX, fromY] = points[i - 1];
      const way = Math.sign(x - fromX);
      if (!way) return `L${tenth(x)} ${tenth(y)}`;
      const turn = way * LOOSE * Math.max(14, Math.abs(x - fromX));
      return `C${tenth(fromX + turn)} ${tenth(fromY)} ${tenth(x - turn)} ${tenth(y)} ${tenth(x)} ${tenth(y)}`;
    })
    .join("");
}
