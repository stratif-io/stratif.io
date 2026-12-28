import { useAnswer } from '@/features/question/hooks/useAnswer'
import { useScope, type Asked } from '@/features/question/hooks/useScope'
import { useEarlier } from '@/features/question/hooks/useWarehouse'
import { fetchMissionControlMetric } from '@/lib/api'
import type { Measure } from '../measures'
import { useRequest } from './useRequest'

/** One number about the period, and the same one period earlier. */
export function useFigure(measure: Measure) {
  const { period, asked, askedBefore } = useScope()
  const { asked: earlier, isLoading } = useEarlier()
  const request = useRequest(measure)
  const ask = async (asked: Asked) => {
    const { current, previous, sql } = await fetchMissionControlMetric(
      { ...asked, metric: measure.key },
      await request('in this period, and in the one before')
    )
    const days = period?.days ?? null
    return { now: current, before: previous, days, sql: [sql ?? []].flat()[0] }
  }
  const words = [measure.key]
  const query = useAnswer('overview', words, ask)
  // The answer already has the period before, about the same people. Others did it then.
  const areOthers = earlier !== null && earlier.people !== asked.people
  const others = useAnswer('overview', words, ask, areOthers ? earlier : null)
  const isPair = others.data !== undefined && others.isPlaceholderData === query.isPlaceholderData

  const figure = query.data
  // Nothing until we know whether the warehouse goes back that far.
  const isKnown = figure && !isLoading && (!areOthers || isPair || others.isError)
  if (!isKnown) return { query, figure: undefined }
  const known = areOthers ? others.data?.now : figure.before
  // `null` without an earlier period, and nothing about people who can be compared with nobody.
  const before = period && !askedBefore ? undefined : earlier ? known : null
  return { query, figure: { ...figure, before } }
}
