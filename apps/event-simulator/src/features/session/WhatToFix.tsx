import { people } from "@/features/shared/format";
import type { Scenario } from "@/features/shared/scenario";
import { readJourney } from "@/model/journey";
import type { Expected } from "./SessionPage";

const EFFORT = 0.1;

interface Props {
  scenario: Scenario;
  now: Expected;
  day: number;
}

/** The same effort on each step does not bring the same result. */
export function WhatToFix({
  scenario: { journey, sessions },
  now,
  day,
}: Props) {
  const gains = journey
    .slice(0, -1)
    .map((step, i) => {
      const better = journey.map((other) =>
        other === step
          ? { ...other, next: Math.min(1, step.next + EFFORT) }
          : other,
      );
      const { reach } = readJourney(better);
      const gain = reach[reach.length - 1] - now.conversion;
      return {
        name: `${step.event} to ${journey[i + 1].event}`,
        gain: gain * now.daily[day] * sessions,
      };
    })
    .sort((a, b) => b.gain - a.gain);
  const best = gains[0]?.gain || 1;

  return (
    <section className="border-t px-2.5 pt-2 text-sm">
      <h2 className="font-semibold">Which step to work on first</h2>
      <p className="mt-1 text-muted-foreground">
        Ten more points on one step, all else equal. The hardest step brings the
        most.
      </p>
      <ol className="mt-2 space-y-1.5">
        {gains.map(({ name, gain }) => (
          <li key={name}>
            <span className="flex justify-between gap-3">
              <span className="truncate">{name}</span>
              <span className="font-medium">+{people(gain)} a day</span>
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
