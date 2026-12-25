import { Door, MiniCohorts, MiniFlow, Ranks } from '@stratif-io/design-system'
import { useNavigate } from 'react-router-dom'
import { useFunnel } from '@/features/analytics/funnel/hooks/useFunnel'
import { useSteps, WORD } from '@/features/analytics/funnel/hooks/useSteps'
import { useRetention } from '@/features/analytics/retention/hooks/useRetention'
import { cohortUnit } from '@/features/analytics/retention/units'
import { PEOPLE } from '@/features/analytics/trends/measures'
import { useAddressOf, type Question } from '@/features/question/hooks/useAsk'
import { useScope } from '@/features/question/hooks/useScope'
import { bestUnit } from '@/lib/period'
import { people } from '@/lib/words'
import { useTopEvents } from '../hooks/useTopEvents'

const MISSING = 'This question has no answer yet'
const MOST = { rows: 13, units: 12 } // what fits in a small table

function useWay(question: Question) {
  const href = useAddressOf()(question)
  const navigate = useNavigate()
  return { href, onOpen: () => navigate(href) }
}

function Stops() {
  const { steps, query: search } = useSteps()
  const { query, funnel } = useFunnel(steps, search)
  const way = useWay({ path: '/funnel', words: steps?.length ? { [WORD]: steps.join() } : {} })
  const answer = query.error
    ? MISSING
    : steps?.length === 0
      ? 'It takes two events to make a funnel'
      : (funnel?.title ?? null)
  return (
    <Door question="Where do they stop?" answer={answer} old={query.isPlaceholderData} {...way}>
      {funnel && <MiniFlow steps={funnel.steps} worst={funnel.worst} />}
    </Door>
  )
}

function Returns() {
  const { period } = useScope()
  const days = period?.days ?? null
  const unit = cohortUnit(bestUnit(days), days)
  const { query, shown, retention } = useRetention(unit)
  const way = useWay({ path: '/retention', unit })
  const answer = query.error ? MISSING : (retention?.title ?? null)
  const first = Math.max(0, (retention?.rows.length ?? 0) - MOST.rows)
  return (
    <Door question="Do they come back?" answer={answer} old={query.isPlaceholderData} {...way}>
      {shown && retention && (
        <MiniCohorts
          rows={retention.rows
            .slice(first)
            .map((row) => ({ ...row, shares: row.shares.slice(0, MOST.units) }))}
          turn={retention.turn - first}
          unit={shown.unit}
        />
      )}
    </Door>
  )
}

function Doings() {
  const { data, error, isPlaceholderData } = useTopEvents()
  const way = useWay({ path: '/trends', words: { measure: PEOPLE.value } })
  const first = data?.[0]
  const answer = error
    ? MISSING
    : data && (first ? `${people(first.value)} did “${first.name}”` : 'Nothing yet')
  return (
    <Door question="What do they do?" answer={answer ?? null} old={isPlaceholderData} {...way}>
      {first && <Ranks rows={data} />}
    </Door>
  )
}

/** Three other questions, already answered. */
export function Doors() {
  return (
    <div className="grid grid-cols-3 gap-[34px] max-[1180px]:gap-6 max-tablet:grid-cols-1 max-tablet:gap-[34px]">
      <Stops />
      <Returns />
      <Doings />
    </div>
  )
}
