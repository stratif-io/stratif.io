import { useState, type ReactNode } from 'react'
import { Check, ChevronRight, Database, Folder, Search, Table2, X } from 'lucide-react'
import { Button, Input, finder } from '@stratif-io/design-system'
import { cn } from '@/lib/utils'
import { useBrowse, useConnectionTables, type Place } from '../../hooks/useConnectionsData'
import { Problem, Step, type Save } from '../Step'

const ICONS: Record<string, typeof Table2> = { catalog: Database, schema: Folder }
const takeFocus = (element: HTMLElement | null) => element?.focus()

interface TableStepProps {
  connId: string
  currentTable: string
  /** What became of the table that was confirmed. */
  save?: Save
  onConfirm: (table: string) => void
  /** The other ways to say where the events are. */
  others?: ReactNode
}

/** Which table holds the events: by its name, or through the schemas. */
export function TableStep({ connId, currentTable, save, onConfirm, others }: TableStepProps) {
  const [picked, setPicked] = useState(currentTable)
  const [search, setSearch] = useState('')
  const [path, setPath] = useState<(Place & { name: string })[]>([])
  const place: Place = path[path.length - 1] ?? {}

  const words = search.trim()
  const everywhere = useConnectionTables(connId)
  const here = useBrowse(connId, place)
  const { isPending, error } = words ? everywhere : here
  const isFound = finder(words)
  const found = everywhere.data?.tables
    .filter(({ full_name }) => isFound(full_name))
    .map(({ full_name }) => ({ kind: 'table', name: full_name, full_name }))
  const items = (words ? found : here.data?.items) ?? []

  function open({ kind, name, full_name }: (typeof items)[number]) {
    if (kind === 'table') setPicked(full_name)
    else
      setPath([
        ...path,
        { name, ...(kind === 'catalog' ? { catalog: name } : { ...place, schema: name }) },
      ])
  }

  return (
    <Step
      title="Select the events table"
      line="One row for each event: who did what, and when."
      saves={save && [save]}
    >
      <div className="relative mt-5">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint"
        />
        <Input
          aria-label="Search tables"
          placeholder="Search tables…"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="px-9 max-desk:pr-12"
        />
        {search && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => setSearch('')}
            className="absolute inset-y-0 right-0 grid w-9 place-items-center rounded-md text-muted-foreground hover:text-foreground max-desk:w-11"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {!words && path.length > 0 && (
        <nav aria-label="Schemas" className="-ml-2 mt-3 flex flex-wrap items-center text-sm">
          {[{ name: 'All' }, ...path].map(({ name }, depth) =>
            depth === path.length ? (
              // The row that was opened is gone, and the keyboard goes on from here.
              <span
                key={depth}
                ref={takeFocus}
                tabIndex={-1}
                aria-current="true"
                className="rounded-md px-2 py-1 font-medium"
              >
                {name}
              </span>
            ) : (
              <span key={depth} className="flex items-center">
                <button
                  type="button"
                  onClick={() => setPath(path.slice(0, depth))}
                  className="rounded-md px-2 py-1 font-medium text-muted-foreground hover:text-foreground max-desk:min-h-11"
                >
                  {name}
                </button>
                <ChevronRight className="size-3.5 text-faint" aria-hidden="true" />
              </span>
            )
          )}
        </nav>
      )}

      <div className="mt-2 border-y">
        {isPending ? (
          <p data-testid="table-step-loading" className="py-3 text-sm text-muted-foreground">
            Loading tables…
          </p>
        ) : error ? (
          <div className="pb-3">
            <Problem>{error.message}</Problem>
          </div>
        ) : items.length === 0 ? (
          <p className="py-3 text-sm text-muted-foreground">
            {words ? 'No tables found.' : 'Nothing here.'}
          </p>
        ) : (
          <ul className="-mx-2 max-h-[46vh] overflow-y-auto py-1">
            {items.map((item) => {
              const isTable = item.kind === 'table'
              const isPicked = isTable && item.full_name === picked
              const Icon = ICONS[item.kind] ?? Table2
              return (
                <li key={item.full_name}>
                  <button
                    type="button"
                    aria-pressed={isTable ? isPicked : undefined}
                    onClick={() => open(item)}
                    className={cn(
                      'flex min-h-[38px] w-full items-center gap-2.5 rounded-md px-2 text-left -outline-offset-2 max-desk:min-h-11',
                      isPicked ? 'bg-selected' : 'hover:bg-accent'
                    )}
                  >
                    <Icon className="size-4 shrink-0 text-faint" aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate font-mono text-[13.5px]">
                      {item.name}
                    </span>
                    {isPicked && <Check className="size-4 shrink-0" aria-hidden="true" />}
                    {!isTable && (
                      <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden="true" />
                    )}
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-3">
        <Button disabled={!picked} loading={save?.isPending} onClick={() => onConfirm(picked)}>
          Confirm table
        </Button>
        {picked && (
          <div data-testid="selected-table-bar" className="flex min-w-0 items-center gap-1 text-sm">
            <span className="truncate font-mono text-[13.5px]">{picked}</span>
            <Button
              variant="ghost"
              size="sm"
              aria-label="Clear selected table"
              onClick={() => setPicked('')}
            >
              Clear
            </Button>
          </div>
        )}
        {others}
      </div>
    </Step>
  )
}
