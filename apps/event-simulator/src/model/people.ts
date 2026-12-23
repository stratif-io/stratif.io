import {
  MONTH,
  type Age,
  type AudienceSettings,
  type Expected,
} from "./audience";
import { activityOn, cohortSettings, leavingOn } from "./moments";
import { chance } from "./random";
import { drawUser, userSeed } from "./users";

/** More people than that are not drawn: each one then stands for several. */
const MOST = 20_000;

/** What a person is doing on a day. */
export const NOT_YET = 0;
export const AWAY = 1;
export const ACTIVE = 2;
export const GONE = 3;

export interface People {
  size: number;
  /** How many users each person drawn stands for. */
  weight: number;
  days: number;
  seeds: Float64Array;
  /** The day they signed up. */
  joined: Uint16Array;
  /** The day they are gone, or `days` when they are still here at the end. */
  gone: Uint16Array;
  /** Day after day, person after person. */
  status: Uint8Array;
}

/** Each person keeps their own luck: a setting that moves changes few lives. */
export function drawPeople(
  settings: AudienceSettings,
  expected: Expected,
  seed: number,
): People {
  const days = expected.joined.length;
  let total = 0;
  const cumulated = expected.joined.map((users) => (total += users));
  const size = Math.max(1, Math.min(MOST, Math.round(total)));
  const people: People = {
    size,
    weight: Math.max(1, total / MOST),
    days,
    seeds: new Float64Array(size),
    joined: new Uint16Array(size),
    gone: new Uint16Array(size),
    status: new Uint8Array(size * days),
  };
  const comes = cumulated.map((_, day) => activityOn(settings, day));
  const leaves = cumulated.map((_, day) => leavingOn(settings.moments, day));
  const cohorts = cumulated.map((_, day) => cohortSettings(settings, day));

  for (let i = 0; i < size; i++) {
    const own = userSeed(seed, i);
    const joined = firstAbove(cumulated, chance(own * 13) * total);
    const leaving = joined + drawUser(cohorts[joined], own).lifetime;
    const row = i * days;
    let day = joined;
    people.status[row + day] = ACTIVE;
    for (day++; day < days; day++) {
      if (day >= leaving) break;
      if (leaves[day] > 0 && chance(own * 17 + day * 104_729) < leaves[day]) {
        break;
      }
      people.status[row + day] =
        chance(own * 31 + day * 7907) < comes[day] ? ACTIVE : AWAY;
    }
    people.status.fill(GONE, row + day, row + days);
    people.seeds[i] = own;
    people.joined[i] = joined;
    people.gone[i] = day;
  }
  return people;
}

/** The first index whose value is above `target`, in values that only grow. */
function firstAbove(values: number[], target: number): number {
  let low = 0;
  let high = values.length - 1;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (values[middle] > target) high = middle;
    else low = middle + 1;
  }
  return low;
}

/** The same people counted on each date, and at each age. */
export function countPeople({
  size,
  weight,
  days,
  joined,
  gone,
  status,
}: People) {
  const byDate = Array.from({ length: days }, () => ({
    joined: 0,
    daily: 0,
    monthly: 0,
  }));
  const byAge = Array.from({ length: days }, (): Age => ({
    known: 0,
    before: 0,
    here: 0,
    active: 0,
  }));
  for (let i = 0; i < size; i++) {
    byDate[joined[i]].joined += weight;
    let seen = -MONTH;
    for (let day = joined[i]; day < days; day++) {
      const isActive = status[i * days + day] === ACTIVE;
      if (isActive) seen = day;
      if (isActive) byDate[day].daily += weight;
      if (day - seen < MONTH) byDate[day].monthly += weight;
      const age = byAge[day - joined[i]];
      age.known += weight;
      if (day <= gone[i]) age.before += weight;
      if (day < gone[i]) age.here += weight;
      if (isActive) age.active += weight;
    }
  }
  return { byDate, byAge };
}
export type Counted = ReturnType<typeof countPeople>;
