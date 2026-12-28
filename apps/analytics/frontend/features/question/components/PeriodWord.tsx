import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Button, Input, WordPopover, YearStrip, cn } from '@stratif-io/design-system'
import { addDays, format } from 'date-fns'
import { useAnalytics } from '@/lib/analytics'
import { historyOf } from '@/lib/history'
import { PRESETS, clock, presetOf, said, writePeriod } from '@/lib/period'
import type { DateRange } from '@/types'
import { useAsk } from '../hooks/useAsk'
import { useScope } from '../hooks/useScope'
import { useDays } from '../hooks/useWarehouse'

/** "between Sep 14 and Dec 13", and every way to change it. */
export function PeriodWord({ end }: { end?: ReactNode }) {
  const { range } = useScope()
  const { before, words } = said(range, clock())
  return (
    <>
      {before && `${before} `}
      <WordPopover name="Period" word={words} end={end} className="w-[700px] p-3.5">
        {(close) => <PeriodMenu close={close} />}
      </WordPopover>
    </>
  )
}

function PeriodMenu({ close }: { close: () => void }) {
  const { range } = useScope()
  const { track } = useAnalytics()
  const ask = useAsk()
  const [draft, setDraft] = useState(range)
  const now = clock()
  const active = presetOf(range, now)
  const start = useRef<HTMLButtonElement>(null)
  useEffect(() => start.current?.focus({ preventScroll: true }), [])

  const show = (next: DateRange, name: string) => {
    track('date_range_changed', { range: name })
    setDraft(next)
    ask({ range: next })
  }
  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-4 gap-1.5 max-desk:grid-cols-2">
        {PRESETS.map((preset) => (
          <button
            key={preset.id}
            ref={preset === active ? start : undefined}
            type="button"
            aria-pressed={preset === active}
            onClick={() => {
              show(preset.range(now), preset.id)
              close()
            }}
            className={cn(
              'min-h-8 rounded-md px-2.5 text-left text-sm font-medium transition-colors max-desk:min-h-11',
              preset === active
                ? 'bg-primary text-primary-foreground'
                : 'bg-muted hover:bg-selected'
            )}
          >
            {preset.label}
          </button>
        ))}
      </div>
      <History
        range={draft}
        onChange={(next, done) => (done ? show(next, 'strip') : setDraft(next))}
      />
      <ExactDays
        key={Object.values(writePeriod(draft)).join()}
        range={draft}
        onChange={(next) => {
          show(next, 'exact')
          close()
        }}
      />
    </div>
  )
}

interface StripProps {
  range: DateRange
  onChange: (range: DateRange, done: boolean) => void
}

function History(props: StripProps) {
  const { data: counts, isLoading } = useDays()
  if (isLoading) return <div className="h-[104px] animate-pulse rounded-md bg-muted" />
  return counts?.size ? <Strip counts={counts} {...props} /> : null
}

function Strip({ counts, range, onChange }: StripProps & { counts: Map<string, number> }) {
  // Once: its scale does not change under the hand that moves the window.
  const [{ start, days, values, marks, at }] = useState(() => historyOf(counts, range, new Date()))
  return (
    <div>
      <YearStrip
        values={values}
        days={days}
        from={at(range.from ?? start)}
        to={at(range.to ?? new Date())}
        marks={marks}
        onChange={(from, to, done) =>
          onChange({ from: addDays(start, from), to: addDays(start, to) }, done)
        }
      />
      <p className="mt-1.5 text-[13px] text-faint">
        All your events, week by week. Move the window, or pull its sides.
      </p>
    </div>
  )
}

const FIELDS = [
  ['First day', 'date'],
  ['from', 'time'],
  ['Last day', 'date'],
  ['until', 'time'],
] as const

/** The days, and the hours for those who need them. */
function ExactDays({
  range,
  onChange,
}: {
  range: DateRange
  onChange: (range: DateRange) => void
}) {
  const written = (date: Date | null) => {
    if (!date) return ['', '']
    const [day, time] = format(date, 'yyyy-MM-dd HH:mm').split(' ')
    return [day, time === '00:00' ? '' : time]
  }
  const [fields, setFields] = useState([...written(range.from), ...written(range.to)])
  const [firstDay, fromTime, lastDay, untilTime] = fields
  const from = new Date(`${firstDay}T${fromTime || '00:00'}`)
  const to = new Date(`${lastDay}T${untilTime || '00:00'}`)
  // A last day without hours is a whole one.
  const isRight = from <= to || (firstDay === lastDay && firstDay !== '' && !untilTime)

  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault()
        onChange({ from, to })
      }}
    >
      {FIELDS.map(([label, type], i) => (
        <label key={label} className="grid gap-1 text-[13px] text-muted-foreground">
          {label}
          <Input
            type={type}
            value={fields[i]}
            onChange={({ target }) =>
              setFields(fields.map((field, k) => (k === i ? target.value : field)))
            }
            className={type === 'date' ? 'w-[142px]' : 'w-[104px]'}
          />
        </label>
      ))}
      <Button type="submit" disabled={!isRight} className="ml-auto">
        Show these days
      </Button>
      <p className="w-full text-[13px] text-faint">
        Days and hours are those of your warehouse, whatever the clock of this computer says.
      </p>
    </form>
  )
}
