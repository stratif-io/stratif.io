import type { Session } from "./journey";
import { positive, seededRandom, type Random } from "./random";

const HOUR = 3600;
const DAY = 24 * HOUR;
/** Between two events, in seconds: twenty, and sometimes much more. */
const PAUSE = { log: 3, spread: 1.2 };

/** An hour of the day, from how many people come at each of them. */
function drawHour(weights: number[], random: Random): number {
  let luck = random() * weights.reduce((sum, weight) => sum + weight, 0);
  return weights.findIndex((weight) => (luck -= weight) < 0);
}

function drawPause(random: Random): number {
  const normal =
    Math.sqrt(-2 * Math.log(positive(random))) *
    Math.cos(2 * Math.PI * random());
  return Math.exp(PAUSE.log + PAUSE.spread * normal);
}

/**
 * When each event of a day happens, in seconds since midnight. As in
 * `services/event_simulator/engine.py`, but one session after the other.
 */
export function timesOf(
  sessions: Session[],
  hours: number[],
  seed: number,
): number[][] {
  const random = seededRandom(seed);
  const starts = sessions
    .map(() => (drawHour(hours, random) + random()) * HOUR)
    .sort((a, b) => a - b);
  let now = 0;
  return sessions.map((session, i) => {
    now = Math.max(now, starts[i]);
    return session.map(() => {
      const time = Math.floor(now);
      now = Math.min(DAY - 1, now + drawPause(random));
      return time;
    });
  });
}
