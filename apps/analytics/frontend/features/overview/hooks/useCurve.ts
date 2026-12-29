import { useMemo } from 'react'
import { useCompared } from '@/features/question/hooks/useAnswer'
import { useScope, type Asked } from '@/features/question/hooks/useScope'
import { fetchMissionControlTrend } from '@/lib/api'
import { clock, span } from '@/lib/period'
import { curveOf } from '../answer'
import type { Measure } from '../measures'
import { useRequest } from './useRequest'

/** The same number, unit after unit, and one period earlier. */
export function useCurve(measure: Measure) {
  const { unit, period } = useScope()
  const request = useRequest(measure)
  const ask = async (asked: Asked) =>
    fetchMissionControlTrend(
      { ...asked, metric: measure.key, granularity: unit },
      await request(`per ${unit}`)
    )
  const { now, before } = useCompared(
    'overview-curve',
    [measure.key, unit],
    async (asked) => ({ ...(await ask(asked)), measure, unit, period }),
    ask
  )
  const shown = now.data
  const rows = before?.data ?? null
  const curve = useMemo(
    () => shown && curveOf({ ...shown, rows: shown.data, before: rows, today: clock() }),
    [shown, rows]
  )
  const names: [string, string] | undefined =
    curve?.before && shown?.period
      ? ['this period', `the ${span(shown.period.days)} before`]
      : undefined
  return { query: now, asked: `${measure.name} per ${unit}`, shown, curve, names }
}
