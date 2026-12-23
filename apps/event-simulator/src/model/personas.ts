import { MONTH } from "./audience";
import { ACTIVE, type People } from "./people";

/** What people have become, as an analyst would say from their data only. */
export const PERSONAS = [
  "new",
  "regular",
  "addict",
  "whale",
  "asleep",
  "passer-by",
  "churned",
] as const;
export type Persona = (typeof PERSONAS)[number];

const WEEK = 7;
/** Addicts come five days out of seven, over four weeks at most. */
const ADDICT = { share: 0.7, over: 28, after: 13 };
/** Whales are the few who reach the last step the most. */
const WHALES = 0.03;

export interface Lives {
  /** Days since the last visit, day after day, person after person. */
  since: Uint8Array;
  /** Active days so far. */
  active: Uint16Array;
}

export function readLives({ size, days, joined, status }: People): Lives {
  const since = new Uint8Array(size * days);
  const active = new Uint16Array(size * days);
  for (let i = 0; i < size; i++) {
    let last = 0;
    let count = 0;
    for (let cell = i * days + joined[i]; cell < (i + 1) * days; cell++) {
      if (status[cell] === ACTIVE) {
        last = 0;
        count++;
      } else if (last < 255) last++;
      since[cell] = last;
      active[cell] = count;
    }
  }
  return { since, active };
}

/** Only for a day when the person has come at least once. */
export function personaOf(
  { days, joined }: People,
  { since, active }: Lives,
  whaleFrom: Uint16Array | null,
  i: number,
  day: number,
): Persona {
  const cell = i * days + day;
  const age = day - joined[i];
  if (since[cell] >= MONTH) return active[cell] === 1 ? "passer-by" : "churned";
  if (whaleFrom && whaleFrom[i] <= day) return "whale";
  if (since[cell] >= WEEK) return "asleep";
  if (age < WEEK) return "new";
  const earlier = age >= ADDICT.over ? active[cell - ADDICT.over] : 0;
  const share = (active[cell] - earlier) / Math.min(ADDICT.over, age + 1);
  return age >= ADDICT.after && share >= ADDICT.share ? "addict" : "regular";
}

/** From the days when each person has reached the last step, in order. */
export function findWhales(reached: number[][], days: number) {
  const most = reached.map(({ length }) => length).sort((a, b) => b - a);
  const rank = Math.max(1, Math.round(reached.length * WHALES));
  // Once is not a lot, whatever the others do.
  const least = Math.max(2, most[rank - 1]);
  const from = Uint16Array.from(reached, (on) => on[least - 1] ?? days);
  const all = new Float64Array(days);
  const theirs = new Float64Array(days);
  reached.forEach((on, i) =>
    on.forEach((day) => {
      all[day]++;
      if (from[i] < days) theirs[Math.max(day, from[i])]++;
    }),
  );
  let sum = 0;
  let sumOfTheirs = 0;
  /** What they weigh in all that was reached until each day. */
  const share = Array.from(all, (count, day) => {
    sum += count;
    sumOfTheirs += theirs[day];
    return sum > 0 ? sumOfTheirs / sum : 0;
  });
  return { least, from, share };
}
export type Whales = ReturnType<typeof findWhales>;
