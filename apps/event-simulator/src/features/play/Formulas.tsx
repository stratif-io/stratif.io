import {
  amount,
  amountChange,
  change,
  percent,
} from "@/features/shared/format";
import type { Scenario } from "@/features/shared/scenario";
import { term, tex } from "@/features/shared/tex";
import {
  INVITE_DAYS,
  type Age,
  type AudienceSettings,
  type Expected,
} from "@/model/audience";
import { conversionOf, readLastStep } from "@/model/journey";
import { arrivalsFactor } from "@/model/moments";
import type { Counted } from "@/model/people";
import { leavingAfter } from "@/model/retention";
import { Count, Step } from "./Step";
import type { Today } from "./today";

const inTex = (count: number) => amount(count).replace(",", "{,}");
const share = (part: number, whole: number) => (whole > 0 ? part / whole : 0);
const counted = (part: number, whole: number) =>
  whole > 0 ? percent(part / whole) : "—";

interface Props {
  day: number;
  now: Expected;
  then: Expected | null;
  people: Counted;
}

/** From the arrivals of a day to its active users. */
export function DateFormulas({
  day,
  now,
  then,
  people,
  settings,
}: Props & { settings: AudienceSettings }) {
  const count = people.byDate[day];
  const inviters = now.joined[day - INVITE_DAYS] ?? 0;
  const factor = arrivalsFactor(settings.moments, day);
  const arrivals = `${inTex(settings.arrivals)} + ${term("K", settings.invites.toFixed(2))} \\times ${inTex(inviters)}`;
  const result = (name: "joined" | "daily" | "monthly") => ({
    result: amount(now[name][day]),
    change: then ? amountChange(now[name][day], then[name][day]) : undefined,
  });
  const stickiness = ({ daily, monthly }: Expected) =>
    share(daily[day], monthly[day]);
  return (
    <>
      <Step
        name="New users"
        light="joined"
        latex={`N_t = a + ${term("K")}\\,N_{t-${INVITE_DAYS}} = ${factor === 1 ? arrivals : `(${arrivals}) \\times ${factor}`}`}
        {...result("joined")}
      >
        <Count>{count.joined}</Count> signed up today
      </Step>
      <Step
        name="DAU"
        light="daily"
        latex={`\\sum_k N_{t-k}\\,R_k = \\underbrace{${inTex(now.joined[day])}}_{\\text{new}} + \\underbrace{${inTex(now.daily[day] - now.joined[day])}}_{\\text{back}}`}
        {...result("daily")}
      >
        <Count>{count.daily}</Count> on the product today
      </Step>
      <Step
        name="MAU"
        light="monthly"
        latex="\sum_k N_{t-k}\,P(\text{seen in the last 30 days})"
        {...result("monthly")}
      >
        <Count>{count.monthly}</Count> seen in the last 30 days
      </Step>
      <Step
        name="Stickiness"
        light="stickiness"
        latex={`\\dfrac{\\text{DAU}}{\\text{MAU}} = \\dfrac{${inTex(now.daily[day])}}{${inTex(now.monthly[day])}}`}
        result={percent(stickiness(now))}
        change={then ? change(stickiness(now), stickiness(then)) : undefined}
      >
        <Count>{count.daily}</Count> of <Count>{count.monthly}</Count> ={" "}
        <Count>{counted(count.daily, count.monthly)}</Count>
      </Step>
    </>
  );
}

const read = ({ known, before, here, active }: Age) => ({
  churn: 1 - share(here, before),
  survivalBefore: share(before, known),
  survival: share(here, known),
  frequency: share(active, here),
  retention: share(active, known),
});

