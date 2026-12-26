import { useRef } from 'react'
import { Link } from 'react-router-dom'
import {
  SortHead,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Value,
  cn,
} from '@stratif-io/design-system'
import { Pagination } from '@/components/shared/Pagination'
import { useAddressOf, useAsk } from '@/features/question/hooks/useAsk'
import { EVENT, usePaint } from '@/features/question/hooks/useWarehouse'
import { iconOf } from '@/lib/icons'
import { clock } from '@/lib/period'
import type { Event } from '@/types'
import { momentOf } from '../answer'
import { FIRST, cellOf } from '../columns'
import type { Columns } from '../hooks/useColumns'
import { PAGE, SORT, nextSort, type Sort } from '../hooks/useLastEvents'

const NARROW = 'first:pl-1 max-[1180px]:px-2 max-[1180px]:first:pl-1'
const HEAD = cn(
  'sticky top-0 z-10 whitespace-nowrap bg-background font-mono text-xs shadow-[inset_0_-1px_hsl(var(--border))]',
  NARROW
)

interface EventsTableProps extends Pick<Columns, 'columns' | 'properties'> {
  events: Event[]
  sort: Sort
  /** They answer the question before: the new ones are on their way. */
  old: boolean
  page: number
  total: number
  onPage: (page: number) => void
}

/** One event per line, or per card on a phone. */
export function EventsTable({
  events,
  columns,
  properties,
  sort,
  old,
  page,
  total,
  onPage,
}: EventsTableProps) {
  const ask = useAsk()
  const cards = useRef<HTMLUListElement>(null)
  const fade = cn('transition-opacity duration-200', old && 'opacity-40')
  const note = 'shrink-0 text-[13px] text-muted-foreground'
  const rest = columns.filter((column) => !FIRST.includes(column))
  return (
    <div className="flex flex-col">
      <div className="relative min-h-0 flex-1 *:absolute *:inset-0 max-desk:hidden">
        <Table className={fade}>
          <TableHeader className="[&_tr]:border-0">
            <TableRow className="hover:bg-transparent">
              {columns.map((column) =>
                FIRST.includes(column) ? (
                  <SortHead
                    key={column}
                    sorted={sort.sort_field === column ? sort.sort_order : undefined}
                    onSort={() => ask({ words: { [SORT]: nextSort(sort, column) } })}
                    className={HEAD}
                  >
                    {column}
                  </SortHead>
                ) : (
                  <TableHead key={column} className={HEAD}>
                    {column}
                  </TableHead>
                )
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {events.map((event, i) => (
              <TableRow key={i}>
                {columns.map((column) => (
                  <TableCell
                    key={column}
                    className={cn('h-[38px] max-w-[320px] truncate py-0', NARROW)}
                  >
                    {column === 'timestamp' ? (
                      momentOf(event.timestamp, clock())
                    ) : column === 'event_name' ? (
                      <EventName name={event.event_name} />
                    ) : column === 'user_id' ? (
                      <Person id={event.user_id} className="font-semibold hover:underline" />
                    ) : (
                      <Cell column={column} value={cellOf(event, column, properties)} />
                    )}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <ul ref={cards} className={cn('desk:hidden', fade)}>
        {events.map((event, i) => (
          <li key={i} className="relative border-b py-[9px] text-[15px]">
            <p className="flex items-center justify-between gap-4">
              <EventName name={event.event_name} className="font-semibold" />
              <span className={note}>{momentOf(event.timestamp, clock())}</span>
            </p>
            <p className="flex items-center justify-between gap-4 pl-[17px]">
              <Person
                id={event.user_id}
                className="min-w-[30%] truncate text-muted-foreground after:absolute after:inset-0"
              />
              <span className={cn(note, 'min-w-0 truncate')}>
                {rest
                  .map((column) => cellOf(event, column, properties))
                  .filter(Boolean)
                  .join(', ')}
              </span>
            </p>
          </li>
        ))}
      </ul>
      <Pagination
        page={page}
        size={PAGE}
        total={total}
        onPage={(next) => {
          onPage(next)
          cards.current?.scrollIntoView()
        }}
        className="mt-2"
      />
    </div>
  )
}

function Cell({ column, value }: { column: string; value: string | number }) {
  if (value === '') return null
  return <Value icon={iconOf({ name: column }, value)}>{String(value)}</Value>
}

function EventName({ name, className }: { name: string; className?: string }) {
  const paint = usePaint(EVENT)
  return (
    <span className={cn('flex min-w-0 items-center gap-2', className)}>
      <i
        className="size-[9px] shrink-0 rounded-[2px]"
        style={{ background: paint(name) }}
        aria-hidden="true"
      />
      <span className="truncate">{name}</span>
    </span>
  )
}

function Person({ id, className }: { id: string | null; className?: string }) {
  const addressOf = useAddressOf()
  if (!id) return null
  return (
    <Link to={addressOf({ path: '/people', words: { person: id } })} className={className}>
      {id}
    </Link>
  )
}
