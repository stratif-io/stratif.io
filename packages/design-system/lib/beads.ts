/** A hundred people, one bead each: how many each pack has, and where they are. */

const HUNDRED = 100;

const sum = (numbers: number[]) => numbers.reduce((all, n) => all + n, 0);
const byKind = (packs: number[][]) =>
  packs[0]?.map((_, kind) => sum(packs.map((pack) => pack[kind]))) ?? [];

/** Whole beads, one after the other, to the one that is owed the most. */
function give(beads: number, owed: number[]) {
  const [given, left] = [owed.map(() => 0), [...owed]];
  for (let n = 0; n < beads; n++) {
    const next = left.indexOf(Math.max(...left));
    given[next]++;
    left[next]--;
  }
  return { given, left };
}

/**
 * How many beads each pack has, for its people of each kind. The same people have
 * the same beads, however they are put together, and nobody has none. With fewer
 * than a hundred people, a bead is one of them.
 */
export function deal(packs: number[][]): number[][] {
  const kinds = byKind(packs);
  const all = sum(kinds);
  const share = (count: number) => (count * Math.min(HUNDRED, all)) / all;
  const beads = give(Math.min(HUNDRED, all), kinds.map(share)).given;

  const dealt = packs.map((pack) => pack.map(() => 0));
  const owed = packs.map(() => 0);
  // The rarest kind first: the last one makes up for what the others have rounded.
  const order = kinds.map((_, kind) => kind);
  order.sort((a, b) => kinds[a] - kinds[b]);
  for (const kind of order) {
    const { given, left } = give(
      beads[kind],
      packs.map((pack, i) =>
        pack[kind] ? owed[i] + share(pack[kind]) : -Infinity,
      ),
    );
    packs.forEach((pack, i) => {
      if (pack[kind]) [dealt[i][kind], owed[i]] = [given[i], left[i]];
    });
  }
  return dealt;
}

const MOST = 12; // packs, with the one of the others
const FIRST = 3; // that have a place, however small they are
const FEW = 2.5; // beads: one or two of them are no pack

/**
 * The packs that can be seen, the biggest first, and how many people of each kind
 * are left, with those who had no pack.
 */
export function gather<Pack extends { counts: number[] }>(
  packs: Pack[],
  rest?: number[],
): { shown: Pack[]; others: number[] } {
  const none = packs[0]?.counts.map(() => 0) ?? [];
  const all = sum([...packs.flatMap(({ counts }) => counts), ...(rest ?? [])]);
  const few = (FEW * all) / Math.min(HUNDRED, all);
  const big = packs.filter(
    ({ counts }, i) => i < FIRST || sum(counts) >= few,
  ).length;
  let count = Math.min(big, MOST - 1);
  if (!rest && packs.length - count === 1) count++; // one alone needs no "others"
  const left = packs.slice(count).map(({ counts }) => counts);
  return {
    shown: packs.slice(0, count),
    others: byKind([none, ...left, rest ?? none]),
  };
}

export interface Bead {
  /** The same one in every question about the same people. */
  id: string;
  kind: number;
  /** Which pack it is in. */
  pack: number;
  x: number;
  y: number;
}

export interface PackPlace {
  /** Its centre. */
  x: number;
  y: number;
  /** The room of its beads, and of its name under them, on whole pixels. */
  left: number;
  top: number;
  wide: number;
  foot: number;
}

interface Standing {
  counts: number[];
  name: string;
  /** Next to its name. */
  icon?: unknown;
}

const NARROW = 640;
const TURN = Math.PI * (3 - Math.sqrt(5)); // from a seed of a sunflower to the next one
const GAP = 2.4; // between two beads
const NEAR = 1.66; // how far the nearest seeds are, for a sunflower of size 1
const stepOf = (radius: number) => (2 * radius + GAP) / NEAR;
const reachOf = (counts: number[], radius: number) =>
  stepOf(radius) * Math.sqrt(sum(counts)) + radius;

