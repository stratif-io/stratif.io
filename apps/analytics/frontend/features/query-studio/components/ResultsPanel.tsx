import { useEffect, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  cn,
} from '@stratif-io/design-system'
import { Pagination } from '@/components/shared/Pagination'
import { brief, counted } from '@/lib/words'
import type { QueryStudioResponse } from '@/types'

const PAGE = 50 // rows
const LONG = 60 // letters

/** A year or an id is a number too, but nobody counts with it. */
const isName = (column: string) => /(^|_)(id|year|code)$/i.test(column)

interface ResultsPanelProps {
  result?: QueryStudioResponse
  /** There can be more rows. */
  isCut?: boolean
  /** These rows are those of the query before. */
  isRunning: boolean
}

/** What a query found, or why it did not. */
export function ResultsPanel({ result, isCut, isRunning }: ResultsPanelProps) {
  const [page, setPage] = useState(1)
  useEffect(() => setPage(1), [result])

  const fade = cn('transition-opacity duration-200', isRunning && 'opacity-40')
  if (!result) return <p className="text-sm text-muted-foreground">What it finds will be here.</p>
  if (result.error)
    return (
      <div role="alert" className={fade}>
        <p className="font-semibold">Your warehouse did not run it</p>
        <pre className="mt-2 overflow-x-auto text-[13px] leading-[1.6] text-hot-ink">
          {result.error}
        </pre>
      </div>
    )

  const { columns, rows, execution_time_ms } = result
  const isNumber = columns.map((_, i) => rows.some((row) => typeof row[i] === 'number'))
  const howMany = counted(rows.length, 'row')
  const time = execution_time_ms ? brief(execution_time_ms) : 'under 1 ms'
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <p role="status" className={cn('text-sm text-muted-foreground', fade)}>
        {isCut ? `The first ${howMany}, in ${time}. There can be more.` : `${howMany} in ${time}`}
      </p>
      {rows.length > 0 && (
        <>
          <div className="relative mt-1 flex-1 desk:min-h-[260px] desk:*:absolute desk:*:inset-0">
            <Table key={page} className={fade}>
              <TableHeader className="[&_tr]:border-0">
                <TableRow className="hover:bg-transparent">
                  {columns.map((column, i) => (
                    <TableHead
                      key={i}
                      className={cn(
                        'sticky top-0 z-10 whitespace-nowrap bg-background font-mono text-xs shadow-[inset_0_-1px_hsl(var(--border))] first:pl-1 last:pr-1.5',
                        isNumber[i] && 'text-right'
                      )}
                    >
                      {column}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.slice((page - 1) * PAGE, page * PAGE).map((row, i) => (
                  <TableRow key={i}>
                    {row.map((value, j) => (
                      <TableCell
                        key={j}
                        className={cn(
                          'whitespace-nowrap py-[8.5px] align-top leading-5 first:pl-1 last:pr-1.5',
                          isNumber[j] && 'text-right'
                        )}
                      >
                        <Value value={value} isName={isName(columns[j])} />
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <Pagination
            page={page}
            size={PAGE}
            total={rows.length}
            onPage={setPage}
            className="mt-2"
          />
        </>
      )}
    </div>
  )
}

function Value({ value, isName }: { value: unknown; isName: boolean }) {
  if (value === null || value === undefined)
    return <span className="font-mono text-[13px] text-faint">null</span>
  if (typeof value === 'number' && !isName)
    return <>{value.toLocaleString('en-US', { maximumFractionDigits: 20 })}</>
  const text = typeof value === 'object' ? JSON.stringify(value) : String(value)
  const isJson = typeof value === 'object' || /^\s*[[{]/.test(text)
  return isJson || text.length > LONG ? <Long text={text} /> : <>{text}</>
}

function inLines(text: string): string {
  try {
    return JSON.stringify(JSON.parse(text), null, 2)
  } catch {
    return text
  }
}

/** The start of a long text, and all of it after a click. */
function Long({ text }: { text: string }) {
  const [isOpen, setOpen] = useState(false)
  return (
    <span className="flex items-start gap-1">
      <span
        className={cn(
          'max-w-[420px]',
          isOpen ? 'whitespace-pre-wrap break-words font-mono text-[13px]' : 'truncate'
        )}
      >
        {isOpen ? inLines(text) : text}
      </span>
      <button
        type="button"
        aria-label={isOpen ? 'Collapse' : 'Expand'}
        aria-expanded={isOpen}
        onClick={() => setOpen(!isOpen)}
        className="-my-2 grid size-9 shrink-0 place-items-center rounded-md text-faint hover:text-foreground max-desk:-my-3 max-desk:size-11"
      >
        <ChevronDown
          aria-hidden="true"
          className={cn('size-3.5 transition-transform', isOpen && 'rotate-180')}
        />
      </button>
    </span>
  )
}
