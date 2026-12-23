import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react'
import { Button, cn, count } from '@stratif-io/design-system'

interface PaginationProps {
  /** The first one is 1. */
  page: number
  /** How many rows a page has. */
  size: number
  total: number
  onPage: (page: number) => void
  className?: string
}

/** Where we are in a long list, and the way to the rest of it. */
export function Pagination({ page, size, total, onPage, className }: PaginationProps) {
  const last = Math.ceil(total / size)
  if (last < 2) return null
  const ways = [
    { name: 'First page', Icon: ChevronsLeft, to: 1, isOff: page === 1 },
    { name: 'Previous page', Icon: ChevronLeft, to: page - 1, isOff: page === 1 },
    { name: 'Next page', Icon: ChevronRight, to: page + 1, isOff: page >= last },
    { name: 'Last page', Icon: ChevronsRight, to: last, isOff: page >= last },
  ]
  return (
    <nav
      aria-label="Pages"
      className={cn(
        'flex shrink-0 items-center justify-between text-[13.5px] text-muted-foreground',
        className
      )}
    >
      <span>
        {count((page - 1) * size + 1)}–{count(Math.min(page * size, total))} of {count(total)}
      </span>
      <span className="flex">
        {ways.map(({ name, Icon, to, isOff }) => (
          <Button
            key={name}
            variant="ghost"
            size="icon"
            aria-label={name}
            disabled={isOff}
            onClick={() => onPage(to)}
          >
            <Icon className="size-4" aria-hidden="true" />
          </Button>
        ))}
      </span>
    </nav>
  )
}
