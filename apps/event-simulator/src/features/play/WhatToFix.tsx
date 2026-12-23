import { change } from "@/features/shared/format";
import type { Scenario } from "@/features/shared/scenario";
import { conversionOf, withNext } from "@/model/journey";

const EFFORT = 0.1;

/** The same effort on each step does not bring the same result. */
export function WhatToFix({ journey }: Pick<Scenario, "journey">) {
  const gains = journey
    .slice(0, -1)
    .map((step, i) => {
      const better = journey.map((other) =>
        other === step
          ? withNext(step, Math.min(1, step.next + EFFORT))
          : other,
      );
      return {
        name: `${step.event} to ${journey[i + 1].event}`,
        gain: conversionOf(better) - conversionOf(journey),
      };
    })
    .sort((a, b) => b.gain - a.gain);
  const best = gains[0]?.gain || 1;

  return (
    <section className="text-sm">
      <h2 className="font-semibold">Which step to work on first</h2>
      <p className="mt-1 text-muted-foreground">
        What conversion gains from ten more points on one step. The same effort
        does not pay the same everywhere.
      </p>
      <ol className="mt-2 space-y-1.5">
        {gains.map(({ name, gain }) => (
          <li key={name}>
            <span className="flex justify-between gap-3">
              <span className="min-w-0 break-words">{name}</span>
              <span className="shrink-0 font-medium">{change(gain, 0)}</span>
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
