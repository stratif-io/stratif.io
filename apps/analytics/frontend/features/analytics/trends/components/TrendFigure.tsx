import { Rings } from '@stratif-io/design-system'
import { EVENT } from '@/features/question/hooks/useWarehouse'
import type { Zoom } from '@/features/question/hooks/useZoom'
import type { Property } from '@/lib/conditions'
import { daysIn } from '@/lib/people'
import { capital } from '@/lib/words'
import type { Stitch } from '@/types'
import { numbersIn, type Trend } from '../answer'
import type { Shown } from '../hooks/useTrend'
import { saidMeasure } from '../measures'
import { SmallCharts } from './SmallCharts'

interface Props {
  shown: Pick<Shown, 'measure' | 'split' | 'unit' | 'period'>
  trend: Trend
  paint: (name: string) => string
  /** Takes the people of a period, of a value, or of both. */
  sew: (...stitches: Stitch[]) => void
  zoom: Zoom
}

/** A thread keeps the people who had a value. It knows no hour of the day, and nobody in person. */
const canKeep = ({ name, category }: Property) => category !== 'time' && name !== 'user_id'

/**
 * One curve for everything, and rings for the parts, when a part has a size.
 * Without parts it is the same figure: it moves from one question to the next.
 */
export function TrendFigure({ shown, trend, paint, sew, zoom }: Props) {
  const { measure, split, unit, period } = shown
  const { names, series, all, total, labels, ticks, open, mark, apart } = trend
  const { word, format, isLevel } = measure
  const onStretch = zoom(names, unit, period)
  if (split && series.length && !trend.hasSizes)
    return <SmallCharts {...{ trend, measure, paint, onStretch }} />

  return (
    <Rings
      whole={{ name: isLevel ? capital(word) : `All ${word}`, values: all, total }}
      rows={
        split
          ? series.map(({ value, values, ...line }) => ({
              ...line,
              values: numbersIn(values),
              fill: paint(line.name),
              id: canKeep(split) ? value : undefined,
            }))
          : []
      }
      per={unit}
      unit={word}
      says={(value) => saidMeasure(measure, value)}
      {...{ labels, ticks, open, mark, format, apart, onStretch }}
      // A thread keeps days, not hours.
      onSelect={
        unit === 'hour'
          ? undefined
          : ({ at, id }) =>
              sew(
                ...(at === undefined ? [] : [daysIn(names[at], unit, period)]),
                ...(split && id !== undefined
                  ? [split.name === EVENT.name ? { did: id } : { is: split.name, value: id }]
                  : [])
              )
      }
    />
  )
}
