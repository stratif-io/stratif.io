import { xy, type Point } from "./geometry";

/** The shapes of a clock of 24 hours: noon is at the top, and midnight at the bottom. */

const TURN = 2 * Math.PI;
const inHours = (length: number, radius: number) =>
  (24 * length) / (radius * TURN);

/** The place of an hour, this far from the middle of a square. */
export function pointOf(hour: number, radius: number, middle: number): Point {
  const angle = ((hour - 12) / 24) * TURN;
  return [middle + radius * Math.sin(angle), middle - radius * Math.cos(angle)];
}

/** The hour that a point is on, from 0 to 23. */
export function hourAt([x, y]: Point, middle: number): number {
  const turns = Math.atan2(x - middle, middle - y) / TURN;
  return Math.floor(24 * turns + 36) % 24;
}

/** How far a petal goes. The number is its surface: twice as long would look like four times. */
export const reachOf = (share: number, inner: number, outer: number) =>
  Math.sqrt(inner ** 2 + (outer ** 2 - inner ** 2) * share);

/** A part of a circle, from an hour to a later one. */
export function arcPath(
  [from, to]: [number, number],
  radius: number,
  middle: number,
): string {
  const [start, end] = [from, to].map((hour) =>
    xy(pointOf(hour, radius, middle)),
  );
  const r = radius.toFixed(1);
  return `M${start}A${r} ${r} 0 ${to - from > 12 ? 1 : 0} 1 ${end}`;
}

/** An hour, from the white middle to its end. It is a little apart from its neighbours. */
export function petalPath(
  hour: number,
  inner: number,
  outer: number,
  middle: number,
  gap: number,
): string {
  if (outer - inner < 0.5) return "";
  const at = (hours: number, radius: number) =>
    xy(pointOf(hour + hours, radius, middle));
  const [start, end] = [inner, outer].map((radius) => inHours(gap / 2, radius));
  const corner = Math.min(5, (outer - inner) / 2, outer * 0.09);
  const [side, turn] = [outer - corner, end + inHours(corner, outer)];
  const [r, back] = [outer, inner].map((radius) => radius.toFixed(1));
  return [
    `M${at(start, inner)}L${at(end, side)}`,
    `Q${at(end, outer)} ${at(turn, outer)}`,
    `A${r} ${r} 0 0 1 ${at(1 - turn, outer)}`,
    `Q${at(1 - end, outer)} ${at(1 - end, side)}`,
    `L${at(1 - start, inner)}A${back} ${back} 0 0 0 ${at(start, inner)}Z`,
  ].join("");
}
