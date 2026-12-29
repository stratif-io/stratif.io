import { useEffect, useId, useState } from 'react'
import { ChevronRight, Loader2 } from 'lucide-react'
import { Button, Checkbox, PageHeader, Segmented, cn } from '@stratif-io/design-system'
import { SqlView } from '@/features/question/components/SqlView'
import { brief, counted } from '@/lib/words'
import { useAppStore } from '@/stores'
import type { QueryHistoryEntry } from '@/stores/app-store'

const TICK = 200 // ms

const STATES = [
  { value: 'all', label: 'All' },
  { value: 'running', label: 'Running' },
  { value: 'done', label: 'Answered' },
  { value: 'failed', label: 'Failed' },
]

/** Every query of the session, the latest first, and what became of it. */
export function QueryLogPage() {
  const log = useAppStore((state) => state.queryLog)
  const waiting = useAppStore((state) => state.queuedQueries)
  const clear = useAppStore((state) => state.clearQueryLog)
  const [state, setState] = useState('all')
  const [hasMenus, setMenus] = useState(false)
  const menus = useId()

  const forMenus = log.filter((query) => query.auxiliary).length
  const queries = hasMenus ? log : log.filter((query) => !query.auxiliary)
  const of = (state: string) =>
    state === 'all' ? queries : queries.filter((query) => query.status === state)
  const [running, failed, stopped] = ['running', 'failed', 'stopped'].map((one) => of(one).length)
  const notes = [
    running && `${running} running`,
    waiting && `${waiting} waiting`,
    failed && `${failed} failed`,
    stopped && `${stopped} stopped`,
  ].filter(Boolean)
  const allWell = queries.length === 1 ? 'It answered.' : 'All of them answered.'

  return (
    <div>
      <PageHeader
        title={
          queries.length
            ? `${counted(queries.length, 'query', 'queries')} this session`
            : 'No query yet'
        }
        subtitle={
          notes.length
            ? `${notes.join(', ')}.`
            : queries.length
              ? allWell
              : 'Each page asks your warehouse something. You will find here what it asked, and how long it took.'
        }
      />
      {log.length > 0 && (
        <div className="mt-[22px] flex flex-wrap items-center gap-x-5 gap-y-2">
          {queries.length > 0 && (
            <Segmented
              label="Which queries"
              options={STATES.map(({ value, label }) => ({
                value,
                label: `${label} ${of(value).length}`,
              }))}
              value={state}
              onChange={setState}
              className="max-desk:w-full"
            />
          )}
          {forMenus > 0 && (
            <label
              htmlFor={menus}
              className="flex cursor-pointer items-center gap-2 text-muted-foreground max-desk:min-h-11"
            >
              <Checkbox
                id={menus}
                checked={hasMenus}
                onCheckedChange={(on) => setMenus(on === true)}
              />
              Show the {forMenus === 1 ? 'one that fills' : `${forMenus} that fill`} the menus
            </label>
          )}
          <Button variant="ghost" size="sm" onClick={clear} className="ml-auto">
            Clear
          </Button>
        </div>
      )}
      {of(state).length > 0 ? (
        <ul className="mt-3 border-t">
          {of(state).map((query) => (
            <Query key={query.id} query={query} />
          ))}
        </ul>
      ) : (
        queries.length > 0 && <p className="mt-5 text-muted-foreground">None of them.</p>
      )}
    </div>
  )
}

/** Its line, and its SQL after a click. */
function Query({ query }: { query: QueryHistoryEntry }) {
  const [isOpen, setOpen] = useState(false)
  const parts = query.sql ? [query.sql].flat() : []
  const line = (
    <>
      <ChevronRight
        aria-hidden="true"
        className={cn(
          'size-3.5 text-faint transition-transform',
          isOpen && 'rotate-90',
          !parts.length && 'invisible'
        )}
      />
      <span className="truncate font-semibold">{query.cardName}</span>
      <span className="truncate text-muted-foreground max-desk:col-start-2 max-desk:row-start-2">
        {query.querySnippet}
        {parts.length > 1 && `, ${parts.length} queries`}
      </span>
      <Took {...query} />
      <time className="text-right text-[13px] text-faint max-desk:col-start-3 max-desk:row-start-2">
        {new Date(query.startedAt).toLocaleTimeString('en-GB')}
      </time>
    </>
  )
  const grid =
    'grid min-h-[37px] w-full grid-cols-[14px_190px_minmax(0,1fr)_auto_72px] items-center gap-x-3 px-1 text-left max-desk:grid-cols-[14px_minmax(0,1fr)_auto] max-desk:py-2.5'
  return (
    <li className="border-b">
      {parts.length ? (
        <button
          type="button"
          aria-expanded={isOpen}
          onClick={() => setOpen(!isOpen)}
          className={cn(grid, 'transition-colors hover:bg-muted')}
        >
          {line}
        </button>
      ) : (
        <div className={grid}>{line}</div>
      )}
      {isOpen && (
        <div className="flex flex-col gap-5 pb-5 pl-[30px] pt-1 max-desk:pl-0">
          {parts.map((sql, i) => (
            <SqlView key={i} sql={sql} address={query.address} />
          ))}
        </div>
      )}
    </li>
  )
}

/** The time that it took, or that it has been taking so far. */
function Took({ startedAt, finishedAt, status }: QueryHistoryEntry) {
  const [now, setNow] = useState(Date.now)
  const isRunning = status === 'running'
  useEffect(() => {
    if (!isRunning) return
    const timer = setInterval(() => setNow(Date.now()), TICK)
    return () => clearInterval(timer)
  }, [isRunning])

  const time = brief(Math.max(0, (finishedAt ?? now) - startedAt))
  return (
    <span
      className={cn(
        'flex items-center justify-end gap-1.5 text-[13px] text-muted-foreground max-desk:col-start-3 max-desk:row-start-1',
        status === 'failed' && 'text-hot-ink'
      )}
    >
      {isRunning && <Loader2 aria-hidden="true" className="size-3.5 animate-spin" />}
      {status === 'failed' || status === 'stopped' ? `${status} after ${time}` : time}
    </span>
  )
}
