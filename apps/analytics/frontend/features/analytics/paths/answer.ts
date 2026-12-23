import { count, percent } from '@stratif-io/design-system'
import type { Value } from '@/features/question/hooks/useWarehouse'
import { people } from '@/lib/words'
import type { PathAnalysisData } from '@/types'
import type { PathsQuestion } from './question'

export interface Way {
  steps: string[]
  people: number
  /** Some people take it again. */
  times: number
  /** From the first step to the last, on average. Not every warehouse says it. */
  seconds: number | null
}

type Row = Pick<
  PathAnalysisData,
  'path' | 'unique_users' | 'occurrence_count' | 'avg_time_to_complete'
>

/** The ways the server found, the ones that most people take first. */
export const waysOf = (rows: Row[]): Way[] =>
  rows
    .map((row) => ({
      steps: row.path.split(' -> '),
      people: Number(row.unique_users),
      times: Number(row.occurrence_count),
      seconds: row.avg_time_to_complete === null ? null : Number(row.avg_time_to_complete),
    }))
    .sort((a, b) => b.people - a.people || b.times - a.times)

export const sum = (counts: number[]) => counts.reduce((all, one) => all + one, 0)
const timesOf = (ways: Way[]) => sum(ways.map(({ times }) => times))

export type Counts = Pick<Value, 'events' | 'people'>
export const isOnce = ({ events, people }: Counts) => events === people

/** There may be more ways than we asked for. */
export const isCut = (ways: Way[], { top }: PathsQuestion) => ways.length >= top

const SHARED = 0.6 // of the times. Below, a step is not what these ways have in common

/**
 * The step that sets these ways apart: common on them, rare among everybody else. The events are
 * those of the year, which we already know: the server is not asked again.
 */
function commonStep(ways: Way[], { start, end }: PathsQuestion, events: Value[]) {
  const all = timesOf(ways)
  const everybody = Math.max(1, ...events.map(({ people }) => people))
  const steps = new Set(ways.flatMap(({ steps }) => steps.slice(1, -1)))
  return [...steps]
    .filter((step) => step !== start && step !== end)
    .map((name) => {
      const times = timesOf(ways.filter(({ steps }) => steps.includes(name)))
      const usual = (events.find((event) => event.name === name)?.people ?? 0) / everybody
      return { name, times, apart: times / all - usual }
    })
    .filter(({ times }) => times > SHARED * all)
    .sort((a, b) => b.apart - a.apart)[0]
}

/** What the ways from one event to another have in common. */
export function listOf(ways: Way[], question: PathsQuestion, events: Value[]) {
  const { start, end, most } = question
  if (!ways.length)
    return {
      common: null,
      title: `Nobody goes from one to the other in ${most} steps`,
      detail: 'Allow more steps, or a longer period.',
    }

  const all = timesOf(ways)
  const cut = isCut(ways, question)
  // Those who do one of the ends again can take several ways: only times add up.
  const ends = events.filter(({ name }) => name === start || name === end)
  const isPeople = ends.every(isOnce) && !cut
  const say = (times: number, how: string) =>
    isPeople
      ? `${count(times)} of ${people(all)} ${times === 1 ? 'goes' : 'go'} ${how}`
      : `People go ${how} ${percent(times / all)} of the time`

  const straight = timesOf(ways.filter(({ steps }) => steps.length === 2))
  const common = commonStep(ways, question, events)
  let title = `${isPeople ? people(all) : `${count(all)} times`}, ${ways.length} different ways`
  if (straight > SHARED * all) title = say(straight, 'straight from one to the other')
  else if (common) title = say(common.times, `through “${common.name}”`)

  const [lead, first] =
    ways.length === 1 ? ['One way leads', 'It'] : [`${ways.length} ways lead`, 'The first one']
  return {
    common: common?.name ?? null,
    title,
    detail:
      `${cut ? `This counts the ${ways.length} most common ways` : lead} ` +
      `from “${start}” to “${end}” in ${most} steps or fewer, counting every event. ` +
      `${first} is taken by ${people(ways[0].people)}.`,
  }
}
