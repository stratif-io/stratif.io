/** A crowd of people, one dot each: where each of them is on a day. */

export interface CrowdPerson {
  id: string;
  /** The days on which they came, in order, counted from the first one. */
  days: readonly number[];
}

/** Those who came on this day, those who came before, and those who are away for too long. */
export interface CrowdCount {
  here: number;
  away: number;
  gone: number;
}

export interface CrowdRead {
  /** For each person: which stage they are at, or -1 when they have not come yet. */
  stages: Int8Array;
  /** On how many days they came, and since how many days they are away. */
  times: Uint16Array;
  away: Uint16Array;
  isGone: Uint8Array;
  /** For each stage. */
  counts: CrowdCount[];
}

/** How many of these days are over at the end of `day`. */
function upTo(days: readonly number[], day: number) {
  let [low, high] = [0, days.length];
  while (low < high) {
    const middle = (low + high) >> 1;
    if (days[middle] <= day) low = middle + 1;
    else high = middle;
  }
  return low;
}

/**
 * What everybody has done by the end of a day. A stage starts with a number of
 * days: `[1, 2, 7]`. People are gone when they have not come for `window` days.
 */
export function readCrowd(
  people: readonly CrowdPerson[],
  stages: readonly number[],
  window: number,
  day: number,
): CrowdRead {
  const size = people.length;
  const read: CrowdRead = {
    stages: new Int8Array(size).fill(-1),
    times: new Uint16Array(size),
    away: new Uint16Array(size),
    isGone: new Uint8Array(size),
    counts: stages.map(() => ({ here: 0, away: 0, gone: 0 })),
  };
  people.forEach(({ days }, i) => {
    const times = upTo(days, day);
    if (!times) return;
    const stage = stages.filter((least) => times >= least).length - 1;
    const away = day - days[times - 1];
    const seen = away === 0 ? "here" : away < window ? "away" : "gone";
    read.stages[i] = stage;
    read.times[i] = times;
    read.away[i] = away;
    read.isGone[i] = Number(seen === "gone");
    read.counts[stage][seen]++;
  });
  return read;
}

/** How many of them came on each day. */
export function visitsOf(people: readonly CrowdPerson[], length: number) {
  const visits = new Array<number>(length).fill(0);
  for (const { days } of people) for (const day of days) visits[day]++;
  return visits;
}

interface Zone {
  top: number;
  bottom: number;
}

export interface CrowdLayout {
  left: number;
  right: number;
  /** From top to bottom: those who came on this day, those who are away, those who are gone. */
  band: Zone;
  away: Zone;
  pile: Zone;
  height: number;
  radius: number;
}

const HEAD = 62; // the name of each stage, and how many people it has
const BAND = 62;
const AWAY = 172;
const COUNT = 26; // how many are gone, above them
const PILE = 104;
const PAD = 8; // on each side of a stage

/** The room of each part of the figure. When nobody can be gone, it has no place for them. */
export function layOut({
  width,
  gutter,
  size,
  hasGone,
}: {
  width: number;
  gutter: number;
  size: number;
  hasGone: boolean;
}): CrowdLayout {
  const band = { top: HEAD, bottom: HEAD + BAND };
  const away = { top: band.bottom, bottom: band.bottom + AWAY };
  const pile = {
    top: away.bottom + (hasGone ? COUNT : 0),
    bottom: away.bottom + (hasGone ? COUNT + PILE : 0),
  };
  const usual = Math.max(2.6, Math.min(8, 95 / Math.sqrt(Math.max(1, size))));
  return {
    left: gutter,
    right: width,
    band,
    away,
    pile,
    height: pile.bottom,
    radius: width < 600 ? Math.max(1.9, usual * 0.72) : usual,
  };
}

/** Always the same number for the same person, between 0 and 1. */
export function luckOf(seed: number) {
  const far = Math.sin(seed * 12.9898 + 4.1414) * 43758.5453;
  return far - Math.floor(far);
}

export interface CrowdPlaces {
  x: Float32Array;
  y: Float32Array;
  radius: Float32Array;
}

/** Further to the right: they came more often. Lower: they have been away for longer. */
export function placesOf(
  { stages: stageOf, times, away, isGone, counts }: CrowdRead,
  {
    stages,
    window,
    length,
    ...layout
  }: CrowdLayout & {
    stages: readonly number[];
    window: number;
    /** How many days the period has. */
    length: number;
  },
): CrowdPlaces {
  const size = stageOf.length;
  const places: CrowdPlaces = {
    x: new Float32Array(size),
    y: new Float32Array(size),
    radius: new Float32Array(size),
  };
  const { left, right, band, pile } = layout;
  const wide = (right - left) / stages.length;
  const room = wide - 2 * PAD;
  const most = Math.max(1, ...counts.map(({ gone }) => gone));
  const tall = pile.bottom - pile.top;
  const cell = Math.min(
    2 * layout.radius + 1.2,
    0.96 * Math.sqrt((room * tall) / most),
  );
  const perRow = Math.max(1, Math.floor(room / cell));

  // Those who left first are at the bottom of the pile.
  const lost = Array.from(stageOf.keys()).filter((i) => isGone[i]);
  lost.sort((a, b) => away[b] - away[a] || a - b);
  const piled = stages.map(() => 0);
  for (const i of lost) {
    const slot = piled[stageOf[i]]++;
    places.x[i] =
      left + stageOf[i] * wide + PAD + cell * ((slot % perRow) + 0.5);
    places.y[i] = pile.bottom - cell * (Math.floor(slot / perRow) + 0.5);
    places.radius[i] = Math.max(0.8, Math.min(layout.radius, cell / 2 - 0.4));
  }

  const longest = Math.max(1, Math.min(window, length) - 1);
  const edge = layout.radius + 2;
  for (let i = 0; i < size; i++) {
    const stage = stageOf[i];
    if (stage < 0 || isGone[i]) continue;
    const from = stages[stage];
    const to = stages[stage + 1] ?? Math.min(2 * from, length) + 1;
    const done = Math.min(1, (times[i] - from + luckOf(i)) / (to - from));
    places.x[i] = left + stage * wide + PAD + edge + done * (room - 2 * edge);
    const [zone, low] = away[i]
      ? [layout.away, (away[i] - 1 + luckOf(i + 0.4)) / longest]
      : [band, luckOf(i + 0.4)];
    places.y[i] = zone.top + edge + low * (zone.bottom - zone.top - 2 * edge);
    places.radius[i] = layout.radius;
  }
  return places;
}
