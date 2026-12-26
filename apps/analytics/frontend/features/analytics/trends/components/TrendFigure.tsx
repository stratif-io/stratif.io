import { Rings } from '@stratif-io/design-system'
import { capital } from '@/lib/words'
import type { Trend } from '../answer'
import type { Shown } from '../hooks/useTrend'
import { saidMeasure } from '../measures'
import { SmallCharts } from './SmallCharts'

interface Props {
  shown: Pick<Shown, 'measure' | 'split' | 'unit'>
  trend: Trend
  paint: (name: string) => string
}

/**
 * One curve for everything, and rings for the parts, when a part has a size.
 * Without parts it is the same figure: it moves from one question to the next.
 */
export function TrendFigure({ shown: { measure, split, unit }, trend, paint }: Props) {
  const { series, all, total, labels, ticks, open, mark, apart } = trend
  const { word, format, isLevel } = measure
  if (split && series.length && !trend.hasSizes)
    return <SmallCharts trend={trend} measure={measure} paint={paint} />

  return (
    <Rings
      whole={{ name: isLevel ? capital(word) : `All ${word}`, values: all, total }}
      rows={split ? series.map((line) => ({ ...line, fill: paint(line.name) })) : []}
      per={unit}
      unit={word}
      says={(value) => saidMeasure(measure, value)}
      {...{ labels, ticks, open, mark, format, apart }}
    />
  )
}
