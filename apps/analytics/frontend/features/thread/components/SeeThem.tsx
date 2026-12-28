import { Link } from 'react-router-dom'
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@stratif-io/design-system'
import { useAddressOf } from '@/features/question/hooks/useAsk'
import { useScope } from '@/features/question/hooks/useScope'
import { peopleOf, writePeople } from '@/lib/people'
import { pageAt } from '@/pages'
import { useAppStore } from '@/stores'
import type { Stitch } from '@/types'

/** Where to see these people, and what each page tells. The others are in the menu of the app. */
const PAGES = [
  ['/people', 'one by one'],
  ['/trends', 'what they do over time'],
  ['/paths', 'what they do, step by step'],
  ['/funnel', 'where they stop'],
  ['/retention', 'whether they come back'],
  ['/events', 'everything they did'],
  ['/dashboard', 'their main numbers'],
] as const

/** Takes the people of a line to the other pages, which then only speak of them. */
export function SeeThem({ thread }: { thread: Stitch[] }) {
  const scope = useScope()
  const addressOf = useAddressOf()
  const left = useAppStore((state) => state.pageWords)
  const people = writePeople(peopleOf(scope, thread))
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost">See them in…</Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {PAGES.map(([path, note]) => (
          <DropdownMenuItem key={path} asChild>
            <Link
              to={addressOf({
                path,
                words: Object.fromEntries(new URLSearchParams(left[path])),
                people,
              })}
            >
              {pageAt(path)!.name}
              <span className="ml-auto pl-6 text-[12.5px] font-normal text-faint">{note}</span>
            </Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
