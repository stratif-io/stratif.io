import { Compare } from '@stratif-io/design-system'
import { Failed } from '@/features/question/components/Failed'
import { useFollow } from '@/features/question/hooks/useFollow'
import { daysIn } from '@/lib/people'
import { unitsFor } from '@/lib/period'
import type { Granularity } from '@/types'
import type { useCurve } from '../hooks/useCurve'
import { useSettings } from '../hooks/useSettings'

const SHORTER: Record<'day' | 'week', Granularity[]> = { day: ['hour'], week: ['hour', 'day'] }

/** How the number of the open tab moved, or why it cannot be drawn. */
export function MeasureCurve({ query, shown, curve, names }: ReturnType<typeof useCurve>) {
  const settings = useSettings()
  const { sew } = useFollow()
  if (query.error) return <Failed query={query} />
  if (!shown || !curve)
    return (
      <div className="flex-1 animate-pulse rounded-xl bg-muted max-desk:h-[230px] max-desk:flex-none" />
    )

  const { measure, unit, period } = shown
  const { shortest } = measure
  if (shortest && SHORTER[shortest].includes(unit))
    return (
      <p className="grid flex-1 place-items-center rounded-xl bg-muted p-6 text-center text-muted-foreground">
        {`This number is counted over whole ${shortest}s. `}
        {unitsFor(period?.days ?? null).includes(shortest)
          ? `Ask for each ${shortest} to see it move.`
          : 'Choose a longer period to see it move.'}
      </p>
    )

  // A point is not about the period, as the tab is, but about its own unit.
  const each = measure.says(settings, unit)
  const { names: starts, ...lines } = curve
  return (
    <>
      {each !== measure.says(settings, 'period') && (
        <p className="pb-2.5 text-[13.5px] text-muted-foreground">{each}</p>
      )}
      <Compare
        name={`${measure.name} per ${unit}`}
        {...lines}
        format={measure.format}
        names={names}
        onSelect={
          measure.isOfAll && unit !== 'hour'
            ? (at) => sew(daysIn(starts[at], unit, period))
            : undefined
        }
        className="flex-1 max-desk:h-[230px] max-desk:flex-none"
      />
    </>
  )
}