/** What is left of people, some days after they signed up. */
export function AgeFormulas({
  day,
  now: expected,
  then: previous,
  people,
  settings: { leaveFirstDay, difference },
}: Props & { settings: AudienceSettings }) {
  const now = read(expected.byAge[day]);
  const then = previous ? read(previous.byAge[day]) : undefined;
  const count = people.byAge[day];
  const result = (name: "churn" | "survival" | "retention") => ({
    result: percent(now[name]),
    change: then && change(now[name], then[name]),
  });
  const usual =
    day === 0
      ? 0
      : leavingAfter({ leaveFirstDay, difference, activity: 1 }, day - 1);
  const alike = term("h", (1 - difference).toFixed(2));
  const model =
    day === 0
      ? "0"
      : `\\dfrac{${term("m", leaveFirstDay.toFixed(2))} \\times ${alike}}{${alike} + ${term("h", difference.toFixed(2))} \\times ${day - 1}}`;
  // Only a moment makes them differ.
  const moments =
    percent(usual) === percent(now.churn)
      ? ""
      : ` = ${tex(usual)}\\;\\text{+ moments}`;
  return (
    <>
      <Step
        name={`Churn on day ${day}`}
        light="churn"
        latex={`c_k = \\dfrac{${term("m")}(1-${term("h")})}{(1-${term("h")}) + ${term("h")}(k-1)} = ${model}${moments}`}
        {...result("churn")}
      >
        <Count>{count.before - count.here}</Count> left, of the{" "}
        <Count>{count.before}</Count> still here ={" "}
        <Count>{counted(count.before - count.here, count.before)}</Count>
      </Step>
      <Step
        name="Survival"
        light="survival"
        latex={`S_k = S_{k-1}(1-c_k) = ${tex(now.survivalBefore)} \\times ${tex(1 - now.churn)}`}
        {...result("survival")}
      >
        <Count>{count.here}</Count> have not left, of{" "}
        <Count>{count.known}</Count> ={" "}
        <Count>{counted(count.here, count.known)}</Count>
      </Step>
      <Step
        name={`Retention D${day}`}
        light="retention"
        latex={`R_k = S_k \\times ${term("p")} = ${tex(now.survival)} \\times ${term("p", tex(now.frequency, 0))}`}
        {...result("retention")}
      >
        <Count>{count.active}</Count> came that day, of{" "}
        <Count>{count.known}</Count> ={" "}
        <Count>{counted(count.active, count.known)}</Count>
      </Step>
    </>
  );
}

/** Rare things need a decimal. */
const digits = (share: number) => (share < 0.01 ? 1 : 0);

interface SessionProps {
  scenario: Scenario;
  before: Scenario | null;
  /** Active users expected on the day, and before the last change. */
  daily: number;
  dailyBefore?: number;
  today: Today;
  weight: number;
}

/** From active users to what the product hopes for. */
export function SessionFormulas({
  scenario: { journey, sessions },
  before,
  daily,
  dailyBefore,
  today,
  weight,
}: SessionProps) {
  const last = journey[journey.length - 1].event;
  const conversion = conversionOf(journey);
  const conversionBefore = before && conversionOf(before.journey);
  const total = daily * sessions * conversion;
  const reached = today.reached[journey.length - 1];
  const { success, restart } = readLastStep(journey);
  const chances = journey
    .slice(0, -1)
    .map(({ next }) => tex(next, digits(next)));
  const formula =
    restart > 0
      ? `q_1 \\times \\dfrac{\\text{success}}{1 - \\text{start over}} = ${chances[0]} \\times \\dfrac{${tex(success)}}{1 - ${tex(restart)}}`
      : `\\prod_i q_i = ${chances.join(" \\times ") || "1"}`;
  return (
    <>
      <Step
        name="Conversion"
        light="converted"
        latex={formula}
        result={percent(conversion)}
        change={
          conversionBefore === null
            ? undefined
            : change(conversion, conversionBefore)
        }
      >
        <Count>{reached * weight}</Count> of{" "}
        <Count>{today.count.sessions * weight}</Count> sessions reach {last} ={" "}
        <Count>{counted(reached, today.count.sessions)}</Count>
      </Step>
      <Step
        name={`Sessions with ${last}`}
        light="converted"
        latex={`\\text{active} \\times ${term("s")} \\times \\text{conversion} = ${inTex(daily)} \\times ${term("s", sessions.toFixed(1))} \\times ${tex(conversion)}`}
        result={amount(total)}
        change={
          before && dailyBefore !== undefined && conversionBefore !== null
            ? amountChange(
                total,
                dailyBefore * before.sessions * conversionBefore,
              )
            : undefined
        }
      >
        <Count>{reached * weight}</Count> that day
      </Step>
    </>
  );
}

interface WhaleProps {
  scenario: Scenario;
  /** What they weigh in all that was reached so far. */
  share: number;
  whales: number;
  came: number;
}

/** An average hides who makes it. This one is counted: there is no formula. */
export function WhaleFormula({ scenario, share, whales, came }: WhaleProps) {
  const { journey, whales: difference } = scenario;
  const last = journey[journey.length - 1].event;
  const size = `\\frac{1-${term("v")}}{${term("v")}}`;
  return (
    <Step
      name="Share of whales"
      light="whales"
      latex={
        difference === 0
          ? `${term("v", "0")}:\\; q_i = q \\text{ for everyone}`
          : `q_i \\sim \\mathrm{Beta}\\left(q\\,${size},\\,(1-q)\\,${size}\\right)`
      }
      result={percent(share)}
    >
      <Count>{whales}</Count> of <Count>{came}</Count> people, for{" "}
      <Count>{percent(share)}</Count> of sessions with {last} so far
    </Step>
  );
}
