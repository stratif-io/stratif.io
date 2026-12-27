import { count, percent } from '@stratif-io/design-system'
import { didEvent, eventName, people } from '@/lib/words'
import type { FunnelStepData } from '@/types'

type Row = Pick<FunnelStepData, 'event' | 'users' | 'occurrences'>

/** Where people stop on the way from the first step to the last. */
export function funnelOf(rows: Row[]) {
  const steps = rows.map(({ event, users, occurrences }, k) => ({
    name: event,
    users,
    /** People who did the step before, and not this one. */
    lost: k ? rows[k - 1].users - users : 0,
    /** How many times it was done, whoever did it. */
    times: occurrences,
  }))
  const lost = Math.max(...steps.map((step) => step.lost))
  const worst = lost > 0 ? steps.findIndex((step) => step.lost === lost) : -1
  return { steps, worst, ...say(steps, worst) }
}

export type Funnel = ReturnType<typeof funnelOf>

function say(steps: { name: string; users: number; lost: number }[], worst: number) {
  const started = steps[0].users
  const finished = steps[steps.length - 1].users
  if (!started)
    return {
      title: `Nobody ${didEvent(steps[0].name)} here`,
      detail: 'Take a longer period, fewer conditions, or another first step.',
    }
  if (worst < 0)
    return { title: 'Everybody goes all the way', detail: `${people(started)} did every step.` }

  const { lost, name } = steps[worst]
  const share = percent(lost / steps[worst - 1].users)
  const end = percent(finished / started, 1)
  return {
    title: `${people(lost)} ${lost === 1 ? 'stops' : 'stop'} before ${eventName(name)}`,
    detail: `That is ${share} of those who got that far. ${count(finished)} of ${count(started)} go all the way, ${end}.`,
  }
}
