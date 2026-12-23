import { useMemo, type MutableRefObject } from "react";
import { nameDay } from "@/features/shared/dates";
import { plural } from "@/features/shared/format";
import { hoursOf, type Scenario, type Story } from "@/features/shared/scenario";
import { sessionsOn } from "@/model/journey";
import { timesOf } from "@/model/times";
import { ACTIVE, AWAY, GONE, NOT_YET, type People } from "@/model/people";
import { FOLLOWED } from "./colors";
import { EventLog } from "./EventLog";
import { columnOf, deepest, type View } from "./today";
import type { Clock } from "./usePlayer";

interface Props {
  people: People;
  scenario: Scenario;
  story: Story;
  day: number;
  view: View;
  clock: MutableRefObject<Clock>;
  playing: boolean;
}

/** The life of the first person, in words, and as their data tells it. */
export function Follow(props: Props) {
  const { people, scenario, story, day, view, clock, playing } = props;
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
  const life = useMemo(
    () =>
      all.map((sessions, d) => {
        const times = timesOf(sessions, hoursOf(story, d), seeds[0] + d * 7919);
        return sessions.map((session, i) =>
          session.map((step, j) => ({ step, time: times[i][j] })),
        );
      }),
    [all, story, seeds],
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
    <div className="grid items-start gap-x-6 gap-y-2 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <section aria-label="The person we follow" className="min-h-10 text-sm">
        <span
          aria-hidden
          className="mr-1.5 inline-block size-2.5 rounded-full"
          style={{ background: FOLLOWED }}
        />
        <strong className="font-semibold">
          {people.size === 1 ? "One person" : "The person we follow"},{" "}
          {nameDay(story.start, until)}.
        </strong>{" "}
        {today()}{" "}
        {sessions.length > 0 && (
          <span className="text-muted-foreground">
            So far:{" "}
            {plural(so.filter((s) => s.length > 0).length, "active day")},{" "}
            {plural(sessions.length, "session")}, {last} reached {reached}{" "}
            {reached === 1 ? "time" : "times"}.
          </span>
        )}
      </section>
      <EventLog
        life={life}
        day={until}
        journey={scenario.journey}
        start={story.start}
        hasLeft={now === GONE}
        clock={clock}
        playing={playing}
      />
    </div>
  );
}
