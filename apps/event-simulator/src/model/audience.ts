import { poisson, seededRandom } from "./random";
import { retention, staying, type RetentionSettings } from "./retention";
import { drawUsers, statusOn, type User } from "./users";

/** Users join every day, and those of each day follow the retention model. */
export interface AudienceSettings extends RetentionSettings {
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
    users.push(settings.arrivals + settings.invites * inviters);
  }
  return users;
}

/** Chance that a user was active in the last 30 days, by days since sign-up. */
export function seenInMonth(
  settings: RetentionSettings,
  days: number,
): number[] {
  const { activity } = settings;
  const here = staying(settings, days);
  return here.map((_, age) => {
    if (age < MONTH) return 1;
    // Their first active day of the month is its 1st, or its 2nd, and so on.
    let seen = 0;
    for (let i = 0; i < MONTH; i++) {
      seen += here[age - MONTH + 1 + i] * activity * (1 - activity) ** i;
    }
    return seen;
  });
}

/** Adds up what is left of the users of every day. */
const pileUp = (joined: number[], shares: number[]) =>
  joined.map((_, day) =>
    joined
      .slice(0, day + 1)
      .reduce((sum, users, d) => sum + users * shares[day - d], 0),
  );

/** Expected DAU and MAU of each day. */
export function activeUsers(settings: AudienceSettings, days: number) {
  const joined = newUsers(settings, days);
  return {
    daily: pileUp(joined, retention(settings, days)),
    monthly: pileUp(joined, seenInMonth(settings, days)),
  };
}

export interface Member extends User {
  /** The day they signed up. */
  joined: number;
}

export function drawAudience(
  settings: AudienceSettings,
  days: number,
  seed: number,
): Member[] {
  const random = seededRandom(seed);
  const joined: number[] = [];
  for (let day = 0; day <= days; day++) {
    const inviters = joined[day - INVITE_DAYS] ?? 0;
    joined.push(
      poisson(settings.arrivals, random) +
        poisson(settings.invites * inviters, random),
    );
  }
  const daysJoined = joined.flatMap((users, day) =>
    new Array<number>(users).fill(day),
  );
  return drawUsers(settings, daysJoined.length, seed).map((user, i) => ({
    ...user,
    joined: daysJoined[i],
  }));
}

export type Presence = "today" | "month" | "unseen";

/** Calls `visit` with the presence of a member, from sign-up to day `days`. */
function follow(
  member: Member,
  days: number,
  activity: number,
  visit: (day: number, presence: Presence) => void,
) {
  let lastSeen = member.joined;
  for (let day = member.joined; day <= days; day++) {
    if (statusOn(member, day - member.joined, activity) === "active") {
      lastSeen = day;
    }
    if (day - lastSeen >= MONTH) visit(day, "unseen");
    else visit(day, lastSeen === day ? "today" : "month");
  }
}

/** Presence on `day` of a member who has joined by then. */
export function presenceOn(
  member: Member,
  day: number,
  activity: number,
): Presence {
  let presence: Presence = "unseen";
  follow(member, day, activity, (_, latest) => (presence = latest));
  return presence;
}

/** New users, DAU and MAU counted on each day. */
export function countAudience(
  members: Member[],
  days: number,
  activity: number,
) {
  const counts = Array.from({ length: days + 1 }, () => ({
    joined: 0,
    daily: 0,
    monthly: 0,
    /** Counted in `monthly`, but gone for good. */
    churned: 0,
  }));
  for (const member of members) {
    counts[member.joined].joined++;
    follow(member, days, activity, (day, presence) => {
      if (presence === "today") counts[day].daily++;
      if (presence === "unseen") return;
      counts[day].monthly++;
      if (day - member.joined >= member.lifetime) counts[day].churned++;
    });
  }
  return counts;
}
