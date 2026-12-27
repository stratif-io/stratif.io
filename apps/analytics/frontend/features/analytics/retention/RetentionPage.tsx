import { Cohorts, Curves } from '@stratif-io/design-system'
import { addDays, subDays } from 'date-fns'
import { Ending } from '@/features/question/components/Ending'
import { QuestionPage } from '@/features/question/components/QuestionPage'
import { UnitWord } from '@/features/question/components/UnitWord'
import { useAsk } from '@/features/question/hooks/useAsk'
import { useFollow } from '@/features/question/hooks/useFollow'
import { useScope } from '@/features/question/hooks/useScope'
import { literal, useSqlWords } from '@/features/question/hooks/useSqlWords'
import { daysWith } from '@/lib/people'
import { bestUnit, clock } from '@/lib/period'
import { comingBack } from '@/lib/words'
import { PEOPLE } from '../trends/measures'
import { behind } from './answer'
import { useRetention } from './hooks/useRetention'
import { cohortUnit, cohortUnits, isLong, type Unit } from './units'

/** How many days to look at before a change, and after it. */
const AROUND: Record<Unit, number> = { day: 7, week: 28, month: 91, quarter: 182, year: 365 }

export function RetentionPage() {
  const { unit: last, period, range, filters } = useScope()
  const days = period?.days ?? null
  const units = cohortUnits(days)
  const unit = cohortUnit(last, days)
  const { query, shown, retention } = useRetention(unit)
  const ask = useAsk()
  const { sewIn } = useFollow()

  const seeThem = (start: string, later: number, by: Unit) => {
    const { thread, first, last } = behind(start, later, by)
    sewIn(daysWith(range, first, last, clock()), ...thread)
  }
  const seeTheChange = (since: string, by: Unit) => {
    const day = new Date(`${since}T00:00`)
    ask({
      path: '/trends',
      words: { measure: PEOPLE.value },
      range: { from: subDays(day, AROUND[by]), to: addDays(day, AROUND[by] - 1) },
      unit: bestUnit(2 * AROUND[by]),
    })
  }
  const next = () => {
    if (!shown || !retention) return undefined
    const { alone, since, isNobody } = retention
    if (alone) return { label: 'See who they are', onSelect: () => seeThem(alone, 0, shown.unit) }
    if (since)
      return {
        label: 'See what else changed then',
        onSelect: () => seeTheChange(since, shown.unit),
      }
    if (isNobody && isLong(shown.unit) && units.includes('week'))
      return { label: 'Ask for each week', onSelect: () => ask({ unit: 'week' }) }
  }
  return (
    <QuestionPage
      chart="retention"
      query={query}
      answer={
        shown &&
        retention && {
          title: retention.title,
          detail: [retention.detail, comingBack(filters.event_name)].join(' ').trim(),
          next: next(),
        }
      }
      isEmpty={retention?.rows.length === 0}
      views={['chart', 'sql']}
      sql={shown?.sql}
      words={useSqlWords({ Unit: [literal(unit)] })}
      sentence={
        <>
          How many people came back each <UnitWord unit={unit} units={units} end="," /> of those who
          arrived <Ending />
        </>
      }
    >
      {shown && retention && (
        <div className="grid grid-cols-[minmax(0,1fr)_330px] gap-[46px] max-[1180px]:grid-cols-1 max-[1180px]:gap-7">
          <Cohorts
            rows={retention.rows}
            unit={shown.unit}
            turn={retention.turn}
            onSelect={(row, later) => seeThem(retention.starts[row], later, shown.unit)}
          />
          <div className="max-w-[520px] text-[15px] text-muted-foreground *:[h2]:text-[15px] *:[h2]:font-semibold *:[h2]:text-foreground">
            <h2>{retention.heading}</h2>
            <Curves
              sets={retention.sets}
              unit={shown.unit}
              className="mb-10 mt-3 h-[300px] max-desk:h-[250px]"
            />
            {retention.example && (
              <>
                <h2>How to read it</h2>
                <p className="mt-2">{retention.example}</p>
              </>
            )}
          </div>
        </div>
      )}
    </QuestionPage>
  )
}
