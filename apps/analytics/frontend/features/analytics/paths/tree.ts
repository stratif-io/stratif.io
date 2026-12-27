import { count, percent, type WayNode } from '@stratif-io/design-system'
import { capital, didEvent, eventName, people, verbOf } from '@/lib/words'
import { sum } from '@/lib/numbers'
import { isCut, isOnce, type Counts, type Way } from './answer'
import { saidPause, type PathsQuestion } from './question'

interface Branch {
  times: number
  /** Of these times, how many went on to nothing we know. */
  stopped: number
  next: Map<string, Branch>
}

const SMALL = 0.022 // of the first event: thinner than a line of text
const OTHERS = 'Other events'

const branch = (times = 0): Branch => ({ times, stopped: 0, next: new Map() })

function branchesOf(ways: Way[], times: number, backwards: boolean): Branch {
  const trunk = branch(times)
  for (const way of ways) {
    let at = trunk
    for (const step of (backwards ? [...way.steps].reverse() : way.steps).slice(1)) {
      if (!at.next.has(step)) at.next.set(step, branch())
      at = at.next.get(step)!
    }
    at.times = way.times
  }
  settle(trunk)
  return trunk
}

/** The way that ends here can come just after those we asked for: as many as go on from it. */
function settle(at: Branch): number {
  const onward = sum([...at.next.values()].map(settle))
  at.times = Math.max(at.times, onward)
  at.stopped = at.times - onward
  return at.times
}

/**
 * What people do after an event, or before it, step by step. It counts times: those who come back
 * go more than one way, and the parts would add up to more people than there are.
 */
export function treeOf(ways: Way[], question: PathsQuestion, root: Counts) {
  const { start, end, most, pause, oneVisit } = question
  const backwards = !start
  const from = (start ?? end)!
  const cut = isCut(ways, question)
  const trunk = branchesOf(ways, root.events, backwards)
  const small = SMALL * root.events

  const stop = (name: string, count: number): WayNode => ({ name, count, next: [], kind: 'stop' })
  const grow = (name: string, { times, stopped, next }: Branch, step: number): WayNode => {
    const all = [...next].map(([name, onward]) => grow(name, onward, step + 1))
    const big = all.filter((node) => node.count >= small).sort((a, b) => b.count - a.count)
    const others = times - stopped - sum(big.map((node) => node.count))
    // Without a step that stands out, the others say nothing: the branch ends here.
    const last: WayNode[] = []
    if (cut) {
      // Some of the rest took a way that is not in our list: we cannot say that they stopped.
      const rest = others + stopped
      if (big.length && rest > small / 3) last.push(stop('The rest', rest))
    } else {
      if (big.length && others) last.push({ name: OTHERS, count: others, next: [] })
      if (step < most && stopped > small / 3)
        last.push(stop(backwards ? 'Nothing before' : 'Nothing more', stopped))
    }
    return { name, count: times, next: [...big, ...last] }
  }
  const tree = grow(from, trunk, 1)

  const [around, go, again, nothing] = backwards
    ? ['before', 'come from', `had already ${verbOf(from, 'done')} it`, 'nothing before it']
    : ['after', 'go to', `${verbOf(from, 'do')} it again`, 'nothing more']
  const once = isOnce(root)
  const first = tree.next.find(({ name, kind }) => !kind && name !== OTHERS)
  const where = `${around} ${eventName(from)}`
  let title = `Nobody does anything ${where}`
  if (ways.length) title = `${capital(where)}, people go many different ways`
  if (first) {
    const share = percent(first.count / tree.count)
    const then = first.name === from ? again : `${go} ${eventName(first.name)}`
    title =
      `${capital(where)}, ` + (once ? `${share} ${then}` : `people ${then} ${share} of the time`)
  }

  const limits = [oneVisit && 'in the same visit', pause && `within ${saidPause(pause)}`]
  const when = limits.filter(Boolean).join(', ') || 'in this period'
  const times = once ? '' : `, ${count(root.events)} times`
  let detail = `${people(root.people)} ${didEvent(from)}${times}.`
  if (trunk.stopped > small / 3)
    detail +=
      ` ${cut ? 'At most ' : ''}${count(trunk.stopped)} ${once ? 'of them' : 'times, they'} ` +
      `did ${nothing} ${when}.`
  return { root: tree, title, detail }
}
