import { useAnswer } from '@/features/question/hooks/useAnswer'
import { useScope } from '@/features/question/hooks/useScope'
import { useEarlier } from '@/features/question/hooks/useWarehouse'
import { fetchMissionControlMetric } from '@/lib/api'
import type { Measure } from '../measures'
import { useRequest } from './useRequest'

/** One number about the period, and the same one period earlier. */
export function useFigure(measure: Measure) {
  const { period } = useScope()
  const { asked: earlier, isLoading } = useEarlier()
  const request = useRequest(measure)
  const query = useAnswer('overview', [measure.key], async (asked) => {
    const { current, previous, sql } = await fetchMissionControlMetric(
      { ...asked, metric: measure.key },
      await request('in this period, and in the one before')
    )
    const days = period?.days ?? null
    return { now: current, before: previous, days, sql: [sql ?? []].flat()[0] }
  })
  const figure = query.data
  // Nothing until we know whether the warehouse goes back that far.
  const isKnown = figure && !isLoading
  const before = earlier && figure ? figure.before : null
  return { query, figure: isKnown ? { ...figure, before } : undefined }
}
