import type { ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'

interface PropertyGroupProps {
  title: string
  /** What it holds, to read without opening it. */
  names: string[]
  count: ReactNode
  isOpen: boolean
  onToggle: () => void
  children: ReactNode
}

/** Properties of one kind, behind their names. */
export function PropertyGroup({
  title,
  names,
  count,
  isOpen,
  onToggle,
  children,
}: PropertyGroupProps) {
  return (
    <div className="border-b">
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={onToggle}
        className="-mx-2 flex min-h-10 w-[calc(100%+1rem)] items-center gap-2 rounded-md px-2 text-left text-sm hover:bg-accent max-desk:min-h-11"
      >
        <ChevronRight
          aria-hidden="true"
          className={cn(
            'size-4 shrink-0 text-faint transition-transform motion-reduce:transition-none',
            isOpen && 'rotate-90'
          )}
        />
        <span className="shrink-0 font-medium">{title}</span>{' '}
        {!isOpen && <span className="min-w-0 truncate text-faint">{names.join(', ')}</span>}{' '}
        <span className="ml-auto shrink-0 pl-2 tabular-nums text-faint">{count}</span>
      </button>
      {isOpen && <div className="pb-3">{children}</div>}
    </div>
  )
}
