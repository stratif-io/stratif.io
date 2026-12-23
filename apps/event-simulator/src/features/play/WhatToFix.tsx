import { amount } from "@/features/shared/format";
import type { Scenario } from "@/features/shared/scenario";
import { conversionOf, withNext } from "@/model/journey";

const EFFORT = 0.1;

interface Props {
  scenario: Scenario;
  /** Active users of the day. */
  daily: number;
}

/** The same effort on each step does not bring the same result. */
export function WhatToFix({ scenario: { journey, sessions }, daily }: Props) {
  const gains = journey
    .slice(0, -1)
    .map((step, i) => {
      const better = journey.map((other) =>
        other === step
          ? withNext(step, Math.min(1, step.next + EFFORT))
          : other,
      );
      const gain = conversionOf(better) - conversionOf(journey);
      return {
        name: `${step.event} to ${journey[i + 1].event}`,
        gain: gain * daily * sessions,
      };
    })
    .sort((a, b) => b.gain - a.gain);
  const best = gains[0]?.gain || 1;

  return (
    <section className="text-sm">
      <h2 className="font-semibold">Which step to work on first</h2>
      <p className="mt-1 text-muted-foreground">
        Ten more points on one step, all else equal. The same effort does not
        pay the same everywhere.
      </p>
      <ol className="mt-2 space-y-1.5">
        {gains.map(({ name, gain }) => (
          <li key={name}>
            <span className="flex justify-between gap-3">
              <span className="truncate">{name}</span>
              <span className="font-medium">+{amount(gain)} a day</span>
            </span>
            <span
              aria-hidden
              className="block h-1.5 rounded-r bg-primary"
              style={{ width: `${(gain / best) * 100}%` }}
            />
          </li>
        ))}
      </ol>
    </section>
  );
}
