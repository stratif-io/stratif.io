import { useState } from 'react'
import {
  Button,
  Checkbox,
  Input,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@stratif-io/design-system'
import type { Columns } from '../hooks/useColumns'

const MANY = 12 // from here on, searching is faster than reading

/** Which columns the table has. */
export function ColumnsMenu({ choices, isShown, toggle }: Columns) {
  const [query, setQuery] = useState('')
  const found = choices.filter((column) =>
    column.toLowerCase().includes(query.trim().toLowerCase())
  )
  return (
    <Popover onOpenChange={() => setQuery('')}>
      <PopoverTrigger asChild>
        <Button variant="ghost">Columns</Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        aria-label="Columns"
        className="flex max-h-[min(460px,var(--radix-popover-content-available-height))] w-[260px] flex-col p-1.5"
      >
        {choices.length > MANY && (
          <Input
            type="search"
            aria-label="Find a column"
            placeholder="Find…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="mb-1.5 shrink-0"
          />
        )}
        <div className="min-h-0 overflow-y-auto">
          {found.map((column) => (
            <label
              key={column}
              className="flex min-h-[34px] cursor-pointer items-center gap-3 rounded-md px-2.5 font-mono text-[13px] hover:bg-accent max-desk:min-h-11"
            >
              <Checkbox checked={isShown(column)} onCheckedChange={() => toggle(column)} />
              <span className="min-w-0 truncate">{column}</span>
            </label>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  )
}
