/** Which rows have rings, and how big these are: no DOM, no React. */

const FIRST = 3; // rows that have a place, however small they are
const SMALL = 0.01;

/**
 * The rows that have a place among a few, the biggest first, and the others,
 * who share the last one. `marked` is what people have to see: it always has a
 * place.
 */
export function seatsFor<Row extends { name: string; total: number }>(
  rows: Row[],
  places: number,
  marked?: string,
): [shown: Row[], others: Row[]] {
  const all = rows.reduce((sum, { total }) => sum + total, 0);
  const big = rows.filter(
    ({ total }, i) => i < FIRST || total >= SMALL * all,
  ).length;
  let count = Math.min(big, places - 1);
  if (rows.length - count === 1) count++; // one alone needs no "others"

  const shown = rows.slice(0, count);
  const others = rows.slice(count);
  const at = others.findIndex(({ name }) => name === marked);
  if (at >= 0) [shown[count - 1], others[at]] = [others[at], shown[count - 1]];
  return [shown, others];
}

const TINY = { 1: 0.5, 2: 1.6 }; // the least that an eye can see
const ONE = 11; // one person is no big ring
const LEAST = 9; // the biggest ring, when there is almost no room
const SPREAD = 24;

/**
 * The radius of a number, and the height of each row: as big as `widest`
 * allows, or as the `room` for all the rows does. The surface of a ring is its
 * number: four times as many people make a ring that is twice as wide. With a
 * `power` of 1, the width is: that is for a ribbon.
 */
export function ringsIn({
  rows,
  power = 2,
  room,
  widest,
  least,
  pad,
}: {
  rows: number[][];
  power?: 1 | 2;
  /** Nothing when the page can grow. */
  room?: number;
  widest: number;
  /** The height of a row where the rings are small. */
  least: number;
  pad: number;
}) {
  const root = (value: number) => value ** (1 / power);
  const peaks = rows.map((values) => root(Math.max(0, ...values)));
  const peak = Math.max(0, ...peaks) || 1;
  const heightsAt = (scale: number) =>
    peaks.map((one) => Math.max(least, 2 * scale * one + pad));
  const left = (scale: number) =>
    (room ?? 0) - heightsAt(scale).reduce((sum, height) => sum + height, 0);

  const isCount = rows.flat().every(Number.isInteger);
  let scale = Math.min(isCount ? ONE : Infinity, widest / 2 / peak);
  if (room !== undefined && left(scale) < 0) {
    // Taller rings make taller rows: halve the doubt until they fit.
    let [low, high] = [LEAST / peak, scale];
    for (let turn = 0; turn < 20; turn++) {
      const middle = (low + high) / 2;
      if (left(middle) < 0) high = middle;
      else low = middle;
    }
    scale = low;
  }
  const spare = Math.max(0, Math.min(SPREAD, left(scale) / rows.length));
  return {
    scale,
    radius: (value: number) =>
      value > 0 ? Math.max(TINY[power], scale * root(value)) : 0,
    heights: heightsAt(scale).map((height) => height + spare),
  };
}

/** The last of 1, 2, 5, 10, 20, 50… before a number. */
export function roundUnder(value: number): number {
  const power = 10 ** Math.floor(Math.log10(value));
  return power * ([5, 2].find((step) => step * power <= value) ?? 1);
}
