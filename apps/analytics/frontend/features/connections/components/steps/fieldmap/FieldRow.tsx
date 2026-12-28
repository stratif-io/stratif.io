import { Check, X } from 'lucide-react'
import { Button } from '@stratif-io/design-system'
import { cn } from '@/lib/utils'
import type { PendingDetection } from '../../../hooks/useSchemaForm'
import { ColumnCombobox, NOT_THERE } from './ColumnCombobox'
import { FilterSwitch } from './FilterSwitch'

interface FieldRowProps {
  testId: string
  label: string
  required?: boolean
  value: string
  /** The column that was found for it, until somebody says yes or no. */
  pending: PendingDetection | undefined
  colNames: string[]
  /** Whether the events have a column of that name. */
  isColumn?: (name: string) => boolean
  filterEnabled?: boolean
  /** Without it, there is no filter on this field. */
  onFilterToggle?: () => void
  onAccept: () => void
  onReject: () => void
  onChange: (column: string) => void
  onClear?: () => void
}

/** A field that stratif.io knows about, and the column that holds it. */
export function FieldRow({
  testId,
  label,
  required = false,
  value,
  pending,
  colNames,
  isColumn = () => true,
  filterEnabled = false,
  onFilterToggle,
  onAccept,
  onReject,
  onChange,
  onClear,
}: FieldRowProps) {
  const field = testId.replace(/^(field-row-|identity-row-)/, '')
  const isMissing = value ? !isColumn(value) : required

  return (
    <div
      data-testid={testId}
      data-suggested={pending ? 'true' : undefined}
      className={cn(
        'grid grid-cols-[132px_minmax(0,1fr)_84px] items-center gap-x-4 gap-y-2 border-b py-2 max-desk:grid-cols-[minmax(0,1fr)_auto] max-desk:py-3'
      )}
    >
      <div className="leading-5">
        <p className="text-sm font-medium">{label}</p>
        <p
          id={`${testId}-state`}
          className={cn('text-xs', pending || isMissing ? 'text-hot-ink' : 'text-faint')}
        >
          {pending
            ? 'suggestion pending'
            : value
              ? isMissing
                ? NOT_THERE
                : 'mapped'
              : required
                ? 'required · missing'
                : 'optional'}
        </p>
      </div>
      <ColumnCombobox
        label={label}
        aria-describedby={`${testId}-state`}
        value={pending?.proposedColumn ?? value}
        detectedColumns={colNames}
        isColumn={isColumn}
        onChange={onChange}
        placeholder={required ? 'Select column…' : 'Not mapped'}
        className={cn(
          'max-desk:col-span-2 max-desk:row-start-2',
          pending && 'border border-dashed border-hot bg-background'
        )}
      />
      {pending ? (
        <div className="flex justify-end gap-1">
          <Button
            size="icon"
            variant="outline"
            data-testid={`accept-${field}`}
            aria-label={`Accept suggestion for ${label}`}
            onClick={onAccept}
          >
            <Check className="size-4" aria-hidden="true" />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            data-testid={`reject-${field}`}
            aria-label={`Reject suggestion for ${label}`}
            onClick={onReject}
          >
            <X className="size-4" aria-hidden="true" />
          </Button>
        </div>
      ) : (
        <div className="flex items-center justify-end gap-1">
          {onClear && value && (
            <Button
              size="icon"
              variant="ghost"
              aria-label={`Clear ${label}`}
              onClick={onClear}
              className="text-muted-foreground"
            >
              <X className="size-4" aria-hidden="true" />
            </Button>
          )}
          {onFilterToggle && (
            <FilterSwitch
              label={label}
              isOn={filterEnabled}
              hasColumn={!!value}
              onToggle={onFilterToggle}
            />
          )}
        </div>
      )}
    </div>
  )
}
