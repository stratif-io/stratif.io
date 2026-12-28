/** The shapes of the figures, as pure functions: no DOM, no React. */

export type Point = [x: number, y: number];
export type Segment = [from: Point, a: Point, b: Point, to: Point];

/**
 * Smooth curves through every point that never go above or below the numbers
 * they join (monotone cubic interpolation, Steffen 1990).
 */
export function smooth(points: Point[]): Segment[] {
  const last = points.length - 1;
  if (last < 1) return [];
  const slope = (i: number) =>
    (points[i + 1][1] - points[i][1]) / (points[i + 1][0] - points[i][0]);

  const tangents: number[] = [];
  for (let i = 1; i < last; i++) {
    const before = slope(i - 1);
    const after = slope(i);
    const left = points[i][0] - points[i - 1][0];
    const right = points[i + 1][0] - points[i][0];
    const middle = (before * right + after * left) / (left + right);
    tangents[i] =
      (Math.sign(before) + Math.sign(after)) *
        Math.min(Math.abs(before), Math.abs(after), Math.abs(middle) / 2) || 0;
  }
  tangents[0] = last > 1 ? (3 * slope(0) - tangents[1]) / 2 : slope(0);
  tangents[last] =
    last > 1 ? (3 * slope(last - 1) - tangents[last - 1]) / 2 : slope(0);

  return points.slice(1).map((to, i) => {
    const from = points[i];
    const third = (to[0] - from[0]) / 3;
    return [
      from,
      [from[0] + third, from[1] + third * tangents[i]],
      [to[0] - third, to[1] - third * tangents[i + 1]],
      to,
    ];
  });
}

const tenth = (value: number) => Math.round(value * 10) / 10;
export const xy = ([x, y]: Point) => `${tenth(x)} ${tenth(y)}`;

export function linePath(points: Point[]): string {
  if (points.length === 0) return "";
  const curves = smooth(points).map(
    ([, a, b, to]) => `C${xy(a)} ${xy(b)} ${xy(to)}`,
  );
  return `M${xy(points[0])}${curves.join("")}`;
}

/** The surface between two curves that share their horizontal positions. */
export function bandPath(top: Point[], bottom: Point[]): string {
  if (top.length === 0) return "";
  const back = smooth(bottom)
    .reverse()
    .map(([to, b, a]) => `C${xy(a)} ${xy(b)} ${xy(to)}`);
  return `${linePath(top)}L${xy(bottom[bottom.length - 1])}${back.join("")}Z`;
}

export interface Scale {
  /** The number at the top of the figure. */
  top: number;
  /** The numbers to write along it. */
  at: number[];
}

const ALMOST = 1e-9; // what a division leaves behind
const AIR = 0.04; // above zero, when all the numbers are under it

/**
 * Round numbers up to a little above `max`, about `want` of them. They start
 * at zero, or where the numbers go under it.
 */
export function scaleFor(
  max: number,
  want = 4,
  endsOnly = false,
  min = 0,
): Scale {
  const range = max - min;
  if (range <= 0) return { top: 1, at: [0, 1] };
  const rough = range / want;
  const power = 10 ** Math.floor(Math.log10(rough));
  const whole = range >= 3; // half an event means nothing
  const step =
    [1, 2, 2.5, 5, 10]
      .map((k) => k * power)
      .find((s) => s >= rough && (!whole || Number.isInteger(s))) ??
    Math.ceil(rough);
  const low = Math.ceil(min / step - ALMOST);
  const high = Math.ceil(max / step - ALMOST);
  const round = high * step || AIR * range;
  if (endsOnly) {
    const ends = [...new Set([low, 0, high])];
    return { top: round, at: ends.map((end) => end * step) };
  }
  const top = max > 0 && round / max > 1.18 ? max * 1.05 : round;
  const count = Math.floor(top / step + ALMOST) - low + 1;
  return { top, at: Array.from({ length: count }, (_, i) => (low + i) * step) };
}

/** Places labels as near as possible to where they want to be, `gap` apart. */
export function dodge(
  wanted: number[],
  gap: number,
  low: number,
  high: number,
): number[] {
  const placed = wanted.map((y) => Math.min(high, Math.max(low, y)));
  for (let i = 1; i < placed.length; i++)
    placed[i] = Math.max(placed[i], placed[i - 1] + gap);
  let floor = high;
  for (let i = placed.length - 1; i >= 0; i--) {
    placed[i] = Math.min(placed[i], floor);
    floor = placed[i] - gap;
  }
  return placed;
}

