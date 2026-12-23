import { useState } from 'react'
import { Button, cn } from '@stratif-io/design-system'
import { EVENT, usePaint, useProperties } from '@/features/question/hooks/useWarehouse'
import { isThisYear, saidDay, saidSecond } from '@/lib/moments'
import { clock } from '@/lib/period'
import { counted } from '@/lib/words'
import { NEAR, placeOfVisit, saidVisit, type Visit } from '../life'
import { everythingIn } from '../traits'
import { Traits } from './Traits'

const IN_LINE = 25 // events with some room between them

/** Every visit of somebody, the last one first. One of them is open. */
export function Visits({ visits }: { visits: Visit[] }) {
  const [open, setOpen] = useState(() => placeOfVisit(visits))
  const [isWhole, setWhole] = useState(false)
  const { paint } = usePaint(EVENT)
  const now = clock()
  const hasYears = visits.some(([{ at }]) => !isThisYear(at, now))
  // On a phone, what we know of them comes after: it must not be too far.
  const others = visits.length - NEAR
  const isCut = !isWhole && others > 2
  return (
    <div>
      <ul aria-label="Visits" className={hasYears ? '[--day:96px]' : '[--day:58px]'}>
        {visits.map((visit, i) => {
          const day = saidDay(visit[0].at, now)
          return (
            <li key={visit[0].at} className={cn(isCut && i >= NEAR && 'max-desk:hidden')}>
              <button
                type="button"
                aria-expanded={i === open}
                aria-label={`${day}, ${saidVisit(visit)}, ${counted(visit.length, 'event')}`}
                onClick={() => setOpen(i === open ? -1 : i)}
                className="grid h-9 w-full grid-cols-[var(--day)_138px_minmax(0,1fr)] items-center border-b text-left hover:bg-muted max-desk:h-11 max-desk:grid-cols-[var(--day)_122px_minmax(0,1fr)]"
              >
                <b className="font-semibold">{day}</b>
                <span className="text-[13.5px] text-muted-foreground">{saidVisit(visit)}</span>
                <span className={cn('flex', visit.length <= IN_LINE && 'gap-0.5')}>
                  {visit.map(({ name }, i) => (
                    <i
                      key={i}
                      className={cn(
                        'h-3 max-w-3 flex-1',
                        visit.length <= IN_LINE && 'rounded-[2px]'
                      )}
                      style={{ background: paint(name).fill }}
                    />
                  ))}
                </span>
              </button>
              {i === open && <Moments visit={visit} />}
            </li>
          )
        })}
      </ul>
      {isCut && (
        <Button variant="ghost" onClick={() => setWhole(true)} className="mt-1 w-full desk:hidden">
          Show the {others} other visits
        </Button>
      )}
    </div>
  )
}

/** What they did in a visit. Each event says all it knows. */
function Moments({ visit }: { visit: Visit }) {
  const [open, setOpen] = useState(-1)
  const { paint } = usePaint(EVENT)
  const known = useProperties()
  return (
    <ol className="pb-3.5 pl-(--day) pt-2">
      {visit.map(({ at, name, properties, isFirst }, i) => (
        <li key={i}>
          <button
            type="button"
            aria-expanded={i === open}
            onClick={() => setOpen(i === open ? -1 : i)}
            className={cn(
              '-ml-1.5 flex min-h-[27px] w-[calc(100%+6px)] items-center rounded-md pl-1.5 text-left font-medium hover:bg-muted max-desk:min-h-11',
              isFirst && 'font-bold'
            )}
          >
            <time className="w-[84px] shrink-0 text-[13.5px] font-[450] text-muted-foreground">
              {saidSecond(at)}
            </time>{' '}
            <i
              aria-hidden="true"
              className="mr-2 size-[9px] shrink-0 rounded-[2px]"
              style={{ background: paint(name).fill }}
            />
            {name}
          </button>
          {i === open && (
            <Traits
              of={name}
              traits={everythingIn(known, properties)}
              tight
              className="mb-2.5 ml-[101px] mt-0.5"
            />
          )}
        </li>
      ))}
    </ol>
  )
}
