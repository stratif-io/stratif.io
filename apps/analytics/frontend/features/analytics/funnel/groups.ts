import { count } from '@stratif-io/design-system'
import { valueName, type Property } from '@/lib/conditions'
import { having } from '@/lib/thread'
import { capital, doEvent, eventName, people } from '@/lib/words'
import type { FunnelGoing, FunnelGroup, FunnelStepData, PathFunnelResponse } from '@/types'
import { againAt, asideOf, goAllTheWay, goingOf, shareOf } from './answer'

type Asked = Required<Pick<PathFunnelResponse, 'groups' | 'others' | 'compared' | 'apart'>> & {
  by: Property
  data: Pick<FunnelStepData, 'event' | 'users' | 'optional' | 'went_on'>[]
}

/**
 * How far each group goes, and what sets one of them apart: the one that is looked at, else the one
 * that stops more, or less, than the others.
 */
export function groupsOf(asked: Asked, looked: string | null) {
  const { by, data, groups, others, apart } = asked
  const named = groups.map((group) => ({ ...group, name: valueName(by, group.value) }))
  const chosen = named.find(({ value }) => (value ?? '') === looked)
  const told = apart.find(({ group }) => !chosen || group === chosen.value)
  const about = chosen ?? named.find(({ value }) => value === told?.group)
  const isAlone = named.length === 1 && !others
  return {
    ...(about && !isAlone ? tell(data, about, by, told) : plain(asked, isAlone ? named[0] : null)),
    by,
    groups: named,
    rest: others ?? undefined,
    chosen,
    mark: about?.name,
  }
}

export type Groups = ReturnType<typeof groupsOf>

/** How many of those who did a step got to another one. */
const between = ({ users, went_on }: FunnelGoing, from: number, to: number) =>
  shareOf(went_on?.[from] ?? users[to], users[from])

/** How far the others go: everybody, but not these people. */
const without = (some: FunnelGoing, all: FunnelGoing): FunnelGoing => ({
  users: all.users.map((users, k) => users - some.users[k]),
  went_on: all.went_on?.map((users, k) => users && users - (some.went_on?.[k] ?? 0)),
})

const LIKE = 'like the others'

/** What sets this group apart, or how many of its people go all the way. */
function tell(
  steps: Asked['data'],
  { value, ...group }: FunnelGroup,
  by: Property,
  told?: Asked['apart'][number]
) {
  const others = without(group, goingOf(steps))
  const last = steps.length - 1
  const [from, to] = told ? [told.from_step - 1, told.to_step - 1] : [0, last]
  const isWhole = to - from === last
  const beside = (from: number, to: number) => {
    const usual = between(others, from, to)
    return between(group, from, to) === usual ? LIKE : `against ${usual} of the others`
  }
  const [start, end] = [steps[from].event, steps[to].event]
  const goThere = start === end ? doEvent(end) : `go from ${eventName(start)} to ${eventName(end)}`
  const go = isWhole && last > 1 ? 'go all the way' : `${goThere}${againAt(steps, to)}`
  const { users } = group
  const compared = beside(from, to)
  // Somebody looks at a group that the page would not have named.
  const isClear = told || compared === LIKE
  return {
    title: `${capital(having(by, value))}, ${between(group, from, to)} ${go}, ${compared}`,
    detail: isWhole
      ? `That is ${count(users[last])} of ${people(users[0])}.${isClear ? '' : ' It is not a clear difference.'}`
      : `${goAllTheWay(users)}, ${beside(0, last)}.`,
  }
}

/** No group is far from the others, or everybody is in the same one. */
function plain({ by, data, groups, compared }: Asked, only: FunnelGroup | null) {
  const { users } = goingOf(data)
  const aside = asideOf(data)
  const end = `${aside ? `${aside.says}. ` : ''}${goAllTheWay(users)}.`
  if (only) {
    const known = `Everybody starts ${having(by, only.value)}`
    return {
      title: only.value === null ? `Nobody starts with a known ${by.label}` : known,
      detail: end,
    }
  }
  if (compared || !groups.length)
    return { title: `${capital(by.label)} makes no clear difference`, detail: end }
  const known = groups.find(({ value }) => value !== null)
  const most = known
    ? `The most common one has ${count(known.users[0])} of ${people(users[0])}. `
    : ''
  return { title: `Too few people to compare by ${by.label}`, detail: `${most}${end}` }
}
