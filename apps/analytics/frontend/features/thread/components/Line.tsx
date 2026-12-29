import { count, Hill, ThreadLine, type ThreadPart } from '@stratif-io/design-system'
import { Failed } from '@/features/question/components/Failed'
import { propertyNamed } from '@/lib/conditions'
import { iconOf } from '@/lib/icons'
import {
  finding,
  idOf,
  lookId,
  lookName,
  lookOf,
  noteOf,
  opposite,
  propertyOf,
  restName,
  rowName,
  saidLine,
  type About,
} from '@/lib/thread'
import type { Stitch, ThreadRow } from '@/types'
import { useLine } from '../hooks/useLine'
import { useAbout, useThread } from '../hooks/useThread'
import { MoreLooks } from './MoreLooks'

function partOf({ stitch, people, stands_out }: ThreadRow, about: About): ThreadPart {
  return {
    id: idOf(stitch),
    name: rowName(stitch, about),
    icon:
      'is' in stitch ? iconOf(propertyNamed(stitch.is, about.properties), stitch.value) : undefined,
    value: people,
    rest: restName(stitch, about),
    hot: stands_out,
    isLast: 'stopped' in stitch,
  }
}

/** "Nov" for "November", "Sep 14" for "Sep 14 to Sep 20". */
const shortOf = (period: string) =>
  period.replace(/ (to|so) .*/, '').replace(/^([A-Z][a-z]{2})[a-z]+/, '$1')

/** The row that the next line goes on with. An address can ask for one that is not there. */
function keptOf(rows: ThreadRow[], next: Stitch, people: number | null, about: About) {
  const has = (stitch: Stitch) => rows.some((row) => idOf(row.stitch) === idOf(stitch))
  // Those who did not come back have a row of their own.
  const isRest = Boolean(next.not) && !has(next) && Boolean(restName(opposite(next), about))
  const stitch = isRest ? opposite(next) : next
  const row = { stitch, people: people ?? 0, others: null, stands_out: false }
  return {
    rows: has(stitch) ? rows : [...rows, row],
    kept: { id: idOf(stitch), value: people, isRest },
  }
}

/** The people at the end of the first `length` stitches, and what can be said of them. */
export function Line({ length }: { length: number }) {
  const { thread, look: asked, follow, open } = useThread()
  const about = useAbout()
  const stitches = thread.slice(0, length)
  const [stitch, next] = [stitches.at(-1), thread.at(length)]
  const wanted = next ? lookOf(next) : asked
  const { people, above, line, query } = useLine(stitches, propertyOf(wanted))
  // The next line may be the first to know how many people it keeps.
  const after = useLine(next ? [...stitches, next] : stitches)

  const looks = line?.looks ?? []
  const isAsked = looks.some((look) => lookId(look) === wanted)
  const look = looks.find((one) => (isAsked ? lookId(one) === wanted : one.first))
  // A property that is on its way has its place already.
  const isComing = propertyOf(wanted) !== null && !isAsked
  const shown = isComing || !line ? undefined : look
  // It is folded before its number is there. When there is none, another row can be chosen.
  const goesOn = next && (after.people !== null || !after.query.error)
  const { rows, kept } = goesOn
    ? keptOf(shown?.rows ?? [], next, after.people, about)
    : { rows: shown?.rows ?? [], kept: undefined }

  const tabs = looks.map((one) => ({ id: lookId(one), name: lookName(one, about) }))
  if (isComing && line)
    tabs.push({
      id: wanted!,
      name: lookName({ property: propertyOf(wanted)! } as never, about),
    })
  const left = above !== null && people !== null ? above - people : 0
  const keep = (id: string, isRest: boolean) => {
    const { stitch } = rows.find((row) => idOf(row.stitch) === id)!
    follow([...stitches, isRest ? opposite(stitch) : stitch])
  }
  const parts = rows.map((row) => partOf(row, about))

  return (
    <ThreadLine
      value={people}
      said={saidLine(stitches, people ?? 0, about)}
      others={
        stitch && left > 0
          ? {
              label: left === 1 ? 'The other one' : `The ${count(left)} others`,
              onSelect: () => follow([...stitches.slice(0, -1), opposite(stitch)]),
            }
          : undefined
      }
      looks={tabs}
      look={isComing ? wanted! : look ? lookId(look) : ''}
      onLook={open}
      more={
        line && <MoreLooks known={looks.flatMap(({ property }) => property ?? [])} onLook={open} />
      }
      finding={
        query.error ? '' : shown && line ? finding(shown, line, about, stitches, next) : null
      }
      parts={query.error ? [] : shown ? parts : kept ? parts : null}
      figure={
        query.error ? (
          <Failed query={query} />
        ) : shown?.kind === 'time' && shown.rows.length > 1 ? (
          <Hill
            points={parts.map((part) => ({ ...part, short: shortOf(part.name) }))}
            onSelect={(id) => keep(id, false)}
            className="mt-2"
          />
        ) : undefined
      }
      note={shown && noteOf(shown, people ?? 0)}
      kept={kept}
      onKeep={keep}
      onResume={() => follow(stitches, next && lookOf(next))}
      old={query.isPlaceholderData}
    />
  )
}
