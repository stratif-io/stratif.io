import {
  change,
  people,
  peopleChange,
  percent,
} from "@/features/shared/format";
import { Count, Step } from "@/features/shared/Step";
import { term } from "@/features/shared/tex";
import type { useGroup } from "@/features/shared/useGroup";
import {
  INVITE_DAYS,
  MONTH,
  type AudienceSettings,
  type countAudience,
} from "@/model/audience";
import { arrivalsFactor } from "@/model/moments";
import type { Group } from "./AudienceCrowd";
import type { Expected } from "./AudiencePage";
import { MONTHLY, TODAY } from "./colors";

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const tex = (count: number) => people(count).replace(",", "{,}");

function on(day: number, { joined, daily, monthly }: Expected) {
  return {
    joined: joined[day],
    inviters: joined[day - INVITE_DAYS] ?? 0,
    joinedThisMonth: sum(joined.slice(Math.max(0, day - MONTH + 1), day + 1)),
    daily: daily[day],
    monthly: monthly[day],
    stickiness: daily[day] / monthly[day],
  };
}

interface Props {
  settings: AudienceSettings;
  now: Expected;
  then: Expected | null;
  day: number;
  count: ReturnType<typeof countAudience>[number];
  stepProps: ReturnType<typeof useGroup<Group>>["stepProps"];
}

/** What each formula expects on a day, beside the dots that can be counted. */
export function Formulas(props: Props) {
  const { settings, day, count, stepProps } = props;
  const now = on(day, props.now);
  const then = props.then ? on(day, props.then) : undefined;
  const group = (name: "joined" | "daily" | "monthly") => ({
    result: people(now[name]),
    change: then && peopleChange(now[name], then[name]),
    ...stepProps(name),
  });
  const a = term("a", String(settings.arrivals));
  const K = term("K", settings.invites.toFixed(2));
  const factor = arrivalsFactor(settings.moments, day);
  // A moment multiplies them all: a campaign, or the end of one.
  const moment = (text: string) =>
    factor === 1 ? text : `(${text}) \\times ${factor}`;

  return (
    <>
      <Step
        name="New users"
        latex={`N_{${day}} = ${term("a")} + ${term("K")}\\,N_{${day - INVITE_DAYS}} = ${moment(`${a} + ${K} \\times ${now.inviters.toFixed(1)}`)}`}
        color={TODAY}
        {...group("joined")}
      >
        <Count>{count.joined}</Count> signed up today
      </Step>
      <Step
        name="DAU"
        latex={`\\sum_{j=0}^{${day}} N_{${day}-j}\\,R_j = \\underbrace{${tex(now.joined)}}_{\\text{new}} + \\underbrace{${tex(now.daily - now.joined)}}_{\\text{retained}}`}
        color={TODAY}
        {...group("daily")}
      >
        <Count>{count.daily}</Count> active today, <Count>{count.joined}</Count>{" "}
        of them new
      </Step>
      <Step
        name="MAU"
        latex={`\\sum_{j=0}^{${day}} N_{${day}-j}\\,A_j = \\underbrace{${tex(now.joinedThisMonth)}}_{\\text{joined this month}} + \\underbrace{${tex(now.monthly - now.joinedThisMonth)}}_{\\text{joined before}}`}
        color={MONTHLY}
        {...group("monthly")}
      >
        <Count>{count.monthly}</Count> active in the last 30 days
      </Step>
      <Step
        name="Stickiness"
        latex={`\\dfrac{\\text{DAU}}{\\text{MAU}} = \\dfrac{${tex(now.daily)}}{${tex(now.monthly)}}`}
        color={TODAY}
        result={percent(now.stickiness)}
        change={then && change(now.stickiness, then.stickiness)}
        {...stepProps("stickiness")}
      >
        <Count>{count.daily}</Count> of <Count>{count.monthly}</Count> ={" "}
        <Count>{percent(count.daily / count.monthly)}</Count>
      </Step>
    </>
  );
}
