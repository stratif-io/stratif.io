import { Compare, Rings } from '@stratif-io/design-system'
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

/** One curve for everything, and rings for the parts, when a part has a size. */
export function TrendFigure({ shown: { measure, split, unit }, trend, paint }: Props) {
  const { series, all, total, labels, ticks, open, mark } = trend
  const { word, format, isLevel } = measure
  if (split && series.length && !trend.hasSizes)
    return <SmallCharts trend={trend} measure={measure} paint={paint} />

  const common = { labels, ticks, open, mark, format }
  if (!split || !series.length)
    return (
      <Compare
        name={`${capital(word)} per ${unit}`}
        now={all}
        {...common}
        className="max-desk:h-[420px]"
      />
    )
  return (
    <Rings
      whole={{ name: isLevel ? capital(word) : `All ${word}`, values: all, total }}
      rows={series.map((line) => ({ ...line, fill: paint(line.name) }))}
      per={unit}
      unit={word}
      says={(value) => saidMeasure(measure, value)}
      apart={trend.apart}
      {...common}
    />
  )
}
