import { WordMenu, type WordMenuProps } from '@stratif-io/design-system'
import { unitsFor } from '@/lib/period'
import type { Granularity } from '@/types'
import { useAsk } from '../hooks/useAsk'
import { useScope } from '../hooks/useScope'

interface UnitWordProps extends Pick<WordMenuProps, 'end'> {
  /** The unit of a page that cannot take them all, and those it can. */
  unit?: Granularity
  units?: Granularity[]
}

/** "per {week}": the units that make sense for the period. */
export function UnitWord({ unit: here, units, end }: UnitWordProps) {
  const { unit: last, period } = useScope()
  const ask = useAsk()
  const unit = here ?? last
  return (
    <WordMenu
      name="Unit"
      word={unit}
      end={end}
      options={(units ?? unitsFor(period?.days ?? null)).map((value) => ({ value, label: value }))}
      values={[unit]}
      onChange={([value]) => ask({ unit: value as Granularity })}
    />
  )
}
