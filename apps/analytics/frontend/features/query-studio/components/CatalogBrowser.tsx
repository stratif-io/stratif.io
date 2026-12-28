import { useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ChevronRight } from 'lucide-react'
import { Input, Skeleton, cn, finder } from '@stratif-io/design-system'
import { useSchemaConfig } from '@/features/connections/hooks/useConnectionsData'
import { useScope } from '@/features/question/hooks/useScope'
import { fetchConnectionColumns, fetchConnectionTables, fetchEventColumns } from '@/lib/api'
import { QUERY_STALE_TIME } from '@/lib/constants'
import type { TableEntry } from '@/types'

const MANY = 8 // from here on, searching is faster than reading

const about = (querySnippet: string) => ({
  meta: { cardName: 'SQL', querySnippet, auxiliary: true },
})
/** BigQuery reads the daily tables together, and wants this name between backticks. */
const inQuery = (name: string) => (name.endsWith('*') ? `\`${name}\`` : name)
const line = 'flex min-h-7 w-full items-center rounded-md px-2 text-left transition-colors'

interface CatalogBrowserProps {
  /** The full name of a table: "main.orders". */
  onTable: (name: string) => void
  onColumn: (name: string) => void
}

/** What a query can read. A click writes the name in the query. */
export function CatalogBrowser({ onTable, onColumn }: CatalogBrowserProps) {
  const { connection } = useScope()
  const { data: schema, isPending } = useSchemaConfig(connection ?? '')
  const [search, setSearch] = useState('')
  const { data, isError } = useQuery({
    queryKey: ['query-studio-tables', connection],
    queryFn: () => fetchConnectionTables(connection!, about('its tables')),
    enabled: Boolean(connection),
    staleTime: QUERY_STALE_TIME.never,
  })

  const all = data?.tables ?? []
  const wanted = search.trim()
  const isFound = finder(wanted)
  const found = all.filter(({ name }) => isFound(name))
  const events = schema?.events_table
  const isEvents = ({ name, full_name }: TableEntry) => events === full_name || events === name
  const isOpen = (tables: TableEntry[]) => Boolean(wanted) || tables.some(isEvents)

  return (
    <nav aria-label="Tables" className="flex min-h-0 flex-col gap-2">
      {all.length > MANY && (
        <Input
          type="search"
          placeholder="Search tables…"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="shrink-0"
        />
      )}
      <div className="-mx-2 min-h-0 flex-1 overflow-y-auto font-mono text-[13.5px] [&_button]:-outline-offset-2">
        {schema && <Events onTable={onTable} onColumn={onColumn} />}
        {isError ? (
          <Missing>Your tables could not be listed.</Missing>
        ) : !data || isPending ? (
          <Skeleton className="mx-2 h-40" />
        ) : (
          <Level key={wanted} tables={found} by="catalog" isOpen={isOpen}>
            {(tables) => (
              <Level tables={tables} by="table_schema" isOpen={isOpen}>
                {(tables) =>
                  tables.map((table) => (
                    <Table key={table.full_name} {...{ table, onTable, onColumn }} />
                  ))
                }
              </Level>
            )}
          </Level>
        )}
      </div>
    </nav>
  )
}

/** The events with the names that the setup gives them: those of every query. */
function Events({ onTable, onColumn }: CatalogBrowserProps) {
  const { connection } = useScope()
  const { data, isError } = useQuery({
    queryKey: ['query-studio-events', connection],
    queryFn: () => fetchEventColumns(connection!, about('the columns of the events')),
    staleTime: QUERY_STALE_TIME.never,
  })
  return (
    <>
      <button
        type="button"
        title="Write events"
        onClick={() => onTable('events')}
        className={cn(line, 'font-bold hover:bg-accent')}
      >
        events
      </button>
      {isError ? (
        <Missing>Its columns could not be listed.</Missing>
      ) : !data ? (
        <Skeleton className="mx-2 my-1 h-20" />
      ) : (
        data.columns.map((column) => <Column key={column.name} {...column} onColumn={onColumn} />)
      )}
      <p className="px-2 pb-1 pt-4 font-sans text-[13px] text-muted-foreground">In the warehouse</p>
    </>
  )
}

