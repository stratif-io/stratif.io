import { useMemo } from "react";
import { nameDay } from "@/features/shared/dates";
import type { Scenario } from "@/features/shared/scenario";
import { sessionsOn } from "@/model/journey";
import { ACTIVE, AWAY, NOT_YET, type People } from "@/model/people";
import { FOLLOWED } from "./colors";
import { columnOf, deepest, type View } from "./today";

interface Props {
  people: People;
  scenario: Scenario;
  start: string | null;
  day: number;
  view: View;
}

const plural = (count: number, name: string) =>
  `${count} ${name}${count === 1 ? "" : "s"}`;

/** The life of the first person, in words. */
export function Follow({ people, scenario, start, day, view }: Props) {
  const { status, seeds, joined, gone, days } = people;
  const column = columnOf(people, 0, day, view);
  const until = column < 0 ? days - 1 : column;
  const last = scenario.journey[scenario.journey.length - 1].event;

  const all = useMemo(
    () =>
      Array.from({ length: days }, (_, d) =>
        status[d] === ACTIVE ? sessionsOn(scenario, seeds[0], d) : [],
      ),
    [status, seeds, scenario, days],
  );
  const so = all.slice(0, until + 1);
  const sessions = so.flat();
  const reached = sessions.filter(
    (session) => deepest(session) === scenario.journey.length - 1,
  ).length;
  const now = status[until];

  const today = () => {
    if (now === NOT_YET) return "They have not heard of the product yet.";
    if (now === AWAY) return "They are away. Will they come back?";
    if (now !== ACTIVE) {
      return `They left for good after ${plural(gone[0] - joined[0], "day")}.`;
    }
    const longest = 1 + Math.max(...all[until].map(deepest));
    const events = scenario.journey.slice(0, longest).map(({ event }) => event);
    return `${until === joined[0] ? "They discover the product" : "They are back"}: ${events.join(" → ")}.`;
  };

  return (
    <section aria-label="The person we follow" className="min-h-10 text-sm">
      <span
        aria-hidden
        className="mr-1.5 inline-block size-2.5 rounded-full"
        style={{ background: FOLLOWED }}
      />
      <strong className="font-semibold">
        {people.size === 1 ? "One person" : "The person we follow"},{" "}
        {nameDay(start, until)}.
      </strong>{" "}
      {today()}{" "}
      {sessions.length > 0 && (
        <span className="text-muted-foreground">
          So far: {plural(so.filter((s) => s.length > 0).length, "active day")},{" "}
          {plural(sessions.length, "session")}, {last} reached {reached}{" "}
          {reached === 1 ? "time" : "times"}.
        </span>
      )}
    </section>
  );
}
