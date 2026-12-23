import type { Session } from "@/model/journey";

/** A step done ten times in a row is shown three times. */
const MOST_AGAIN = 3;

export interface Stop {
  /** Where they stand in the chain. */
  state: number;
  /** Events of the day done once there. */
  done: number;
}

/** What a person goes through in a day: away, then the steps of each session. */
export function stopsOf(sessions: Session[], away: number): Stop[] {
  const stops: Stop[] = [];
  let done = 0;
  for (const session of sessions) {
    stops.push({ state: away, done });
    let run = 0;
    session.forEach((step, i) => {
      done++;
      run = step === session[i - 1] ? run + 1 : 1;
      if (run <= MOST_AGAIN) stops.push({ state: step + 1, done });
      else stops[stops.length - 1].done = done;
    });
  }
  return stops;
}

const fraction = (value: number) => value - Math.floor(value);

/** Between 0 and 1, without any order from one person to the next. */
export const luckOf = (i: number) => fraction(Math.sin(i + 1) * 43_758.5453);

/**
 * The stop of a person at this time of the day, from 0 to 1. Not all start at
 * the same time, and all are home before the day ends.
 */
export const stopAt = (time: number, stops: number, person: number) =>
  Math.floor(((time - luckOf(person + 0.25) * 0.2) / 0.7) * stops);
