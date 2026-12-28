import { count, percent } from '@stratif-io/design-system'
import { didEvent, doEvent, eventName, people, verbOf } from '@/lib/words'
import type { FunnelGoing, FunnelStepData } from '@/types'
import { isAgain, type Step } from './steps'

type Row = Pick<FunnelStepData, 'event' | 'users' | 'optional' | 'went_on'>

/**
 * Where people stop on the way from the first step to the last. `by` is the end of a period that is
 * over, " by Nov 30": some of them may have gone on later.
 */
export function funnelOf(rows: (Row & Pick<FunnelStepData, 'occurrences'>)[], by = '') {
  let line = 0 // how many did the last step that nobody can skip
  const steps = rows.map(({ event, users, occurrences, optional, went_on }, k) => {
    /** People who did the step before, and not this one. Nobody stops for skipping one. */
    const lost = k && !optional ? line - users : 0
    if (!optional) line = users
    /** `times`: how many times it was done, whoever did it. */
    return { name: event, users, lost, times: occurrences, optional, went_on }
  })
  const lost = Math.max(...steps.map((step) => step.lost))
  const worst = lost > 0 ? steps.findIndex((step) => step.lost === lost) : -1
  return { steps, worst, ...say(rows, lost, worst, by) }
}

export type Funnel = ReturnType<typeof funnelOf>

export const goingOf = (steps: Pick<Row, 'users' | 'went_on'>[]): FunnelGoing => ({
  users: steps.map(({ users }) => users),
  went_on: steps.map(({ went_on }) => went_on ?? null),
})

export interface Count {
  name: string
  users: number
  /** How many could do it: those who did the step before. */
  of?: number
  /** The place of this step. */
  step?: number
}

/** The counts of a table: each step, and who went on with and without one that people can skip. */
export function countsOf(steps: Step[], { users, went_on }: FunnelGoing): Count[] {
  let line = 0 // the place of the last step that nobody can skip
  return steps.flatMap(({ name, optional }, step) => {
    const done = { name, users: users[step], of: step ? users[line] : undefined, step }
    if (!optional) line = step
    if (!optional) return done
    const next = steps[step + 1].name
    const through = went_on?.[step] ?? 0
    return [
      done,
      { name: `${name}, then ${next}`, users: through, of: users[step] },
      { name: `${next} without ${name}`, users: users[step + 1] - through, of: users[line] },
    ]
  })
}

export const shareOf = (part: number, whole = 0) => percent(whole ? part / whole : 0)

/** "20% go", "nobody goes". */
const go = (share: string) =>
  ({ '0%': 'nobody goes', '100%': 'everybody goes' })[share] ?? `${share} go`

/** "58 of 100 go all the way, 58%". */
export function goAllTheWay(users: number[], decimals?: number) {
  const [started, finished] = [users[0], users[users.length - 1]]
  const share = percent(started ? finished / started : 0, decimals)
  return `${count(finished)} of ${count(started)} ${finished === 1 ? 'goes' : 'go'} all the way, ${share}`
}

/** " again" for a step that people have already done. */
export function againAt(rows: Pick<Row, 'event' | 'optional'>[], at: number) {
  const steps = rows.map(({ event, optional }) => ({ name: event, optional }))
  return isAgain(steps, at) ? ' again' : ''
}

/**
 * What comes after a step that people can skip, the first one: "After “Refused”, 20% go on to
 * “Paid”". Those who go without it are not to compare: many had no time to meet it.
 */
export function asideOf(rows: Row[]) {
  const at = rows.findIndex(({ optional }) => optional)
  if (at < 0) return null
  const { event, users, went_on = 0 } = rows[at]
  const again = againAt(rows, at)
  if (!users) return { says: `Nobody ${didEvent(event)}${again} on the way` }
  const next = `${eventName(rows[at + 1].event)}${againAt(rows, at + 1)}`
  return {
    says: `After ${eventName(event)}${again}, ${go(shareOf(went_on, users))} on to ${next}`,
    some: `${count(went_on)} of ${people(users)}`,
  }
}

/** Where people stop: before "“Paid”", or before "doing “Paid” again". */
function beforeStep(rows: Row[], at: number) {
  const { event } = rows[at]
  const again = againAt(rows, at)
  return again ? `${verbOf(event, 'do')}ing ${eventName(event)}${again}` : eventName(event)
}

function stopped(rows: Row[], lost: number, worst: number, by: string) {
  const { event } = rows[worst]
  const again = againAt(rows, worst)
  if (by) return `did not go on to ${again ? `${doEvent(event)}${again}` : eventName(event)}${by}`
  return `${lost === 1 ? 'stops' : 'stop'} before ${beforeStep(rows, worst)}`
}

function say(rows: Row[], lost: number, worst: number, by: string) {
  const { users } = goingOf(rows)
  if (!users[0])
    return {
      title: `Nobody ${didEvent(rows[0].event)} here`,
      detail: 'Take a longer period, fewer conditions, or another first step.',
    }
  const aside = asideOf(rows)
  const end = `${goAllTheWay(users, aside ? 0 : 1)}.`
  if (aside?.some) return { title: aside.says, detail: `That is ${aside.some}. ${end}` }

  const title =
    worst < 0 ? 'Everybody goes all the way' : `${people(lost)} ${stopped(rows, lost, worst, by)}`
  if (aside) return { title, detail: `${aside.says}. ${end}` }
  if (worst < 0) return { title, detail: `${people(users[0])} did every step.` }
  const share = percent(lost / (lost + users[worst]))
  return { title, detail: `That is ${share} of those who got that far. ${end}` }
}
