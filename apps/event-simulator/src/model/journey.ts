import {
  beta,
  chance,
  poisson,
  positive,
  seededRandom,
  type Random,
} from "./random";

/**
 * One step of a session. Once done with it, people go on, start over from the
 * second step, or stop. The last step is what the product hopes for.
 */
export interface JourneyStep {
  event: string;
  /** Chance of doing the same event again. */
  again: number;
  /** Chance of going on to the next step, once done with this one. */
  next: number;
  /** Chance of starting over, once done with this one. */
  back: number;
}

/** Where a new round starts: opening the product is done once. */
const START = 1;

/** The first two steps have nothing to go back to. */
export const canStartOver = (step: number) => step > START;

/** With another chance of going on, taken from starting over if need be. */
export const withNext = (step: JourneyStep, next: number): JourneyStep => ({
  ...step,
  next,
  back: Math.round(Math.min(step.back, 1 - next) * 1000) / 1000,
});

/** With another chance of starting over, taken from going on if need be. */
export const withBack = (step: JourneyStep, back: number): JourneyStep => ({
  ...step,
  back,
  next: Math.round(Math.min(step.next, 1 - back) * 1000) / 1000,
});

/**
 * One round, from the second step: chance of reaching each step in it, and of
 * starting another one before that step, or after the last.
 */
function readRound(journey: JourneyStep[]) {
  const reached: number[] = [];
  const restarted: number[] = [];
  let here = 1;
  let restart = 0;
  journey.forEach(({ next, back }, i) => {
    reached.push(here);
    restarted.push(restart);
    if (canStartOver(i)) restart += here * back;
    if (i >= START) here *= next;
  });
  return { reached, restarted, restart };
}

/** Share of sessions that reach each step, and events per session. */
export function readJourney(journey: JourneyStep[]) {
  const { reached, restarted, restart } = readRound(journey);
  // As many rounds as luck gives: 1 + r + r² + ... = 1 / (1 - r).
  const enter = (i: number) => (i < START ? 1 : journey[0].next);
  const reach = journey.map(
    (_, i) => (enter(i) * reached[i]) / (1 - restarted[i]),
  );
  const events = journey.map(
    ({ again }, i) =>
      (enter(i) * reached[i]) / (i < START ? 1 : 1 - restart) / (1 - again),
  );
  return { reach, events };
}

/** Chance that a round reaches the last step, and that another one starts. */
export function readLastStep(journey: JourneyStep[]) {
  const { reached, restarted } = readRound(journey);
  const last = journey.length - 1;
  return { success: reached[last], restart: restarted[last] };
}

/** Share of sessions that reach the last step. */
export const conversionOf = (journey: JourneyStep[]) =>
  readJourney(journey).reach[journey.length - 1];

/** The steps of a session, one after the other. */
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
    const random = seededRandom(seed * 1_000_003 + i * 7919);
    const session: Session = [];
    let step = 0;
    while (step < journey.length) {
      const { again, next, back } = journey[step];
      for (let left = repeats(again, random); left > 0; left--) {
        session.push(step);
      }
      const luck = random();
      if (step < journey.length - 1 && luck < next) step++;
      else if (canStartOver(step) && luck >= 1 - back) step = START;
      else break;
    }
    return session;
  });
}

/**
 * The journey of one person. Their chance of going on to the last step is their
 * own, drawn from a Beta distribution around that of everyone. Conversion is
 * proportional to that chance: on average, whales change nothing to it.
 */
export function journeyOf(
  journey: JourneyStep[],
  whales: number,
  seed: number,
): JourneyStep[] {
  const before = journey[journey.length - 2];
  if (whales === 0 || !before) return journey;
  // Starting over keeps its own chance.
  const most = 1 - before.back;
  const mean = before.next / most;
  if (!(mean > 0 && mean < 1)) return journey;
  const size = (1 - whales) / whales;
  const random = seededRandom(Math.floor(chance(seed * 53) * 2 ** 30));
  const next = most * beta(mean * size, (1 - mean) * size, random);
  return journey.map((step) => (step === before ? { ...step, next } : step));
}

/** The sessions of a person on a day when they come: at least one. */
export function sessionsOn(
  {
    sessions,
    whales,
    journey,
  }: { sessions: number; whales: number; journey: JourneyStep[] },
  seed: number,
  day: number,
): Session[] {
  const own = Math.floor(chance(seed * 41 + day * 6151) * 2 ** 30);
  const more = poisson(sessions - 1, seededRandom(own));
  return drawSessions(journeyOf(journey, whales, seed), 1 + more, own);
}
