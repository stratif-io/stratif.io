import { LEFT, LOYAL } from "@/features/shared/colors";
import { change, percent } from "@/features/shared/format";
import { Count, Step } from "@/features/shared/Step";
import { term, tex } from "@/features/shared/tex";
import type { useGroup } from "@/features/shared/useGroup";
import {
  leavingAfter,
  staying,
  type RetentionSettings,
} from "@/model/retention";
import type { countUsers } from "@/model/users";
import type { Group } from "./Crowd";

const share = (counted: number, outOf: number) =>
  outOf > 0 ? percent(counted / outOf) : "—";

function compute(settings: RetentionSettings, day: number) {
  const survival = staying(settings, day);
  return {
    churn: leavingAfter(settings, day - 1),
    survivalBefore: survival[day - 1],
    survival: survival[day],
    retention: survival[day] * settings.activity,
  };
}

interface Props {
  settings: RetentionSettings;
  before: RetentionSettings | null;
  day: number;
  count: ReturnType<typeof countUsers>;
  size: number;
  stepProps: ReturnType<typeof useGroup<Group>>["stepProps"];
}

/** What each formula expects on a day, beside the dots that can be counted. */
export function Formulas({
  settings,
  before,
  day,
  count,
  size,
  stepProps,
}: Props) {
  const now = compute(settings, day);
  const then = before ? compute(before, day) : undefined;
  const m = term("m", settings.leaveFirstDay.toFixed(2));
  const h = term("h", settings.difference.toFixed(2));
  const alike = term("h", (1 - settings.difference).toFixed(2));

  const group = (name: Group) => ({
    result: percent(now[name]),
    change: then && change(now[name], then[name]),
    ...stepProps(name),
  });

  return (
    <>
      <Step
        name="Churn"
        latex={`c_{${day}} = \\dfrac{${term("m")}\\,(1-${term("h")})}{(1-${term("h")}) + ${term("h")}\\,(k-1)} = \\dfrac{${m} \\times ${alike}}{${alike} + ${h} \\times ${day - 1}}`}
        color={LEFT}
        {...group("churn")}
      >
        <Count>{count.left}</Count> left today, of the{" "}
        <Count>{count.before}</Count> here yesterday ={" "}
        <Count>{share(count.left, count.before)}</Count>
      </Step>
      <Step
        name="Survival"
        latex={`S_{${day}} = S_{${day - 1}}\\,(1-c_{${day}}) = ${tex(now.survivalBefore)} \\times ${tex(1 - now.churn)}`}
        color={LOYAL}
        {...group("survival")}
      >
        <Count>{count.here}</Count> still here, of <Count>{size}</Count> ={" "}
        <Count>{share(count.here, size)}</Count>
      </Step>
      <Step
        name="Retention"
        latex={`R_{${day}} = S_{${day}} \\times ${term("p")} = ${tex(now.survival)} \\times ${term("p", tex(settings.activity, 0))}`}
        color="hsl(var(--primary))"
        {...group("retention")}
      >
        <Count>{count.active}</Count> active today, of <Count>{size}</Count> ={" "}
        <Count>{share(count.active, size)}</Count>
      </Step>
    </>
  );
}
