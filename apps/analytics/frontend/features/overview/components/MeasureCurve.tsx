import { Compare, Skeleton } from '@stratif-io/design-system'
import { Failed } from '@/features/question/components/Failed'
import { useFollow } from '@/features/question/hooks/useFollow'
import { useZoom } from '@/features/question/hooks/useZoom'
import { daysIn } from '@/lib/people'
import { unitsFor } from '@/lib/period'
import type { Days, Granularity } from '@/types'
import { stretchOf } from '../answer'
import type { useCurve } from '../hooks/useCurve'
import { useSettings } from '../hooks/useSettings'

const SHORTER: Record<'day' | 'week', Granularity[]> = { day: ['hour'], week: ['hour', 'day'] }

interface Props<Moment extends Days> extends ReturnType<typeof useCurve> {
  moments?: Moment[]
  /** The one to look at. */
  lit: Moment | null
  onLight: (moment: Moment | null) => void
}

/** How the number of the open tab moved, or why it cannot be drawn. */
export function MeasureCurve<Moment extends Days>({
  query,
  asked,
  shown,
  curve,
  names,
  moments = [],
  lit,
  onLight,
}: Props<Moment>) {
  const settings = useSettings()
  const { sew } = useFollow()
  const zoom = useZoom()
  if (query.error) return <Failed query={query} />
  if (!shown || !curve)
    return (
      <Skeleton className="flex-1 rounded-xl max-desk:h-[230px] max-desk:flex-none">
        Computing {asked}
      </Skeleton>
    )

  const { measure, unit, period } = shown
  const { shortest } = measure
  const isShort = shortest && SHORTER[shortest].includes(unit)
  // From Jul 3 to Aug 30, no month is whole.
  if (isShort || !curve.names.length) {
    const units = unitsFor(period?.days ?? null)
    const [whole, at] = isShort
      ? [shortest, units.indexOf(shortest)]
      : [unit, units.indexOf(unit) - 1]
    return (
      <p className="grid flex-1 place-items-center rounded-xl bg-muted p-6 text-center text-muted-foreground">
        {`This number is counted over whole ${whole}s. `}
        {at < 0 ? 'Choose a longer period' : `Ask for each ${units[at]}`} to see it move.
      </p>
    )
  }

  // A point is not about the period, as the tab is, but about its own unit.
  const each = measure.says(settings, unit)
  const { names: starts, ...lines } = curve
  // A record can be in the middle of a climb: a point is about the shortest one.
  const momentAt = (at: number) => {
    const around = moments.flatMap((moment) => {
      const [first, last] = stretchOf(starts, moment) ?? [1, 0]
      return first <= at && at <= last ? [{ moment, size: last - first }] : []
    })
    return around.sort((a, b) => a.size - b.size)[0]?.moment
  }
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
        lit={lit && stretchOf(starts, lit)}
        onRead={(at) => onLight((at !== null && momentAt(at)) || null)}
        onSelect={
          measure.isOfAll && unit !== 'hour'
            ? (at) => sew(daysIn(starts[at], unit, period))
            : undefined
        }
        onStretch={zoom(starts, unit, period, shortest && SHORTER[shortest])}
        className="flex-1 max-desk:h-[230px] max-desk:flex-none"
      />
    </>
  )
}
