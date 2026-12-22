import {
  activityOn,
  arrivalsFactor,
  cohortSettings,
  leavingOn,
  type CalendarSettings,
  type Moment,
} from "./moments";
import { poisson, seededRandom } from "./random";
import { staying } from "./retention";
import { drawUser, statusOn, userSeed, type User } from "./users";

/** Users join every day, and those of each day follow the retention model. */
export interface AudienceSettings extends CalendarSettings {
  /** Users who find the product by themselves, each day. */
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

/** Share of the users of one day who are active, and seen in the month. */
interface Cohort {
  active: number[];
  seen: number[];
}

/** What becomes of the users who sign up on `joined`, until day `days`. */
function followCohort(
  settings: AudienceSettings,
  joined: number,
  days: number,
): Cohort {
  const usual = staying(cohortSettings(settings, joined), days - joined);
  const active: number[] = [];
  const seen: number[] = [];
  const here: number[] = [];
  const comes: number[] = [];
  let spared = 1;
  for (let day = joined; day <= days; day++) {
    if (day > joined) spared *= 1 - leavingOn(settings.moments, day);
    here[day] = usual[day - joined] * spared;
    comes[day] = day === joined ? 1 : activityOn(settings, day);
    active[day] = here[day] * comes[day];

    // Their first active day of the month is its 1st, or its 2nd, and so on.
    let absent = 1;
    seen[day] = 0;
    for (let d = Math.max(joined, day - MONTH + 1); d <= day; d++) {
      seen[day] += absent * active[d];
      absent *= 1 - comes[d];
    }
  }
  return { active, seen };
}

/** Expected DAU and MAU of each day: what is left of the users of every day. */
export function activeUsers(settings: AudienceSettings, days: number) {
  const daily = new Array<number>(days + 1).fill(0);
  const monthly = new Array<number>(days + 1).fill(0);
  newUsers(settings, days).forEach((users, joined) => {
    const { active, seen } = followCohort(settings, joined, days);
    for (let day = joined; day <= days; day++) {
      daily[day] += users * active[day];
      monthly[day] += users * seen[day];
    }
  });
  return { daily, monthly };
}

export interface Member extends User {
  /** The day they signed up. */
  joined: number;
}

/** Days since sign-up on which a moment makes them leave, if any does. */
function drivenAway(
  moments: Moment[],
  joined: number,
  days: number,
  seed: number,
): number {
  for (let day = joined + 1; day <= days; day++) {
    const share = leavingOn(moments, day);
    if (share > 0 && seededRandom(seed * 17 + day * 104_729)() < share) {
      return day - joined;
    }
  }
  return Infinity;
}

export function drawAudience(
  settings: AudienceSettings,
  days: number,
  seed: number,
): Member[] {
  const { arrivals, invites, moments } = settings;
  const random = seededRandom(seed);
  const members: Member[] = [];
  const newOn: number[] = [];
  for (let day = 0; day <= days; day++) {
    const factor = arrivalsFactor(moments, day);
    const inviters = newOn[day - INVITE_DAYS] ?? 0;
    newOn[day] =
      poisson(arrivals * factor, random) +
      poisson(invites * inviters * factor, random);
    const cohort = cohortSettings(settings, day);
    for (let i = 0; i < newOn[day]; i++) {
      const user = drawUser(cohort, userSeed(seed, members.length));
      const lifetime = Math.min(
        user.lifetime,
        drivenAway(moments, day, days, user.seed),
      );
      members.push({ ...user, lifetime, joined: day });
    }
  }
  return members;
}

/** Chance of being active on each day, for those who stay. */
export const activityUntil = (settings: AudienceSettings, days: number) =>
  Array.from({ length: days + 1 }, (_, day) => activityOn(settings, day));

export type Presence = "today" | "month" | "unseen";

/** Calls `visit` with the presence of a member, from sign-up to day `days`. */
function follow(
  activity: number[],
  member: Member,
  days: number,
  visit: (day: number, presence: Presence) => void,
) {
  let lastSeen = member.joined;
  for (let day = member.joined; day <= days; day++) {
    if (statusOn(member, day - member.joined, activity[day]) === "active") {
      lastSeen = day;
    }
    if (day - lastSeen >= MONTH) visit(day, "unseen");
    else visit(day, lastSeen === day ? "today" : "month");
  }
}

/** Presence on `day` of a member who has joined by then. */
export function presenceOn(
  activity: number[],
  member: Member,
  day: number,
): Presence {
  let presence: Presence = "unseen";
  follow(activity, member, day, (_, latest) => (presence = latest));
  return presence;
}

/** New users, DAU and MAU counted on each day. */
export function countAudience(
  settings: AudienceSettings,
  members: Member[],
  days: number,
) {
  const activity = activityUntil(settings, days);
  const counts = Array.from({ length: days + 1 }, () => ({
    joined: 0,
    daily: 0,
    monthly: 0,
    /** Counted in `monthly`, but gone for good. */
    churned: 0,
  }));
  for (const member of members) {
    counts[member.joined].joined++;
    follow(activity, member, days, (day, presence) => {
      if (presence === "today") counts[day].daily++;
      if (presence === "unseen") return;
      counts[day].monthly++;
      if (day - member.joined >= member.lifetime) counts[day].churned++;
    });
  }
  return counts;
}
