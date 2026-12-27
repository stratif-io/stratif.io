import { X } from 'lucide-react'
import { Button, Input } from '@stratif-io/design-system'
import { cn } from '@/lib/utils'
import type { CustomProperty, PropertyType } from '@/types'
import { propertyName } from '../../../utils/schema'
import { CATEGORIES, OTHER } from './categories'
import { Choice } from './Choice'
import { ColumnCombobox, NOT_THERE } from './ColumnCombobox'
import { FilterSwitch } from './FilterSwitch'

const TYPES = (['string', 'number', 'boolean', 'timestamp'] satisfies PropertyType[]).map(
  (type) => ({ id: type, label: type })
)
const COLUMNS =
  'grid grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)_116px_124px_44px_36px] items-center gap-2'

/** Above the properties of a group, where they are in columns. */
export function PropertyHeads() {
  return (
    <div
      aria-hidden="true"
      className={`${COLUMNS} pb-1.5 pt-1 text-[12.5px] text-faint max-desk:hidden`}
    >
      {['Name', 'Column', 'Type', 'Category', 'Filter'].map((head) => (
        <span key={head} className="pl-3 last:pl-0 last:text-center">
          {head}
        </span>
      ))}
    </div>
  )
}

interface PropertyRowProps {
  property: CustomProperty
  colNames: string[]
  /** Whether the events have a column of that name. */
  isColumn: (name: string) => boolean
  isFilter: boolean
  onChange: (patch: Partial<CustomProperty>) => void
  onFilterToggle: () => void
  onRemove: () => void
}

/** A property of the events: what it is called, and where it is. */
export function PropertyRow({
  property,
  colNames,
  isColumn,
  isFilter,
  onChange,
  onFilterToggle,
  onRemove,
}: PropertyRowProps) {
  const { name, path, type, category } = property
  const isNew = !name && !path
  const label = propertyName(property) || 'the new property'
  const isMissing = !!path && !isColumn(path)

  return (
    <div
      className={`${COLUMNS} py-1 max-desk:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_44px] max-desk:border-t max-desk:py-3 max-desk:first:border-t-0`}
    >
      <Input
        aria-label="Property name"
        placeholder="Property name"
        value={name}
        autoFocus={isNew}
        onChange={(event) => onChange({ name: event.target.value })}
        className="max-desk:col-span-2"
      />
      <ColumnCombobox
        label={`Column of ${label}`}
        value={path}
        detectedColumns={colNames}
        isColumn={isColumn}
        onChange={(column) => onChange({ path: column })}
        aria-describedby={isMissing ? `${property.id}-state` : undefined}
        className={cn('max-desk:col-span-3 max-desk:row-start-2', isMissing && 'text-hot-ink')}
      />
      <Choice
        label={`Type of ${label}`}
        value={type}
        options={TYPES}
        onChange={(id) => onChange({ type: id as PropertyType })}
      />
      <Choice
        label={`Category of ${label}`}
        value={category ?? OTHER}
        options={CATEGORIES}
        onChange={(id) => onChange({ category: id })}
      />
      <FilterSwitch label={label} isOn={isFilter} hasColumn={!!path} onToggle={onFilterToggle} />
      <Button
        size="icon"
        variant="ghost"
        aria-label={`Remove ${label}`}
        onClick={onRemove}
        className="text-muted-foreground max-desk:col-start-3 max-desk:row-start-1"
      >
        <X className="size-4" aria-hidden="true" />
      </Button>
      {isMissing && (
        <p
          id={`${property.id}-state`}
          className="col-start-2 -mt-1 pl-3 text-xs text-hot-ink max-desk:col-span-3 max-desk:col-start-1"
        >
          {NOT_THERE}
        </p>
      )}
    </div>
  )
}
