import type { ReactNode } from 'react'
import { SaveStatus } from '@stratif-io/design-system'
import { TYPOGRAPHY } from '@/lib/constants'

/** What became of a change that was sent to the server. */
export interface Save {
  isPending: boolean
  isSuccess: boolean
  isError: boolean
  error: Error | null
}

function statusOf(saves: Save[]) {
  if (saves.some(({ isPending }) => isPending)) return 'saving'
  if (saves.some(({ isError }) => isError)) return 'error'
  return saves.some(({ isSuccess }) => isSuccess) ? 'saved' : 'idle'
}

/** Something that did not work, and why. */
export function Problem({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="mt-3 whitespace-pre-line break-words text-sm text-hot-ink">
      {children}
    </p>
  )
}

interface StepProps {
  title: string
  /** What it is for. */
  line: ReactNode
  /** What saves itself here. */
  saves?: Save[]
  onRetry?: () => void
  /** At the end of the line of the title. */
  action?: ReactNode
  children: ReactNode
}

/** One step in the settings of a connection. */
export function Step({ title, line, saves = [], onRetry, action, children }: StepProps) {
  const failure = saves.find(({ isError }) => isError)
  return (
    <section>
      <div className="flex min-h-9 flex-wrap items-center gap-x-4 gap-y-2">
        <h2 className={TYPOGRAPHY.sectionTitle}>{title}</h2>
        <SaveStatus status={statusOf(saves)} onRetry={onRetry} />
        {action && <div className="ml-auto">{action}</div>}
      </div>
      <p className="mt-1 max-w-[76ch] text-muted-foreground">{line}</p>
      {failure && <Problem>The last change is not saved: {failure.error?.message}</Problem>}
      {children}
    </section>
  )
}
