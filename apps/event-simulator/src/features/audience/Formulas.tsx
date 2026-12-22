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
  activeUsers,
  INVITE_DAYS,
  MONTH,
  newUsers,
  type AudienceSettings,
  type countAudience,
} from "@/model/audience";
import type { Group } from "./AudienceCrowd";
import { MONTHLY, TODAY } from "./colors";

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const tex = (count: number) => people(count).replace(",", "{,}");

function compute(settings: AudienceSettings, day: number) {
  const joined = newUsers(settings, day);
  const { daily, monthly } = activeUsers(settings, day);
  return {
    joined: joined[day],
    inviters: joined[day - INVITE_DAYS] ?? 0,
    joinedThisMonth: sum(joined.slice(-MONTH)),
    daily: daily[day],
    monthly: monthly[day],
    stickiness: daily[day] / monthly[day],
  };
}

interface Props {
  settings: AudienceSettings;
  before: AudienceSettings | null;
  day: number;
  count: ReturnType<typeof countAudience>[number];
  stepProps: ReturnType<typeof useGroup<Group>>["stepProps"];
}

/** What each formula expects on a day, beside the dots that can be counted. */
export function Formulas({ settings, before, day, count, stepProps }: Props) {
  const now = compute(settings, day);
  const then = before ? compute(before, day) : undefined;
  const group = (name: "joined" | "daily" | "monthly") => ({
    result: people(now[name]),
    change: then && peopleChange(now[name], then[name]),
    ...stepProps(name),
  });
  const a = term("a", String(settings.arrivals));
  const K = term("K", settings.invites.toFixed(2));

  return (
    <>
      <Step
        name="New users"
        latex={`N_{${day}} = ${term("a")} + ${term("K")}\\,N_{${day - INVITE_DAYS}} = ${a} + ${K} \\times ${now.inviters.toFixed(1)}`}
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
