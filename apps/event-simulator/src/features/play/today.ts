import { sessionsOn, type JourneyStep, type Session } from "@/model/journey";
import { ACTIVE, AWAY, GONE, type People } from "@/model/people";

/** Read by date, or from the first day of each person. */
export type View = "date" | "age";

/** The column of the status of a person, or -1 when it is not known. */
export function columnOf(people: People, i: number, day: number, view: View) {
  const column = view === "date" ? day : people.joined[i] + day;
  return column < people.days ? column : -1;
}

/** The furthest step of a session. */
export const deepest = (session: Session) => Math.max(...session);

/** What everyone does on the day on screen. */
export function lookAt(
  people: People,
  day: number,
  view: View,
  scenario: { sessions: number; whales: number; journey: JourneyStep[] },
) {
  const { size, days, seeds, status } = people;
  const steps = scenario.journey.length;
  const sessions = new Map<number, Session[]>();
  const count = { toCome: 0, away: 0, on: 0, gone: 0, unknown: 0, sessions: 0 };
  const reached = new Array<number>(steps).fill(0);
  for (let i = 0; i < size; i++) {
    const column = columnOf(people, i, day, view);
    const now = column < 0 ? -1 : status[i * days + column];
    if (now === -1) count.unknown++;
    else if (now === GONE) count.gone++;
    else if (now === AWAY) count.away++;
    else if (now === ACTIVE) {
      count.on++;
      const theirs = sessionsOn(scenario, seeds[i], column);
      sessions.set(i, theirs);
      count.sessions += theirs.length;
      for (const session of theirs) {
        for (let step = deepest(session); step >= 0; step--) reached[step]++;
      }
    } else count.toCome++;
  }
  return { count, reached, sessions };
}
export type Today = ReturnType<typeof lookAt>;