// Steps that fall on the same day of the week, or on round numbers.
const STEPS = [1, 2, 3, 4, 5, 7, 10, 13, 14, 28, 56, 91, 182, 364];

/** Which of `count` points get a label, when each label takes `room` pixels. */
export function spacedIndexes(
  count: number,
  width: number,
  room: number,
): number[] {
  const fits = (step: number) => ((count - 1) / step) * room <= width;
  const step = STEPS.find(fits) ?? Math.max(1, count - 1);
  return Array.from(
    { length: Math.floor((count - 1) / step) + 1 },
    (_, i) => i * step,
  );
}

/** Where a figure draws: `count` points from left to right, zero to `max` upwards. */
export interface Frame {
  left: number;
  top: number;
  width: number;
  height: number;
  count: number;
  max: number;
}

export const xOf = (frame: Frame, index: number) =>
  frame.left +
  (frame.count > 1
    ? (index * frame.width) / (frame.count - 1)
    : frame.width / 2);

export const yOf = (frame: Frame, value: number) =>
  frame.top + frame.height - (value / frame.max) * frame.height;

export const baseOf = (frame: Frame) => frame.top + frame.height;

/**
 * Numbers as shares of the height. They move as shares: on their way to other
 * numbers, that have another scale, they never leave the figure.
 */
export const sharesOf = (values: number[], { max }: Frame) =>
  values.map((value) => value / max);

/**
 * What a line is drawn with, when some places have no number: it goes straight
 * over them, and stays level around those that are `known`.
 */
export function bridged(values: (number | null)[]): {
  numbers: number[];
  /** From the first number to the last one, when there is any. */
  known: [first: number, last: number] | null;
} {
  const numbers = values.map(() => 0);
  let known: [number, number] | null = null;
  values.forEach((value, i) => {
    if (value === null) return;
    const [first, last] = known ?? [i, -1];
    const from = known ? numbers[last] : value;
    for (let k = last + 1; k <= i; k++)
      numbers[k] = from + ((value - from) * (k - last)) / (i - last);
    known = [first, i];
  });
  if (known) numbers.fill(numbers[known[1]], known[1]);
  return { numbers, known };
}

/** Where shares are. */
export const pointsOf = (shares: number[], frame: Frame) =>
  shares.map((share, i): Point => [
    xOf(frame, i),
    baseOf(frame) - share * frame.height,
  ]);

/** The sides of some periods: halfway to the one before, and halfway to the next one. */
export function bandOf(frame: Frame, first: number, last: number) {
  const half = Math.max(1, frame.width / Math.max(1, frame.count - 1) / 2);
  return [xOf(frame, first) - half, xOf(frame, last) + half] as const;
}

/** The point under the pointer. */
export function indexAt(
  frame: Pick<Frame, "left" | "width" | "count">,
  x: number,
): number {
  const share = (x - frame.left) / Math.max(1, frame.width);
  const index = Math.round(share * (frame.count - 1));
  return Math.min(frame.count - 1, Math.max(0, index));
}

const HIGH = 46; // the words of a flag, above its point
const CLEAR = 12; // and above a line that climbs into them

/**
 * Where a flag planted on a line has its words, `room` pixels long: on its right,
 * unless the line climbs into them and the left is free.
 */
export function flagOn(line: Point[], at: number, room: number, frame: Frame) {
  const [x, y] = line[at];
  const above = (points: Point[]) =>
    Math.min(y - HIGH, ...points.map(([, y]) => y - CLEAR));
  const after = line.findIndex(([x2]) => x2 >= x + room);
  const before = line.filter(([x2]) => x2 <= x - room).length - 1;
  const right = above(line.slice(at, after < 0 ? undefined : after + 1));
  const left = above(line.slice(Math.max(0, before), at + 1));
  const flip = after < 0 || (before >= 0 && left > right);
  return { flip, y: Math.max(frame.top - CLEAR, flip ? left : right) };
}

const LETTER = 7; // about as wide as that
const SIDE = 45; // the numbers of a phone are over the figure, up to there

/** The one thing to look at on a curve, and where its words are. */
export function flagOf(
  points: Point[],
  { at, text }: { at: number; text: string },
  frame: Frame,
) {
  const words = flagOn(points, at, 13 + text.length * LETTER, frame);
  const [x] = points[at];
  return {
    point: points[at],
    text,
    words,
    /** On a phone, the numbers under this one would be behind the words. */
    covered:
      x < SIDE
        ? ((baseOf(frame) - words.y + 7) / frame.height) * frame.max
        : undefined,
  };
}
