/** A funnel of rings: its ways, where each ring stands, and the shapes. No DOM, no React. */

import { xy, type Point } from "./geometry";
import { linesOf, partsOf } from "./names";

export interface RingStep {
  name: string;
  /** People can go from the step before to the next one without it. */
  optional?: boolean;
}

/** How far some people go. */
export interface Going {
  /** How many did each step. */
  users: number[];
  /** How many went on from each step that people can skip, at the place of this step. */
  onward?: Record<number, number | null>;
}

/** The people who go from a step to another one. */
export interface RingWay {
  from: number;
  to: number;
  users: number;
  /** Of those who did the first of the two. */
  share: number;
}

const sum = (numbers: number[]) => numbers.reduce((all, n) => all + n, 0);
const within = (value: number, low: number, high: number) =>
  Math.max(low, Math.min(high, value));

/** The steps that everybody goes through, in their order. */
const line = (steps: RingStep[]) =>
  steps.flatMap(({ optional }, k) => (optional ? [] : k));

/** From each step to the next one. Around a step that people can skip, there are two ways. */
export function waysOf(
  steps: RingStep[],
  { users, onward = {} }: Going,
): RingWay[] {
  const way = (from: number, to: number, some: number): RingWay => ({
    from,
    to,
    users: some,
    share: users[from] ? some / users[from] : 0,
  });
  const main = line(steps);
  return main.slice(1).flatMap((to, i) => {
    const [from, between] = [main[i], main[i] + 1];
    if (between === to) return [way(from, to, users[to])];
    const through = onward[between] ?? 0;
    return [
      way(from, between, users[between]),
      way(between, to, through),
      way(from, to, users[to] - through),
    ];
  });
}

export type Direction = "across" | "down";

export interface Ring {
  x: number;
  y: number;
  radius: number;
}

/** Where the name of a ring is, around it. */
export interface RingName {
  /** Over it, then 0.25 on its right and 0.5 under it. */
  turn: number;
  /** How far it is from the ring. */
  apart: number;
  /** How wide it can be: then it goes to the line. */
  wide: number;
}

export interface RingPlan {
  direction: Direction;
  rings: Ring[];
  names: RingName[];
  /** More than the room, when people have to scroll. */
  width: number;
  height: number;
}

/** How far a part comes out of its ring: the group that is looked at. */
export const pushOf = (radius: number) => 4 + 0.075 * radius;

const SIDE = 14; // around the figure: a part can come out of the biggest ring
const [LETTER, LINE] = [10, 20]; // of a name: a letter is seldom wider
const LINES = 3; // of a name, at most
const APART = 14; // a name, from its ring
const BESIDE = 92; // a step that people can skip, from the line of the others
const RATE = 28; // from the number of a way to a name: half of it, "vs 58%", and some room

/** The fourth root of the people: the last ring can still be read, and it is smaller. */
const radiiOf = (users: number[], biggest: number, least: number) =>
  users.map((some) =>
    Math.max(least, users[0] ? biggest * (some / users[0]) ** 0.25 : 0),
  );

const wideOf = (name: string) => name.length * LETTER;
const wordsOf = (name: string) => name.split(" ").flatMap(partsOf).map(wideOf);
const tallOf = (name: string, wide: number) =>
  LINE * Math.min(LINES, linesOf(wordsOf(name), wide));

/** The two rings of the line around a step that people can skip. */
function around(rings: Ring[], main: number[], k: number) {
  const after = main.findIndex((one) => one > k);
  return [rings[main[after - 1]], rings[main[after]]];
}

const ACROSS = { least: 44, biggest: 122, name: 240 };
const GAP = { least: 64, most: 230 }; // between two rings, side by side
const WIDER = 1.75; // when there is another one under them