// On a phone, the beads are as big as they can be for a single line.
const SMALL = [6.2, 5.8, 5.4, 5];
const LETTER = 8; // the width of one in a short name, at most
const [ICON, SPACE] = [22, 4];
const SPILL = 8; // a name can be a bit wider than its pack
const LINES = 3; // of a name, at most
const [NUMBER, LINE, UNDER] = [39, 18, 22]; // heights: a line of the name is between the others

/** How wide each word of a name is, the first one with its icon. */
const wordsOf = ({ name, icon }: Standing) =>
  name
    .split(" ")
    .map((word, i) => word.length * LETTER + (icon && !i ? ICON : 0));

/** How many lines a name takes. */
function linesOf(pack: Standing, wide: number) {
  let [lines, taken] = [1, 0];
  for (const word of wordsOf(pack)) {
    if (taken && taken + SPACE + word > wide) [lines, taken] = [lines + 1, 0];
    taken += word + (taken && SPACE);
  }
  return Math.min(LINES, lines);
}

/** Every pack is a sunflower, with its last kind in the middle. They stand in lines. */
export function layOut(packs: Standing[], width: number) {
  const isNarrow = width < NARROW;
  const [least, most, apart] = isNarrow ? [80, 112, 8] : [112, 112, 30];
  const wideOf = (pack: Standing, radius: number) => {
    const name = Math.min(most, Math.max(least, ...wordsOf(pack)));
    return Math.ceil(Math.max(name, 2 * reachOf(pack.counts, radius)));
  };
  const isLine = (radius: number) =>
    sum(packs.map((pack) => wideOf(pack, radius) + apart)) <= width + apart;
  const radius = isNarrow
    ? (SMALL.find(isLine) ?? SMALL[0])
    : Math.min(11, Math.max(8, width / 104));
  const step = stepOf(radius);

  const lines: { i: number; radius: number; wide: number }[][] = [[]];
  let taken = 0;
  packs.forEach((pack, i) => {
    const wide = wideOf(pack, radius);
    if (taken + wide > width) {
      lines.push([]);
      taken = 0;
    }
    lines[lines.length - 1].push({
      i,
      radius: reachOf(pack.counts, radius),
      wide,
    });
    taken += wide + apart;
  });

  const places: PackPlace[] = [];
  let top = 0;
  for (const line of lines) {
    const tall = Math.max(0, ...line.map((pack) => pack.radius));
    const names = line.map(({ i, wide }) => linesOf(packs[i], wide + SPILL));
    // A line alone takes the whole width. Several of them start together.
    const free = width - sum(line.map(({ wide }) => wide));
    const gap = lines.length === 1 ? free / line.length : apart;
    let left = lines.length === 1 ? gap / 2 : 0;
    for (const { i, wide, radius } of line) {
      const [x, y] = [left + wide / 2, top + tall];
      places[i] = {
        ...{ x, y, wide },
        left: Math.round(left),
        top: Math.floor(y - radius),
        foot: Math.round(y + tall),
      };
      left += wide + gap;
    }
    top += 2 * tall + NUMBER + LINE * Math.max(0, ...names) + UNDER;
  }

  const dealt = packs[0]?.counts.map(() => 0) ?? [];
  const beads = packs.flatMap(({ counts }, i) => {
    let seed = 0;
    return counts
      .map((count, kind) => ({ count, kind }))
      .reverse()
      .flatMap(({ count, kind }) =>
        Array.from({ length: count }, (): Bead => {
          const [far, angle] = [step * Math.sqrt(seed + 0.5), seed * TURN];
          seed++;
          return {
            id: `${kind}-${dealt[kind]++}`,
            kind,
            pack: i,
            x: places[i].x + far * Math.cos(angle),
            y: places[i].y + far * Math.sin(angle),
          };
        }),
      );
  });
  beads.sort((a, b) => a.kind - b.kind || numberOf(a) - numberOf(b));
  return { beads, packs: places, radius, height: top };
}

const numberOf = ({ id }: Bead) => Number(id.split("-")[1]);
