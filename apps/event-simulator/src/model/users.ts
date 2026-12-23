import { beta, positive, seededRandom } from "./random";
import type { RetentionSettings } from "./retention";

interface User {
  /** The day they are gone: 1 for those who never return. */
  lifetime: number;
}

/** The two numbers of the Beta distribution that `leaving` is drawn from. */
function loyaltyShape({ leaveFirstDay, difference }: RetentionSettings) {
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
  return { lifetime };
}

export const userSeed = (seed: number, i: number) =>
  seed * 1_000_003 + i * 7919;