function across(steps: RingStep[], users: number[], room: number): RingPlan {
  const main = line(steps);
  const radii = radiiOf(
    users,
    within((0.336 * room) / main.length, ACROSS.least, ACROSS.biggest),
    ACROSS.least,
  );
  const wides = main.map((k, i) => (i && k - main[i - 1] > 1 ? WIDER : 1));
  const taken = sum(main.map((k) => 2 * radii[k]));
  const gaps = sum(wides.slice(1));
  const free = (room - 2 * SIDE - taken) / gaps;
  const gap = within(free, GAP.least, GAP.most);
  const wide = taken + gap * gaps;
  const width = Math.max(room, wide + 2 * SIDE);

  const rings: Ring[] = [];
  let x = (width - wide) / 2;
  main.forEach((k, i) => {
    if (i) x += gap * wides[i];
    rings[k] = { x: x + radii[k], y: 0, radius: radii[k] };
    x += 2 * radii[k];
  });
  const nameOf = (x: number, radius: number) =>
    Math.min(2 * radius + gap - APART, 2 * x, 2 * (width - x), ACROSS.name);

  // The names are over the rings: the tallest one says where the line is.
  const y = Math.max(
    ...main.map((k) => {
      const { x, radius } = rings[k];
      return radius + APART + tallOf(steps[k].name, nameOf(x, radius));
    }),
  );
  let height = y + Math.max(...main.map((k) => radii[k])) + SIDE;
  for (const k of main) rings[k].y = y;
  steps.forEach(({ name, optional }, k) => {
    if (!optional) return;
    const [before, after] = around(rings, main, k);
    const radius = radii[k];
    const x = (before.x + before.radius + after.x - after.radius) / 2;
    rings[k] = { x, y: y + radii[0] / 2 + BESIDE + radius, radius };
    const foot = rings[k].y + radius + APART;
    height = Math.max(height, foot + tallOf(name, nameOf(x, radius)) + SIDE);
  });
  const names = rings.map(({ x, radius }, k) => ({
    turn: steps[k].optional ? 0.5 : 0,
    apart: APART,
    wide: nameOf(x, radius),
  }));
  return { direction: "across", rings, names, width, height };
}

const DOWN = { least: 40, biggest: 86, gap: 88, apart: 20, name: [120, 260] };

function down(steps: RingStep[], users: number[], width: number): RingPlan {
  const main = line(steps);
  const radii = radiiOf(
    users,
    Math.min(DOWN.biggest, 0.235 * width),
    DOWN.least,
  );
  const skipped = steps.flatMap(({ optional }, k) => (optional ? k : []));
  const [first] = radii;
  const [least, most] = DOWN.name;
  const longest = Math.max(...main.map((k) => wideOf(steps[k].name)));
  const name = within(longest, least, most);
  const besideOf = (k: number) => 0.55 * first + BESIDE + radii[k];
  // The rings, with what is on their right, are in the middle of the page.
  const right = Math.max(
    first + DOWN.apart + name,
    ...skipped.map((k) => besideOf(k) + radii[k]),
  );
  const x = Math.max(SIDE + first, (width - right + first) / 2);

  const rings: Ring[] = [];
  let y = SIDE;
  main.forEach((k, i) => {
    const [before, skips] = [main[i - 1], k - main[i - 1] > 1];
    if (i) y += skips ? 2 * radii[before + 1] + 104 : DOWN.gap;
    rings[k] = { x, y: y + radii[k], radius: radii[k] };
    y += 2 * radii[k];
  });
  for (const k of skipped) {
    const [before, after] = around(rings, main, k);
    const middle = (before.y + before.radius + after.y - after.radius) / 2;
    const radius = radii[k];
    rings[k] = {
      x: Math.min(width - SIDE - radius, x + besideOf(k)),
      y: middle,
      radius,
    };
  }
  const names = rings.map((ring, k): RingName => {
    const { x, radius } = ring;
    if (steps[k].optional) {
      // Between the number of the way that comes there and the side of the page. It leaves the
      // middle of its ring when its longest word needs that.
      const [number] = middleOf(around(rings, main, k)[0], ring);
      const [left, right] = [x - number - RATE, width - x];
      const word = Math.max(...wordsOf(steps[k].name));
      const aside = within(word / 2 - left, 0, (right - left) / 2);
      const wide = 2 * Math.min(left + aside, right - aside);
      const turn = Math.asin(aside / (radius + APART + wide / 2));
      return { turn: turn / (2 * Math.PI), apart: APART, wide };
    }
    const { apart } = DOWN;
    return {
      turn: 0.25,
      apart,
      wide: Math.min(name, width - x - radius - apart),
    };
  });
  return { direction: "down", rings, names, width, height: y + SIDE };
}

/**
 * Side by side when there is room for every ring and for the way to the next one, else one under
 * the other. It is as people chose when they did.
 */
export function planRings(
  steps: RingStep[],
  users: number[],
  room: number,
  chosen?: Direction,
): RingPlan {
  if (chosen === "down") return down(steps, users, room);
  const plan = across(steps, users, room);
  return chosen || plan.width <= room ? plan : down(steps, users, room);
}

