import { MathFormula } from "@/lib/math/MathFormula";
import type { RetentionSettings } from "@/model/retention";
import { averageLeaving, loyaltyShape, type User } from "@/model/users";
import { GONE, loyaltyColor } from "@/features/shared/colors";
import { percent, wholePercent } from "@/features/shared/format";

const BINS = 20;

function histogram(users: User[]): number[] {
  const bins = new Array<number>(BINS).fill(0);
  for (const { leaving } of users) {
    bins[Math.min(BINS - 1, Math.floor(leaving * BINS))]++;
  }
  return bins;
}

interface Props {
  settings: RetentionSettings;
  users: User[];
  day: number;
}

/** The chance of leaving of each user: all of them, and those still here. */
export function Loyalty({ settings, users, day }: Props) {
  const { leaveFirstDay, difference } = settings;
  const alike = difference === 0 || leaveFirstDay === 0;
  const all = histogram(users);
  const here = histogram(users.filter((user) => user.lifetime > day));
  const highest = Math.max(...all);
  const { a, b } = loyaltyShape(settings);

  return (
    <section className="border-t px-2.5 pt-2 text-sm">
      <h2 className="font-semibold">
        {alike ? "Why churn never slows down" : "Why churn slows down"}
      </h2>
      <p className="mt-1 text-muted-foreground">
        {alike ? (
          <>
            All dots have the same chance of leaving:{" "}
            <MathFormula
              latex={`\\theta = \\htmlClass{term-m}{${(leaveFirstDay * 100).toFixed(0)}\\%}`}
            />
            .
          </>
        ) : (
          <>
            Each dot has its own chance of leaving,{" "}
            <MathFormula
              latex={`\\theta \\sim \\mathrm{Beta}(${a.toFixed(2)},\\,${b.toFixed(2)})`}
            />
            . Average:{" "}
            <strong className="text-foreground">
              {wholePercent(leaveFirstDay)}
            </strong>{" "}
            at sign-up,{" "}
            <strong className="text-foreground">
              {percent(averageLeaving(users, day))}
            </strong>{" "}
            among those still here.{" "}
            <a
              className="underline underline-offset-4 hover:text-foreground"
              href="https://www.brucehardie.com/papers/021/"
            >
              Fader and Hardie&apos;s model
            </a>
          </>
        )}
      </p>
      <div className="mt-1 flex h-12 items-end gap-0.5 border-b" aria-hidden>
        {all.map((total, i) => (
          <div
            key={i}
            className="flex flex-1 flex-col justify-end"
            style={{
              height: `${(total / highest) * 100}%`,
              background: GONE,
            }}
          >
            <div
              style={{
                height: `${total > 0 ? (here[i] / total) * 100 : 0}%`,
                background: loyaltyColor((i + 0.5) / BINS),
              }}
            />
          </div>
        ))}
      </div>
      <p className="mt-1 flex justify-between text-xs text-muted-foreground">
        <span>0%: loyal</span>
        <span>grey: churned</span>
        <span>100%: leaves at once</span>
      </p>
    </section>
  );
}