interface LevelProps {
  tables: TableEntry[]
  by: 'catalog' | 'table_schema'
  isOpen: (tables: TableEntry[]) => boolean
  children: (tables: TableEntry[]) => ReactNode
}

/** The tables of each catalog, or of each schema. A single one is not worth a click. */
function Level({ tables, by, isOpen, children }: LevelProps) {
  const names = [...new Set(tables.map((table) => table[by] ?? ''))]
  if (names.length < 2) return <>{children(tables)}</>
  return names.map((name) => {
    const own = tables.filter((table) => (table[by] ?? '') === name)
    return (
      <Fold key={name} name={name} startsOpen={isOpen(own)}>
        {children(own)}
      </Fold>
    )
  })
}

function Fold({
  name,
  startsOpen,
  children,
}: {
  name: string
  startsOpen: boolean
  children: ReactNode
}) {
  const [isOpen, setOpen] = useState(startsOpen)
  return (
    <>
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => setOpen(!isOpen)}
        className={cn(line, 'gap-1.5 text-muted-foreground hover:bg-accent')}
      >
        <Chevron isOpen={isOpen} />
        <span className="truncate">{name}</span>
      </button>
      {isOpen && <div className="pl-3">{children}</div>}
    </>
  )
}

interface TableProps extends CatalogBrowserProps {
  table: TableEntry
}

function Table({ table: { name, full_name }, onTable, onColumn }: TableProps) {
  const [isOpen, setOpen] = useState(false)
  return (
    <div className="pb-1.5">
      <div className={cn(line, 'pr-0 hover:bg-accent')}>
        <button
          type="button"
          title={`Write ${full_name}`}
          onClick={() => onTable(inQuery(full_name))}
          className="-ml-2 min-w-0 flex-1 truncate py-1 pl-2 text-left font-bold"
        >
          {name}
        </button>
        <button
          type="button"
          aria-label={`Columns of ${name}`}
          aria-expanded={isOpen}
          onClick={() => setOpen(!isOpen)}
          className="grid size-7 shrink-0 place-items-center text-faint hover:text-foreground"
        >
          <Chevron isOpen={isOpen} />
        </button>
      </div>
      {isOpen && <Columns table={full_name} onColumn={onColumn} />}
    </div>
  )
}

function Columns({ table, onColumn }: { table: string; onColumn: (name: string) => void }) {
  const { connection } = useScope()
  const { data, isError } = useQuery({
    queryKey: ['columns', connection, table],
    queryFn: () => fetchConnectionColumns(connection!, table, about(`the columns of ${table}`)),
    staleTime: QUERY_STALE_TIME.never,
  })
  if (isError) return <Missing>Its columns could not be listed.</Missing>
  if (!data) return <Skeleton className="mx-2 my-1 h-20" />
  return data.columns.map((name) => <Column key={name} {...{ name, onColumn }} />)
}

interface ColumnProps {
  name: string
  /** How a query reads it, when it is not its name. */
  sql?: string
  onColumn: (sql: string) => void
}

function Column({ name, sql = name, onColumn }: ColumnProps) {
  return (
    <button
      type="button"
      title={`Write ${sql}`}
      onClick={() => onColumn(sql)}
      className={cn(line, 'hover:bg-accent')}
    >
      <span className="truncate">{name}</span>
    </button>
  )
}

function Missing({ children }: { children: string }) {
  return <p className="px-2 py-1 font-sans text-sm text-muted-foreground">{children}</p>
}

function Chevron({ isOpen }: { isOpen: boolean }) {
  return (
    <ChevronRight
      aria-hidden="true"
      className={cn('size-3.5 shrink-0 transition-transform', isOpen && 'rotate-90')}
    />
  )
}
