import { people, percent, wholePercent } from "@/features/shared/format";
import type { AudienceSettings, countAudience } from "@/model/audience";
import { MONTHLY, TODAY, UNSEEN } from "./colors";

interface Props {
  count: ReturnType<typeof countAudience>[number];
  settings: AudienceSettings;
}

/** MAU still counts users who have left: that is what lowers stickiness. */
export function WhoIsMonthly({ count, settings }: Props) {
  const { daily, monthly, churned } = count;
  const parts = [
    { name: "active today", users: daily, color: TODAY },
    {
      name: "away today",
      users: monthly - daily - churned,
      color: MONTHLY,
    },
    { name: "churned", users: churned, color: UNSEEN },
  ];
  return (
    <section className="border-t px-2.5 pt-2 text-sm">
      <h2 className="font-semibold">Why stickiness is not usage frequency</h2>
      <p className="mt-1 text-muted-foreground">
        Those who stay come {wholePercent(settings.activity)} of{" "}
        {settings.weekend === 1 ? "days" : "weekdays"}. But MAU still counts{" "}
        <strong className="text-foreground">
          {people(churned)} users who have churned
        </strong>{" "}
        this month: {percent(churned / monthly)} of it.
      </p>
      <div className="mt-2 flex h-4 gap-0.5" aria-hidden>
        {parts.map(({ name, users, color }) => (
          <div key={name} style={{ flexGrow: users, background: color }} />
        ))}
      </div>
      <p className="mt-1 flex justify-between text-xs text-muted-foreground">
        {parts.map(({ name, users }) => (
          <span key={name}>
            {people(users)} {name}
          </span>
        ))}
      </p>
    </section>
  );
}
