import type { Value } from '@/features/question/hooks/useWarehouse'

const FEW = 4
const RARE = 0.01 // of the people who do the most common event

/**
 * A funnel to start with. What people do once or twice marks a way forward, what they do every
 * day does not: the events done the fewest times, from the most common to the rarest.
 */
export function suggestSteps(events: Value[]): string[] {
  const most = Math.max(...events.map(({ people }) => people))
  const steps = events
    .filter(({ people }) => people >= RARE * most)
    .sort((a, b) => a.events / a.people - b.events / b.people)
    .slice(0, FEW)
    .sort((a, b) => b.people - a.people)
  return steps.length > 1 ? steps.map(({ name }) => name) : []
}
