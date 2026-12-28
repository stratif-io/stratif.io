import { useState } from 'react'
import { cn, count, Habit, percent, Turn } from '@stratif-io/design-system'
import { propertyNamed, valueName } from '@/lib/conditions'
import { daysOf, type About } from '@/lib/thread'
import { eventName } from '@/lib/words'
import type { Break, Found } from '@/types'
import { isOver, nameOf, placeOf, saysOf, shortPlaceOf } from '../breaks'
import { useWay } from '../hooks/useWay'
import { nextOf, wayTo } from '../ways'

interface Props {
  found: Found
  about: About
  /** They answer the question before. */
  old: boolean
}

/**
 * What goes wrong. The first one is the title of the page: here is its proof, and the others, with
 * what goes better. They come after the rest of the page, or go away: their place opens and closes.
 */
export function Breaks({ found, about, old }: Props) {
  const isOpen = found.breaks.length > 0 || found.better !== null
  const [shown, setShown] = useState(found)
  if (isOpen && found !== shown) setShown(found)
  const [first, ...others] = shown.breaks
  const { better } = shown
  const small = others.length + (better ? 1 : 0)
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
            first && small === 1 && 'desk:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]',
            // Three of them in a row need a large screen: their words would be too narrow.
            first &&
              small === 2 &&
              'desk:grid-cols-2 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)]'
          )}
        >
          {first && (
            <TurnOf
              one={first}
              about={about}
              // As tall as what is beside it.
              className={cn(
                'h-[150px]',
                small === 1 && 'desk:h-auto desk:max-h-[240px] desk:self-stretch',
                small === 2 && 'desk:max-xl:col-span-2 xl:h-auto xl:max-h-[240px] xl:self-stretch'
              )}
            />
          )}
          {others.map((one) => (
            <Beside key={one.sql} one={one} about={about} />
          ))}
          {better && <Beside one={better} about={about} better isAlone={!first} />}
        </div>
      </div>
    </div>
  )
}

interface TurnOfProps {
  one: Break
  about: About
  /** It goes up. */
  better?: boolean
  className?: string
}

/** A figure and its words. All the figures start at the same height. */
function Beside({ isAlone, ...props }: TurnOfProps & { isAlone?: boolean }) {
  const { one, about, better } = props
  const go = useWay()
  const people = wayTo(one)
  const next = nextOf(one, about)
  return (
    <div
      className={cn(
        // On a phone, each sentence comes before its own.
        'flex flex-col gap-2.5 max-desk:flex-col-reverse',
        isAlone &&
          'desk:grid desk:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] desk:items-center desk:gap-[34px]'
      )}
    >
      <TurnOf {...props} className="h-[88px]" />
      <Habit
        says={saysOf(one, about, better).map((piece) => {
          if (typeof piece === 'string') return piece
          return people ? { ...piece, onSelect: () => go(people) } : piece.text
        })}
        next={people ? undefined : { label: next.label, onSelect: () => go(next.way) }}
      />
    </div>
  )
}

const peopleAWeek = (value: number) => `${count(value)} people a week`

function TurnOf({ one, about, ...props }: TurnOfProps) {
  const figure = {
    ...props,
    since: {
      at: one.weeks.filter(({ from }) => from <= one.from).length - 1,
      day: daysOf({ from: one.from, to: one.from }, about.now).words,
    },
  }
  if (one.kind === 'people') {
    const points = one.weeks.map(({ people }) => people)
    const last = points[points.length - 1]
    const when = isOver(one, about) ? '' : ' last week'
    return (
      <Turn
        {...figure}
        label="How many of them came, week after week"
        line={{ points, name: count(last) + when }}
        format={peopleAWeek}
      />
    )
  }
  if (one.kind === 'source') {
    const { gained, weeks } = one
    const property = propertyNamed(Object.keys(one.group)[0], about.properties)
    return (
      <Turn
        {...figure}
        label={`How many people come ${placeOf(one.group, about)}, week after week`}
        line={{ points: weeks.map(({ people }) => people), name: nameOf(one.group, about) }}
        others={
          gained
            ? {
                points: weeks.map((week) => week.gained),
                name: valueName(property, gained.value),
              }
            : undefined
        }
        format={peopleAWeek}
      />
    )
  }
  const { because, elsewhere, weeks } = one
  const others = because
    ? {
        points: weeks.map(({ part }) => part ?? null),
        name: `part ${shortPlaceOf(because.group, about)}`,
      }
    : elsewhere !== null
      ? { points: weeks.map((week) => week.elsewhere), name: 'elsewhere' }
      : undefined
  const often =
    one.kind === 'step'
      ? `How often ${eventName(one.start)} leads to ${eventName(one.end)}`
      : 'How many new people come back within a week'
  const place = placeOf(one.group, about)
  return (
    <Turn
      {...figure}
      label={`${often}${place && ` ${place}`}, week after week`}
      line={{
        points: weeks.map(({ share }) => share),
        // Alone, it is what the title says.
        name: others && (nameOf(one.group, about) || 'everybody'),
      }}
      others={others}
      format={percent}
    />
  )
}
