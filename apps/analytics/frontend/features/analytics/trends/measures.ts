import { count } from '@stratif-io/design-system'
import { allOf, inSentence, type Property } from '@/lib/conditions'

/** What a trend can count. */
export interface Measure {
  /** What the server calls it: "count_events", "avg:price". */
  value: string
  /** Its column in the answer: "avg_price". */
  column: string
  /** The words around it: "How many {events} per week", "What is the {average price} per week". */
  before: string
  word: string
  /** The same for a single one. */
  one?: string
  note?: string
  group?: string
  /**
   * An event happens once, in one place: the parts of a count add up. A person can be in several
   * of them, and an average is never a sum.
   */
  adds: 'always' | 'maybe' | 'never'
  /** A number of things, or the height of something. */
  isLevel: boolean
  format: (value: number) => string
}

const number = (value: number) => value.toLocaleString('en-US', { maximumFractionDigits: 2 })

export const EVENTS: Measure = {
  value: 'count_events',
  column: 'count_events',
  before: 'How many',
  word: 'events',
  one: 'event',
  note: 'every row of the table',
  adds: 'always',
  isLevel: false,
  format: count,
}
export const PEOPLE: Measure = {
  value: 'unique_users',
  column: 'unique_users',
  before: 'How many',
  word: 'people',
  one: 'person',
  note: 'each person once',
  adds: 'maybe',
  isLevel: false,
  format: count,
}

const LEVELS: Record<string, string> = {
  avg: 'average',
  sum: 'total',
  min: 'smallest',
  max: 'largest',
}

const level = (aggregate: string, name: string, label: string): Measure => ({
  value: `${aggregate}:${name}`,
  column: `${aggregate}_${name}`,
  before: 'What is the',
  word: `${LEVELS[aggregate]} ${label}`,
  group: 'Numbers',
  adds: aggregate === 'sum' ? 'always' : 'never',
  isLevel: true,
  format: number,
})

const different = (name: string, label: string): Measure => ({
  value: `count_distinct:${name}`,
  column: `count_distinct_${name}`,
  before: 'How many',
  word: allOf(label).replace('all', 'different'),
  group: 'Different values',
  adds: 'never',
  isLevel: false,
  format: count,
})

/** "1,204 events", "an average price of 12". */
export function saidMeasure({ isLevel, word, one, format }: Measure, value: number): string {
  if (isLevel) return `${/^[aeiou]/.test(word) ? 'an' : 'a'} ${word} of ${format(value)}`
  return `${format(value)} ${(value === 1 && one) || word}`
}

/** Everything that this warehouse lets us count. */
export function measuresOf(
  numbers: { value: string; label: string }[],
  properties: Property[]
): Measure[] {
  return [
    EVENTS,
    PEOPLE,
    ...numbers.flatMap(({ value, label }) =>
      Object.keys(LEVELS).map((aggregate) => level(aggregate, value, inSentence(label)))
    ),
    ...properties
      .filter(({ name }) => name !== 'user_id')
      .map(({ name, label }) => different(name, label)),
  ]
}

/** The measure of an address, even before we know everything there is to count. */
export function measureNamed(value: string | null, known: Measure[]): Measure {
  const found = known.find((measure) => measure.value === value)
  const [aggregate, name] = value?.split(':') ?? []
  if (found || !name) return found ?? EVENTS
  const label = name.replace(/_/g, ' ')
  return aggregate in LEVELS ? level(aggregate, name, label) : different(name, label)
}
