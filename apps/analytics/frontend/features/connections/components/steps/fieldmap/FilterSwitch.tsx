import { Switch } from '@stratif-io/design-system'
import { cn } from '@/lib/utils'

interface FilterSwitchProps {
  /** The field that people filter on. */
  label: string
  isOn: boolean
  /** There is nothing to filter on without a column. */
  hasColumn: boolean
  onToggle: () => void
  className?: string
}

export function FilterSwitch({ label, isOn, hasColumn, onToggle, className }: FilterSwitchProps) {
  return (
    <Switch
      aria-label={`Filter on ${label}`}
      checked={isOn}
      disabled={!hasColumn}
      onCheckedChange={onToggle}
      className={cn(
        'relative before:absolute before:-inset-x-1 before:-inset-y-3 before:desk:hidden',
        className
      )}
    />
  )
}
