import type { ReactNode } from 'react'
import { ArrowLeft, Check } from 'lucide-react'
import { Link } from 'react-router-dom'
import { TYPOGRAPHY } from '@/lib/constants'
import { cn } from '@/lib/utils'
import type { TestStatus } from '../hooks/useConnectionsData'
import { STEPS, type ConnectionStep } from '../steps'

const STATUS: Record<TestStatus, { words: string; dot: string }> = {
  testing: { words: 'Testing…', dot: 'animate-pulse bg-mark' },
  connected: { words: 'Connected', dot: 'bg-success' },
  failed: { words: 'Failed', dot: 'bg-hot' },
}

interface ConnectionSetupLayoutProps {
  title: string
  /** Under the title, for a connection that has no engine yet. */
  line?: string
  engine?: string
  status?: TestStatus
  step: ConnectionStep
  /** Opens a step. Without it, the other steps have to wait. */
  onStep?: (step: ConnectionStep) => void
  done?: ConnectionStep[]
  /** The table that holds the events. */
  table?: string
  children: ReactNode
}

/** The four steps that make a connection, and the one that is open. */
export function ConnectionSetupLayout({
  title,
  line,
  engine,
  status,
  step,
  onStep,
  done = [],
  table,
  children,
}: ConnectionSetupLayoutProps) {
  return (
    <>
      <Link
        to="/connections"
        className="-ml-1.5 inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 text-sm font-medium text-muted-foreground hover:text-foreground max-desk:min-h-11"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        Connections
      </Link>
      <h1 className={cn(TYPOGRAPHY.pageTitle, 'mt-2 break-words')}>{title}</h1>
      <div className="mt-[7px] flex flex-wrap items-center gap-x-2.5 text-[15.5px] text-muted-foreground">
        {line && <p>{line}</p>}
        {engine && <span>{engine}</span>}
        {status && (
          <span data-testid="conn-status" className="flex items-center gap-1.5">
            <span aria-hidden="true" className={cn('size-2 rounded-full', STATUS[status].dot)} />
            {STATUS[status].words}
          </span>
        )}
      </div>
      <div className="mt-7 grid grid-cols-[186px_minmax(0,1fr)] gap-9 max-[1180px]:block">
        <nav
          aria-label="Setup steps"
          className="flex flex-col gap-0.5 max-[1180px]:-ml-2.5 max-[1180px]:mb-6 max-[1180px]:flex-row"
        >
          {STEPS.map(({ id, label }, index) => {
            const isOpen = id === step
            const isDone = done.includes(id)
            return (
              <button
                key={id}
                type="button"
                data-testid={`step-nav-${id}`}
                data-active={isOpen}
                data-completed={isDone}
                aria-current={isOpen ? 'step' : undefined}
                disabled={!onStep && !isOpen}
                onClick={() => onStep?.(id)}
                className={cn(
                  'flex gap-2.5 rounded-md px-2.5 py-1.5 text-left text-sm leading-5 max-desk:min-h-11 max-desk:items-center',
                  isOpen
                    ? 'bg-selected font-semibold'
                    : 'font-medium text-muted-foreground enabled:hover:bg-accent disabled:opacity-60'
                )}
              >
                <span
                  aria-hidden="true"
                  className="grid h-5 w-4 shrink-0 place-items-center text-faint max-desk:hidden"
                >
                  {isDone ? <Check className="size-4" /> : index + 1}
                </span>
                <span className="min-w-0">
                  {label}
                  {isDone && <span className="sr-only">, done</span>}
                  {id === 'events' && table && (
                    <span className="block truncate font-mono text-xs font-normal text-faint max-[1180px]:hidden">
                      {table}
                    </span>
                  )}
                </span>
              </button>
            )
          })}
        </nav>
        <div className="max-w-[860px]">{children}</div>
      </div>
    </>
  )
}
