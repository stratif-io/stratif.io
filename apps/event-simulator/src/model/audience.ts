import {
  activityOn,
  arrivalsFactor,
  cohortSettings,
  leavingOn,
  type CalendarSettings,
} from "./moments";
import { staying } from "./retention";

/** Users join every day, and those of each day follow the retention model. */
export interface AudienceSettings extends CalendarSettings {
  /** Users who find the product by themselves, each day. Often below one. */
  arrivals: number;
  /** K-factor: users that each new user brings, `INVITE_DAYS` later. */
  invites: number;
}

export const INVITE_DAYS = 7;
export const MONTH = 30;

/** Expected new users of each day, invited ones included. */
export function newUsers(settings: AudienceSettings, days: number): number[] {
  const users: number[] = [];
  for (let day = 0; day <= days; day++) {
    const inviters = users[day - INVITE_DAYS] ?? 0;
    users.push(
      (settings.arrivals + settings.invites * inviters) *
        arrivalsFactor(settings.moments, day),
    );
  }
  return users;
}

/** The users who have reached an age, in days since they signed up. */
export interface Age {
  known: number;
  /** Not gone the day before. */
  before: number;
  here: number;
  active: number;
}

export interface Expected {
  joined: number[];
  daily: number[];
  monthly: number[];
  /** Chance of leaving for good on each day, whatever their age. */
  leaving: number[];
  byAge: Age[];
}

/**
 * Expected audience of each day, from day 0 to day `last`: what is left of the
 * users of every day. The same users, counted by age, give their retention.
 */
export function expectAudience(
  settings: AudienceSettings,
  last: number,
): Expected {
  const days = last + 1;
  const joined = newUsers(settings, last);
  const daily = new Array<number>(days).fill(0);
  const monthly = new Array<number>(days).fill(0);
  const byAge = Array.from({ length: days }, (): Age => ({
    known: 0,
    before: 0,
    here: 0,
    active: 0,
  }));
  const comes = Array.from({ length: days }, (_, day) =>
    activityOn(settings, day),
  );
  const leaves = comes.map((_, day) => leavingOn(settings.moments, day));
  const active = new Float64Array(days);
  const were = new Float64Array(days);
  const left = new Float64Array(days);

  joined.forEach((users, first) => {
    if (users === 0) return;
    const usual = staying(cohortSettings(settings, first), last - first);
    let spared = 1;
    let before = 1;
    for (let day = first; day <= last; day++) {
      if (day > first) spared *= 1 - leaves[day];
      const here = usual[day - first] * spared;
      active[day] = here * (day === first ? 1 : comes[day]);

      // Their first active day of the month is its 1st, or its 2nd, and so on.
      let seen = 0;
      let absent = 1;
      for (let d = Math.max(first, day - MONTH + 1); d <= day; d++) {
        seen += absent * active[d];
        absent *= d === first ? 0 : 1 - comes[d];
      }

      daily[day] += users * active[day];
      monthly[day] += users * seen;
      if (day > first) {
        were[day] += users * before;
        left[day] += users * (before - here);
      }
      const age = byAge[day - first];
      age.known += users;
      age.before += users * before;
      age.here += users * here;
      age.active += users * active[day];
      before = here;
    }
  });
  const leaving = Array.from(left, (users, day) =>
    were[day] > 0 ? users / were[day] : 0,
  );
  return { joined, daily, monthly, leaving, byAge };
}
