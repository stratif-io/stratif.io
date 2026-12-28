import type { Behind, Granularity } from '@/types'
import { bucketNames } from './buckets'
import { propertyNamed, saidValues, type Property } from './conditions'
import type { About } from './thread'
import { didEvent, doEvent, eventName } from './words'

/**
 * What a thread says of the people behind a number of an analysis: "first came from google.com",
 * "did “export” during 3 different weeks". The server gives the sentence, with its words between
 * braces, and what is around some of them depends on what they are.
 */
const PLACES = /did \{(\w+)\}|came \{row\}|\{row\} different \{unit\}s|\{(\w+)\}/g
const DAY = /^\d{4}-\d{2}-\d{2}$/
/** When only some events count, to come is to do one of them. */
const COMING: [RegExp, string][] = [
  [/^came back /, '{done} again '],
  [/^came /, '{done} '],
  [/^did not come /, '{undone} '],
]

export function saidBehind(
  { analysis: id, count, row, words = {}, unit = 'day', filters = {} }: Behind,
  { analyses, properties, now }: About
): string {
  const analysis = analyses.find((one) => one.id === id)
  const said = analysis?.people[count]
  if (!said) return 'were counted there'

  const by = Object.keys(analysis.words).find((name) => analysis.words[name].kind === 'property')
  const name = row && DAY.test(row) ? unitNamed(row, unit, now) : row
  const only = filters.event_name?.split('|')
  const sentence = only ? COMING.reduce((text, [from, to]) => text.replace(from, to), said) : said
  return sentence.replace(PLACES, (place, event?: string, word?: string) => {
    if (event) {
      const done = event === 'row' ? row : words[event]
      return done ? didEvent(done) : 'came'
    }
    if (place.startsWith('came'))
      return by ? came(propertyNamed(words[by], properties), row) : `came ${name}`
    if (word === 'unit') return unit
    if (only && word === 'done') return didOne(only)
    if (only && word === 'undone') return didNone(only)
    if (word && word !== 'row') return eventName(words[word])
    if (word) return `${name}`
    return row === '1' ? `a single ${unit}` : `${row} different ${unit}s`
  })
}

const isLong = ({ length }: string[]) => length > 2
const didOne = (events: string[]) =>
  isLong(events) ? `did one of ${events.length} events` : events.map(didEvent).join(' or ')
const didNone = (events: string[]) =>
  isLong(events)
    ? `did none of ${events.length} events`
    : `did not ${events.map(doEvent).join(' or ')}`

/** "came from google.com", "came with plan Team", "saw /demo": how somebody starts. */
function came(property: Property, value: string | null): string {
  const { name, category, label } = property
  if (name === 'event_name' && value) return didEvent(value)
  const from = { marketing: 'from', geography: 'from', device: 'on' }[category]
  if (value !== null)
    return `came ${from ?? `with ${label}`} ${saidValues(property, [value]).words}`
  if (!from) return `came with no known ${label}`
  return `came ${category === 'marketing' ? 'directly or ' : ''}${from} an unknown ${label}`
}

/** "in the week of Dec 7", "on Apr 21, 2025", "in December". */
function unitNamed(first: string, unit: Granularity, now: Date): string {
  const [name] = bucketNames([first], unit).labels
  const year = first.slice(0, 4)
  const isSaid = name.includes(year) || year === String(now.getFullYear())
  const before = unit === 'day' ? 'on' : unit === 'week' ? 'in the' : 'in'
  return `${before} ${name}${isSaid ? '' : unit === 'month' ? ` ${year}` : `, ${year}`}`
}
