import { useMemo } from 'react'
import { Door, MiniCohorts, MiniFlow, Ranks } from '@stratif-io/design-system'
import { useNavigate } from 'react-router-dom'
import { said, subjectsOf } from '@/features/analyses/answer'
import { useAnalyses } from '@/features/analyses/hooks/useAnalyses'
import { useAnalysis } from '@/features/analyses/hooks/useAnalysis'
import { analysisPath } from '@/features/analyses/path'
import { useFunnel } from '@/features/analytics/funnel/hooks/useFunnel'
import { useSteps } from '@/features/analytics/funnel/hooks/useSteps'
import { wordsOf } from '@/features/analytics/funnel/steps'
import { useRetention } from '@/features/analytics/retention/hooks/useRetention'
import { cohortUnit, cohortUnits, isLong } from '@/features/analytics/retention/units'
import { PEOPLE } from '@/features/analytics/trends/measures'
import { useAddressOf, type Question } from '@/features/question/hooks/useAsk'
import { useFollow } from '@/features/question/hooks/useFollow'
import { useScope } from '@/features/question/hooks/useScope'
import { bestUnit } from '@/lib/period'
import { didEvent, people } from '@/lib/words'
import { useAppStore } from '@/stores'
import type { Analysis } from '@/types'
import { useTopEvents } from '../hooks/useTopEvents'

const MISSING = 'No answer yet'
const MOST = { rows: 13, units: 12, ranks: 5 } // what fits in a small figure
const SOURCES = analysisPath('sources')

function useWay(question: Question) {
  const href = useAddressOf()(question)
  const navigate = useNavigate()
  return { href, onOpen: () => navigate(href) }
}

function Audience() {
  const { data, error } = useAnalyses()
  const way = useWay({ path: SOURCES })
  const analysis = data?.find(({ id }) => analysisPath(id) === SOURCES)
  if (analysis) return <Sources analysis={analysis} />
  return <Door about="Audience" answer={error ? MISSING : null} {...way} />
}

/** Asked as its page did the last time. */
function Sources({ analysis }: { analysis: Analysis }) {
  const last = useAppStore((state) => state.pageWords[SOURCES])
  const chosen = useMemo(() => new URLSearchParams(last), [last])
  const { words, query, shown, isEmpty } = useAnalysis(analysis, chosen)
  const way = useWay({ path: SOURCES, words })
  const nobody = isEmpty ? 'Nobody new came' : null
  const answer = query.error ? MISSING : shown ? said(shown.title, shown) : nobody
  const subjects = shown && subjectsOf(shown)
  return (
    <Door about="Audience" answer={answer} old={query.isPlaceholderData} {...way}>
      {subjects && (
        <Ranks
          rows={shown.rows
            .map(([, newPeople], i) => ({ ...subjects[i], value: Number(newPeople) }))
            .slice(0, MOST.ranks)}
        />
      )}
    </Door>
  )
}

function Behavior() {
  const { data, error, isPlaceholderData } = useTopEvents()
  const { sew } = useFollow()
  const way = useWay({ path: '/trends', words: { measure: PEOPLE.value } })
  const first = data?.[0]
  const answer = error
    ? MISSING
    : data && (first ? `${people(first.value)} ${didEvent(first.name)}` : 'Nothing yet')
  return (
    <Door about="Behavior" answer={answer ?? null} old={isPlaceholderData} {...way}>
      {first && <Ranks rows={data} onSelect={(did) => sew({ did })} />}
    </Door>
  )
}

function Conversion() {
  const { all: steps, query: search } = useSteps()
  const { query, funnel } = useFunnel(steps, search)
  const way = useWay({ path: '/funnel', words: steps?.length ? wordsOf(steps) : {} })
  const answer = query.error
    ? MISSING
    : steps?.length === 0
      ? 'It takes two events to make a funnel'
      : (funnel?.title ?? null)
  return (
    <Door about="Conversion" answer={answer} old={query.isPlaceholderData} {...way}>
      {funnel && <MiniFlow steps={funnel.steps} worst={funnel.worst} />}
    </Door>
  )
}

function Retention() {
  const { period } = useScope()
  const days = period?.days ?? null
  const best = cohortUnit(bestUnit(days), days)
  const isNobody = useRetention(best).retention?.isNobody
  const canAskWeeks = isLong(best) && cohortUnits(days).includes('week')
  const unit = isNobody && canAskWeeks ? 'week' : best
  const { query, shown, retention } = useRetention(unit)
  const way = useWay({ path: '/retention', unit })
  const answer = query.error ? MISSING : (retention?.title ?? null)
  const first = Math.max(0, (retention?.rows.length ?? 0) - MOST.rows)
  return (
    <Door about="Retention" answer={answer} old={query.isPlaceholderData} {...way}>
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

/** One answer for each section of the menu, in the same order. */
export function Doors() {
  return (
    <div className="grid grid-cols-4 gap-[34px] max-[1380px]:grid-cols-2 max-tablet:grid-cols-1">
      <Audience />
      <Behavior />
      <Conversion />
      <Retention />
    </div>
  )
}
