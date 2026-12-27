import { Compare, Value } from '@stratif-io/design-system'
import type { Trend } from '../answer'
import type { Measure } from '../measures'

const MOST = 12

interface SmallChartsProps {
  trend: Trend
  measure: Measure
  paint: (name: string) => string
  onStretch: (first: number, last: number) => void
}

/** One curve per value, for the numbers that have no size: an average, a loss. */
export function SmallCharts({ trend, measure, paint, onStretch }: SmallChartsProps) {
  const { series, labels, ticks, open } = trend
  return (
    <div className="grid auto-rows-fr grid-cols-4 gap-x-9 gap-y-7 max-[1180px]:grid-cols-2 max-desk:grid-cols-1">
      {series.slice(0, MOST).map(({ name, icon, values, total }) => (
        <section key={name} className="flex min-w-0 flex-col">
          <h2 className="mb-1.5 flex justify-between gap-3 font-semibold">
            <span className="truncate">
              <Value icon={icon}>{name}</Value>
            </span>
            <span>{measure.format(total)}</span>
          </h2>
          <Compare
            bare
            name={`${name}: ${measure.word}`}
            now={values}
            labels={labels}
            ticks={ticks}
            open={open}
            format={measure.format}
            colour={paint(name)}
            onStretch={onStretch}
            className="min-h-[120px] flex-1 max-desk:h-[150px] max-desk:flex-none"
          />
        </section>
      ))}
    </div>
  )
}
