import { beta, positive, seededRandom } from "./random";
import type { RetentionSettings } from "./retention";

export interface User {
  /** Their own chance of leaving each day. It never changes. */
  leaving: number;
  /** The day they are gone: 1 for those who never return. */
  lifetime: number;
  seed: number;
}

/** The two numbers of the Beta distribution that `leaving` is drawn from. */
export function loyaltyShape({ leaveFirstDay, difference }: RetentionSettings) {
  const size = (1 - difference) / difference;
  return { a: leaveFirstDay * size, b: (1 - leaveFirstDay) * size };
}

function drawLeaving(settings: RetentionSettings, random: () => number) {
  const { leaveFirstDay, difference } = settings;
  if (difference === 0 || leaveFirstDay === 0) return leaveFirstDay;
  const { a, b } = loyaltyShape(settings);
  return beta(a, b, random);
}

/** Each user keeps their own luck, so moving a setting moves them smoothly. */
export function drawUser(settings: RetentionSettings, seed: number): User {
  const random = seededRandom(seed);
  const luck = positive(random);
  const leaving = drawLeaving(settings, random);
  const lifetime =
    leaving === 0
      ? Infinity
      : Math.floor(Math.log(luck) / Math.log1p(-leaving)) + 1;
  return { leaving, lifetime, seed };
}

export const userSeed = (seed: number, i: number) =>
  seed * 1_000_003 + i * 7919;

export const drawUsers = (
  settings: RetentionSettings,
  size: number,
  seed: number,
): User[] =>
  Array.from({ length: size }, (_, i) => drawUser(settings, userSeed(seed, i)));

export type Status = "left" | "gone" | "active" | "away";

/** `left`: they were here yesterday, and will not return. */
export function statusOn(user: User, day: number, activity: number): Status {
  if (user.lifetime === day) return "left";
  if (user.lifetime < day) return "gone";
  if (day === 0) return "active";
  return seededRandom(user.seed * 31 + day * 7907)() < activity
    ? "active"
    : "away";
}

export function countUsers(users: User[], day: number, activity: number) {
  const count = { left: 0, gone: 0, active: 0, away: 0 };
  for (const user of users) count[statusOn(user, day, activity)]++;
  const here = count.active + count.away;
  return {
    before: here + count.left,
    left: count.left,
    here,
    active: count.active,
  };
}

/** Among the users still here on `day`. */
export function averageLeaving(users: User[], day: number): number {
  const here = users.filter((user) => user.lifetime > day);
  const sum = here.reduce((total, user) => total + user.leaving, 0);
  return here.length > 0 ? sum / here.length : 0;
}
