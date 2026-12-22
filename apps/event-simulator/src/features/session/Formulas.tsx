import {
  change,
  people,
  peopleChange,
  percent,
} from "@/features/shared/format";
import type { Scenario } from "@/features/shared/scenario";
import { Count, Step } from "@/features/shared/Step";
import { term, tex } from "@/features/shared/tex";
import type { useGroup } from "@/features/shared/useGroup";
import type { Session } from "@/model/journey";
import type { Expected } from "./SessionPage";

/** The formula whose sessions are lit. */
export type Group = "conversion" | "events" | "perDay";

const PRIMARY = "hsl(var(--primary))";
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const inTex = (count: number) => people(count).replace(",", "{,}");

interface Props {
  scenario: Scenario;
  now: Expected;
  then: Expected | null;
  day: number;
  sessions: Session[];
  stepProps: ReturnType<typeof useGroup<Group>>["stepProps"];
}

/** From one step of one session, to a whole day of the product. */
export function Formulas({
  scenario: { journey, sessions: perUser },
  now,
  then,
  day,
  sessions,
  stepProps,
}: Props) {
  const last = journey[journey.length - 1].event;
  const converted = sessions.filter(
    (session) => session.length === journey.length,
  ).length;
  const events = sum(now.events);
  const eventsThen = then ? sum(then.events) : 0;
  const counted = sum(sessions.map(sum));
  const chances = journey.slice(0, -1).map(({ next }) => tex(next, 0));

  return (
    <>
      <Step
        name="Conversion"
        latex={`\\prod_i q_i = ${chances.join(" \\times ") || "1"}`}
        result={percent(now.conversion)}
        change={then ? change(now.conversion, then.conversion) : undefined}
        color={PRIMARY}
        {...stepProps("conversion")}
      >
        <Count>{converted}</Count> of <Count>{sessions.length}</Count> reach{" "}
        {last} = <Count>{percent(converted / sessions.length)}</Count>
      </Step>
      <Step
        name="Events per session"
        latex={`\\sum_i \\dfrac{\\text{reach}_i}{1 - \\text{again}_i} = ${now.events.map((count) => count.toFixed(2)).join(" + ")}`}
        result={events.toFixed(1)}
        change={
          then
            ? events.toFixed(1) === eventsThen.toFixed(1)
              ? "no change"
              : `${events > eventsThen ? "+" : "−"}${Math.abs(events - eventsThen).toFixed(1)}`
            : undefined
        }
        color={PRIMARY}
        {...stepProps("events")}
      >
        <Count>{counted}</Count> events in <Count>{sessions.length}</Count>{" "}
        sessions = <Count>{(counted / sessions.length).toFixed(1)}</Count>
      </Step>
      <Step
        name={`${last} per day`}
        latex={`\\text{DAU} \\times ${term("s")} \\times \\text{conversion} = ${inTex(now.daily[day])} \\times ${term("s", perUser.toFixed(1))} \\times ${tex(now.conversion)}`}
        result={people(now.perDay[day])}
        change={
          then ? peopleChange(now.perDay[day], then.perDay[day]) : undefined
        }
        color={PRIMARY}
        {...stepProps("perDay")}
      >
        <Count>{now.daily[day] * perUser}</Count> sessions on day {day}, and{" "}
        <Count>{converted}</Count> of each 1,000 reach {last}
      </Step>
    </>
  );
}
