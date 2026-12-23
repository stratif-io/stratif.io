import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@stratif-io/design-system'

/** The queries that ran, the latest first. A click takes one again. */
export function LastQueries({ last, onTake }: { last: string[]; onTake: (sql: string) => void }) {
  if (!last.length) return null
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm">
          Last queries
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="max-h-[min(420px,var(--radix-dropdown-menu-content-available-height))] w-[min(520px,calc(100vw-32px))] overflow-y-auto"
      >
        {last.map((sql) => (
          <DropdownMenuItem
            key={sql}
            onSelect={() => onTake(sql)}
            className="font-mono text-[13px]"
          >
            <span className="line-clamp-2 min-w-0 break-words font-normal [font-variant-ligatures:none]">
              {sql}
            </span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
