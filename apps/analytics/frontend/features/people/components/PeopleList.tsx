import type { KeyboardEvent } from 'react'
import { Button, Input, Skeleton, cn } from '@stratif-io/design-system'
import { Search } from 'lucide-react'
import { Failed } from '@/features/question/components/Failed'
import { saidMoment } from '@/lib/moments'
import { clock } from '@/lib/period'
import { counted, people } from '@/lib/words'
import type { usePeople } from '../hooks/usePeople'

interface PeopleListProps {
  list: ReturnType<typeof usePeople>
  typed: string
  onType: (typed: string) => void
  person: string | undefined
  onChoose: (person: string) => void
}

/** Those who were here, the last ones first. The arrows go from one to the next. */
export function PeopleList({ list, typed, onType, person, onChoose }: PeopleListProps) {
  const { people: shown = [], total, search } = list
  const now = clock()
  // Tab goes to a single line: the others are an arrow away.
  const stop = shown.some(({ user_id }) => user_id === person) ? person : shown[0]?.user_id

  const walk = (event: KeyboardEvent) => {
    const by = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (!by) return
    event.preventDefault()
    const lines = [...event.currentTarget.querySelectorAll('button')]
    lines[lines.indexOf(document.activeElement as HTMLButtonElement) + by]?.focus()
  }

  return (
    <section aria-label="People" className="flex min-h-0 flex-col desk:pt-[18px]">
      <div className="relative">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2"
        />
        <Input
          type="search"
          aria-label="Find a user ID"
          placeholder="Find a user ID"
          value={typed}
          onChange={(event) => onType(event.target.value)}
          className="pl-[34px]"
        />
      </div>
      {list.error ? (
        <Failed query={list} />
      ) : total === undefined ? (
        <Waiting />
      ) : (
        <>
          <p role="status" className="px-2.5 pb-1.5 pt-3 text-[13px] text-faint wrap-anywhere">
            {total ? people(total) : `Nobody with “${search}” in their ID was here`}
          </p>
          <div
            className={cn(
              // On a small screen, a few of them: the person is just below.
              'min-h-0 flex-1 overflow-y-auto transition-opacity duration-200 max-desk:max-h-[238px]',
              list.isPlaceholderData && 'opacity-40'
            )}
          >
            <ul onKeyDown={walk}>
              {shown.map(({ user_id, event_count, last_seen }) => (
                <li key={user_id}>
                  <button
                    type="button"
                    aria-pressed={user_id === person}
                    tabIndex={user_id === stop ? 0 : -1}
                    onClick={() => onChoose(user_id)}
                    className="group w-full rounded-[7px] px-2.5 py-[7px] text-left -outline-offset-2 hover:bg-muted aria-pressed:bg-selected"
                  >
                    <span className="block truncate font-semibold">{user_id}</span>
                    <span className="block text-[12.5px] text-faint group-aria-pressed:text-muted-foreground">
                      {counted(event_count, 'event')}, {saidMoment(last_seen, now)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {list.hasNextPage && (
              <Button
                variant="ghost"
                loading={list.isFetchingNextPage}
                onClick={() => void list.fetchNextPage()}
                className="w-full"
              >
                Show more
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  )
}

function Waiting() {
  return (
    <div className="space-y-4 px-2.5 pt-4">
      {Array.from({ length: 10 }, (_, i) => (
        <Skeleton key={i} className="h-9" />
      ))}
    </div>
  )
}
