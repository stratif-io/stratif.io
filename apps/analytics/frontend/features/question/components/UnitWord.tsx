import { WordMenu, type WordMenuProps } from '@stratif-io/design-system'
import { unitsFor } from '@/lib/period'
import type { Granularity } from '@/types'
import { useAsk } from '../hooks/useAsk'
import { useScope } from '../hooks/useScope'

interface UnitWordProps extends Pick<WordMenuProps, 'end'> {
  /** The unit of a page that cannot take them all, and those it can. */
  unit?: Granularity
  units?: Granularity[]
  /** "days" and "weeks", for a sentence that counts them. */
  many?: boolean
}

/** "per {week}": the units that make sense for the period. */
export function UnitWord({ unit: here, units, many = false, end }: UnitWordProps) {
  const { unit: last, period } = useScope()
  const ask = useAsk()
  const unit = here ?? last
  const said = (unit: Granularity) => (many ? `${unit}s` : unit)
  return (
    <WordMenu
      name="Unit"
      word={said(unit)}
      end={end}
      options={(units ?? unitsFor(period?.days ?? null)).map((value) => ({
        value,
        label: said(value),
      }))}
      values={[unit]}
      onChange={([value]) => ask({ unit: value as Granularity })}
    />
  )
}
