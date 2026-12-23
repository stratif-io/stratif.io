import { chance, poisson, positive, seededRandom, type Random } from "./random";

/** One step of a session. The last one is what the product hopes for. */
export interface JourneyStep {
  event: string;
  /** Chance of doing the same event again. */
  again: number;
  /** Chance of going on to the next step, once done with this one. */
  next: number;
}

/** Share of sessions that reach each step, and events per session. */
export function readJourney(journey: JourneyStep[]) {
  const reach: number[] = [];
  journey.forEach((_, i) =>
    reach.push(i === 0 ? 1 : reach[i - 1] * journey[i - 1].next),
  );
  const events = journey.map((step, i) => reach[i] / (1 - step.again));
  return { reach, events };
}

/** Share of sessions that reach the last step. */
export const conversionOf = (journey: JourneyStep[]) =>
  readJourney(journey).reach[journey.length - 1];

/** How many times each step is done, up to the last one reached. */
export type Session = number[];

/** Once, and then again as long as luck says so. */
function repeats(again: number, random: Random): number {
  if (again === 0) return 1;
  return 1 + Math.floor(Math.log(positive(random)) / Math.log(again));
}

export function drawSessions(
  journey: JourneyStep[],
  size: number,
  seed: number,
): Session[] {
  return Array.from({ length: size }, (_, i) => {
    // One random number per choice, so that moving a step keeps the others.
    const random = seededRandom(seed * 1_000_003 + i * 7919);
    const session: Session = [];
    let goesOn = true;
    for (const step of journey) {
      const times = repeats(step.again, random);
      const luck = random();
      if (goesOn) session.push(times);
      goesOn &&= luck < step.next;
    }
    return session;
  });
}

/** The sessions of a person on a day when they come: at least one. */
export function sessionsOn(
  { sessions, journey }: { sessions: number; journey: JourneyStep[] },
  seed: number,
  day: number,
): Session[] {
  const own = Math.floor(chance(seed * 41 + day * 6151) * 2 ** 30);
  const more = poisson(sessions - 1, seededRandom(own));
  return drawSessions(journey, 1 + more, own);
}