/**
 * The point of a name that is the nearest to its ring, and where this point is in the name: from 0,
 * its left or its top, to 1, its right or its foot. A name that goes from a side to another one
 * turns around the ring.
 */
export function nameAt(
  { x, y, radius }: Ring,
  { turn, apart }: Pick<RingName, "turn" | "apart">,
) {
  const angle = 2 * Math.PI * turn;
  const [right, up] = [Math.sin(angle), Math.cos(angle)];
  return {
    x: x + (radius + apart) * right,
    y: y - (radius + apart) * up,
    side: (1 - right) / 2,
    foot: (1 + up) / 2,
  };
}

const HOLD = 0.86; // radians: a way holds a ring up to there, on both sides
const NECK = [0.13, 0.7]; // of the smallest ring: when nobody goes there, and for each one

/** One side of a way, from a ring to the middle: it leaves along the ring. */
function sleeve(radius: number, reach: number, neck: number): Point[] {
  const wide = Math.asin(Math.min(0.97, (1.12 * neck) / radius || 0));
  const angle = Math.max(HOLD, wide);
  const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
  const [x, y] = [radius * cos, radius * sin];
  const long = reach - x;
  const pull = Math.min((0.6 * long) / sin, (0.97 * (y - neck)) / cos);
  return [
    [x, y],
    [x + pull * sin, y - pull * cos],
    [reach - 0.52 * long, neck],
    [reach, neck],
  ];
}

const far = (from: Ring, to: Ring) => Math.hypot(to.x - from.x, to.y - from.y);
const angleOf = (from: Ring, to: Ring) =>
  Math.atan2(to.y - from.y, to.x - from.x);

/** From the middle of a ring to the middle of the way to another one. */
const reachOf = (from: Ring, to: Ring) =>
  (far(from, to) + from.radius - to.radius) / 2;

/** A way holds both rings. Its neck is as wide as many people go there. */
export function wayPath(from: Ring, to: Ring, share: number): string {
  const [least, each] = NECK;
  const neck = Math.min(from.radius, to.radius) * (least + each * share);
  const long = far(from, to);
  const end = sleeve(to.radius, reachOf(to, from), neck)
    .slice(0, -1)
    .map(([x, y]): Point => [long - x, y]);
  const side = [
    ...sleeve(from.radius, reachOf(from, to), neck),
    ...end.reverse(),
  ];
  const angle = angleOf(from, to);
  const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
  /** The same side, over the way or under it. */
  const at = (way: 1 | -1) =>
    side.map(([x, y]) =>
      xy([from.x + x * cos - way * y * sin, from.y + x * sin + way * y * cos]),
    );
  const curve = ([first, ...next]: string[]) =>
    `${first}C${next.slice(0, 3).join(" ")}C${next.slice(3).join(" ")}`;
  return `M${curve(at(-1))}L${curve(at(1).reverse())}Z`;
}

/** Halfway between two rings: where the number of a way is. */
export function middleOf(from: Ring, to: Ring): Point {
  const [reach, angle] = [reachOf(from, to), angleOf(from, to)];
  return [
    Math.round(from.x + reach * Math.cos(angle)),
    Math.round(from.y + reach * Math.sin(angle)),
  ];
}

export const HOLE = 0.69; // of the radius

/** A part of a ring, from a share of it to another one. It turns from the top, like a clock. */
export function partPath(
  { x, y, radius }: Ring,
  start: number,
  end: number,
): string {
  const at = (turn: number, far: number) =>
    xy([
      x + far * Math.sin(2 * Math.PI * turn),
      y - far * Math.cos(2 * Math.PI * turn),
    ]);
  /** In thirds of a circle, at most: near half of it, the ends are not exact enough. */
  const arc = (from: number, to: number, far: number) => {
    const many = Math.ceil(3 * Math.abs(to - from));
    return Array.from({ length: many }, (_, i) => {
      const stop = from + ((i + 1) * (to - from)) / many;
      return `A${xy([far, far])} 0 0 ${+(to > from)} ${at(stop, far)}`;
    }).join("");
  };
  const hole = HOLE * radius;
  const isWhole = end - start > 0.9999;
  return [
    `M${at(start, radius)}${arc(start, end, radius)}`,
    `${isWhole ? "ZM" : "L"}${at(end, hole)}${arc(end, start, hole)}Z`,
  ].join("");
}
