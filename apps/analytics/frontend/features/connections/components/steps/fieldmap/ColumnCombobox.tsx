import { useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@stratif-io/design-system'
import { cn } from '@/lib/utils'

/** What a field says of a column that the events do not have. */
export const NOT_THERE = 'not in your events'

interface ColumnComboboxProps {
  /** What the column is for, when nothing next to it says so. */
  label?: string
  value: string
  detectedColumns: string[]
  /** Whether the events have a column of that name. Without it, any name will do. */
  isColumn?: (name: string) => boolean
  onChange: (column: string) => void
  placeholder?: string
  className?: string
  /** The element that says more about it. */
  'aria-describedby'?: string
}

/** A column of the events table: one that was found in it, or one that is typed. */
export function ColumnCombobox({
  label,
  value,
  detectedColumns,
  isColumn = () => true,
  onChange,
  placeholder = 'Select column…',
  className,
  'aria-describedby': describedBy,
}: ColumnComboboxProps) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')

  const others = [...new Set(detectedColumns)].filter((column) => column && column !== value)
  const options = [...(value ? [value] : []), ...others.sort((a, b) => a.localeCompare(b))]
  const typed = search.trim()
  const isListed = options.some((column) => column.toLowerCase() === typed.toLowerCase())
  const isNew = typed && !isListed && isColumn(typed)

  function toggle(isOpen: boolean) {
    setOpen(isOpen)
    setSearch('')
  }
  function select(column: string) {
    onChange(column)
    toggle(false)
  }

  return (
    <Popover open={open} onOpenChange={toggle}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={label && `${label}: ${value || placeholder}`}
          aria-describedby={describedBy}
          className={cn(
            'flex h-9 w-full min-w-0 items-center justify-between gap-2 rounded-md bg-muted px-3 text-left font-mono text-[13.5px] max-desk:h-11',
            !value && 'text-muted-foreground',
            className
          )}
        >
          <span className="truncate">{value || placeholder}</span>
          <ChevronDown className="size-4 shrink-0 opacity-50" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-[max(var(--radix-popover-trigger-width),260px)] max-w-[calc(100vw-32px)] p-0"
      >
        <Command>
          <CommandInput
            placeholder="Search or type column…"
            value={search}
            onValueChange={setSearch}
          />
          <CommandList className="max-h-60">
            {!isNew && (
              <CommandEmpty>
                {typed ? `Your events have no column “${typed}”.` : 'Type a column name to set it.'}
              </CommandEmpty>
            )}
            <CommandGroup>
              {isNew && (
                <CommandItem value={typed} onSelect={() => select(typed)}>
                  Use "{typed}"
                </CommandItem>
              )}
              {options.map((column) => (
                <CommandItem
                  key={column}
                  value={column}
                  onSelect={() => select(column)}
                  className="justify-between gap-2 font-mono text-[13.5px]"
                >
                  <span className="min-w-0 break-all">{column}</span>
                  {column === value && <Check className="size-4 shrink-0" aria-hidden="true" />}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
