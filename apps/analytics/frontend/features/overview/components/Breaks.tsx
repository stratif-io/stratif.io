import { useState } from 'react'
import { cn, count, Fall, Habit, percent } from '@stratif-io/design-system'
import { daysOf, type About } from '@/lib/thread'
import { eventName } from '@/lib/words'
import type { Break } from '@/types'
import { isOver, saysOf } from '../breaks'
import { useWayTo } from '../hooks/useWayTo'

interface Props {
  breaks: Break[]
  about: About
  /** They answer the question before. */
  old: boolean
}

/**
 * What goes wrong. The first one is the title of the page: here is its proof, and the others.
 * They come after the rest of the page, or go away: their place opens and closes.
 */
export function Breaks({ breaks, about, old }: Props) {
  const wayTo = useWayTo()
  const isOpen = breaks.length > 0
  const [shown, setShown] = useState(breaks)
  if (isOpen && breaks !== shown) setShown(breaks)
  const [first, ...others] = shown
  return (
    <div
      aria-hidden={!isOpen}
      // Nobody opens the people of the question before, by the keyboard either.
      {...((old || !isOpen) && { inert: '' })}
      className={cn(
        'grid transition-[grid-template-rows,opacity,visibility] duration-500',
        isOpen ? 'grid-rows-[1fr]' : 'invisible grid-rows-[0fr] opacity-0',
        old && 'opacity-40 duration-200'
      )}
    >
      {/* What is around the words when they have the focus is not cut. */}
      <div className="-mx-1.5 min-h-0 overflow-hidden px-1.5">
        <div
          className={cn(
            'grid grid-cols-[minmax(0,1fr)] items-start gap-x-[34px] gap-y-8 pb-9 pt-1',
            others.length === 1 && 'desk:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]',
            others.length === 2 && 'desk:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)]'
          )}
        >
          {first && <FallOf one={first} about={about} className="h-[150px]" />}
          {others.map((one) => (
            // The figures start at the same height. On a phone, each sentence comes before its own.
            <div key={one.sql} className="flex flex-col gap-2.5 max-desk:flex-col-reverse">
              <FallOf one={one} about={about} className="h-[88px]" />
              <Habit
                says={saysOf(one, about).map((piece) =>
                  typeof piece === 'string'
                    ? piece
                    : { ...piece, onSelect: () => wayTo.people(one) }
                )}
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function FallOf({ one, about, className }: { one: Break; about: About; className: string }) {
  const since = {
    at: one.weeks.filter(({ from }) => from <= one.from).length - 1,
    day: daysOf({ from: one.from, to: one.from }, about.now).words,
  }
  if (one.kind === 'people') {
    const points = one.weeks.map(({ people }) => people)
    const last = points[points.length - 1]
    const when = isOver(one, about) ? '' : ' last week'
    return (
      <Fall
        label="How many of them came, week after week"
        line={{ points, end: { value: last, text: count(last) + when } }}
        since={since}
        format={(value) => `${count(value)} people a week`}
        className={className}
      />
    )
  }
  const { start, end, share, elsewhere, weeks } = one
  return (
    <Fall
      label={`How often ${eventName(start)} leads to ${eventName(end)}, week after week`}
      line={{
        points: weeks.map((week) => week.share),
        end: { value: share, text: percent(share) },
      }}
      others={
        elsewhere === null
          ? undefined
          : {
              points: weeks.map((week) => week.elsewhere),
              end: { value: elsewhere, text: `${percent(elsewhere)} elsewhere` },
            }
      }
      since={since}
      format={percent}
      className={className}
    />
  )
}
