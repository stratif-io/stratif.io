import { useMemo } from 'react'
import { Answer, Life, Skeleton } from '@stratif-io/design-system'
import { useSteps } from '@/features/analytics/funnel/hooks/useSteps'
import { useSchemaConfig } from '@/features/connections/hooks/useConnectionsData'
import { Failed } from '@/features/question/components/Failed'
import { useScope } from '@/features/question/hooks/useScope'
import { EVENT, useEvents, usePaint, useProperties } from '@/features/question/hooks/useWarehouse'
import { saidDay } from '@/lib/moments'
import { clock } from '@/lib/period'
import { useEventsOf } from '../hooks/usePeople'
import { momentsOf, saidLife, visitsOf } from '../life'
import { traitsOf } from '../traits'
import { Traits } from './Traits'
import { Visits } from './Visits'

const PAUSE = 30 // minutes that end a visit, unless the connection says otherwise

/** The life of somebody: on one line, then visit by visit. */
export function Person({ name }: { name: string }) {
  const query = useEventsOf(name)
  const { connection } = useScope()
  const settings = useSchemaConfig(connection ?? '')
  const steps = useSteps()
  const { isPending: areStepsLate } = useEvents()
  const known = useProperties()
  const { paint } = usePaint(EVENT)
  const now = clock()

  const isReady = !settings.isPending && !(areStepsLate && !steps)
  const pause = settings.data?.session_timeout_minutes ?? PAUSE
  const { data, hasNextPage } = query
  const life = useMemo(() => {
    if (!data || !isReady) return undefined
    const moments = momentsOf(
      data.pages.flatMap(({ data }) => data),
      // As long as there are older events, nothing is known to be a first time.
      hasNextPage || !steps ? [] : steps
    )
    return { moments, visits: visitsOf(moments, pause) }
  }, [data, hasNextPage, isReady, pause, steps])

  if (query.error)
    return (
      <>
        <Answer title={name} />
        <Failed query={query} className="mt-4" />
      </>
    )
  if (!life)
    return (
      <>
        <Answer title={name} />
        <Skeleton className="mt-2.5 h-4 w-64" />
        <Skeleton className="mt-7 h-[72px] rounded-lg" />
        <Skeleton className="mt-16 h-64 rounded-xl" />
      </>
    )

  const { moments, visits } = life
  if (moments.length === 0)
    return <Answer title={name} detail="Your warehouse has no event of theirs." />
  return (
    <>
      <Answer
        title={name}
        detail={saidLife(visits, !hasNextPage, now)}
        next={
          hasNextPage
            ? { label: 'Show older events', onSelect: () => void query.fetchNextPage() }
            : undefined
        }
        old={query.isFetchingNextPage}
      />
      <Life
        events={moments.map(({ at, name, isFirst }) => ({
          at,
          name,
          label: isFirst ? `${name}, ${saidDay(at, now)}` : undefined,
        }))}
        fill={(name) => paint(name).fill}
        className="mb-[18px] mt-5"
      />
      <div className="grid grid-cols-[minmax(0,1fr)_236px] items-start gap-11 max-[1180px]:grid-cols-1 max-[1180px]:gap-6">
        <Visits visits={visits} />
        <Traits of={name} traits={traitsOf(known, moments[moments.length - 1].properties)} />
      </div>
    </>
  )
}
