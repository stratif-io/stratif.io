import { NumberTab } from '@stratif-io/design-system'
import { sizeOf } from '../answer'
import { useFigure } from '../hooks/useFigure'
import { useSettings } from '../hooks/useSettings'
import type { Measure } from '../measures'

interface MeasureTabProps {
  measure: Measure
  open: boolean
  onOpen: () => void
}

/** One measure of the period. Each one comes as soon as the warehouse has counted it. */
export function MeasureTab({ measure, open, onOpen }: MeasureTabProps) {
  const settings = useSettings()
  const { query, figure } = useFigure(measure)
  const isMissing = query.error || (figure?.days === null && measure.needsStart)
  const { value, change } = isMissing
    ? { value: '–', change: '' }
    : figure
      ? sizeOf(measure, figure.now, figure.before)
      : { value: null, change: '' }
  return (
    <NumberTab
      name={measure.name}
      hint={measure.says(settings, 'period')}
      value={value}
      note={change}
      old={query.isPlaceholderData}
      open={open}
      onOpen={onOpen}
    />
  )
}
