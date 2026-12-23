import { useSearchParams } from 'react-router-dom'
import { Button, Layers, WordMenu, tone } from '@stratif-io/design-system'
import { addDays, subDays } from 'date-fns'
import { Ending } from '@/features/question/components/Ending'
import { QuestionPage } from '@/features/question/components/QuestionPage'
import { UnitWord } from '@/features/question/components/UnitWord'
import { useAsk, type Question } from '@/features/question/hooks/useAsk'
import { useSqlWords } from '@/features/question/hooks/useSqlWords'
import { EVENT } from '@/features/question/hooks/useWarehouse'
import { useAnalytics } from '@/lib/analytics'
import { bucketsBetween } from '@/lib/buckets'
import { bestUnit } from '@/lib/period'
import { SmallCharts } from './components/SmallCharts'
import { TrendTable } from './components/TrendTable'
import { useTrend, useTrendWords } from './hooks/useTrend'
import { EVENTS } from './measures'

type Shown = NonNullable<ReturnType<typeof useTrend>['shown']>
type Trend = NonNullable<ReturnType<typeof useTrend>['trend']>

const QUARTER = 91

/** What somebody would ask after reading this figure. */
function nextOf({ unit, period }: Shown, { mark, names }: Trend): [string, Question] | undefined {
  if (mark) {
    const from = new Date(`${names[mark.at]}T00:00`)
    const after = new Date(`${bucketsBetween(names[mark.at], '9999', unit)[1]}T00:00`)
    const days = Math.round((after.getTime() - from.getTime()) / 86_400_000)
    const range = { from, to: subDays(after, 1) }
    return [`See that ${unit} day by day`, { range, unit: bestUnit(days) }]
  }
  if (unit === 'day' && period && period.days < 31) {
    const range = { from: addDays(period.to, 1 - QUARTER), to: period.to }
    return ['See the last 13 weeks', { range, unit: 'week' }]
  }
}

export function TrendsPage() {
  const [address] = useSearchParams()
  const { track } = useAnalytics()
  const { measure, measures, split, splits } = useTrendWords()
  const { query, shown, trend, paint } = useTrend(measure, split)
  const ask = useAsk()
  const next = shown && trend && nextOf(shown, trend)
  const words = useSqlWords({
    Measure: measure === EVENTS ? ['COUNT(*)'] : [measure.column, 'COUNT(DISTINCT user_id)'],
    Unit: shown ? [`'${shown.unit}'`] : [],
    Split: split ? [split.name] : [],
  })

  return (
    <QuestionPage
      chart="trend"
      query={query}
      answer={
        trend && {
          title: trend.title,
          detail: trend.detail,
          next: next && { label: next[0], onSelect: () => ask(next[1]) },
        }
      }
      isEmpty={trend?.total === 0}
      views={['chart', 'table', 'sql']}
      table={
        shown && trend && <TrendTable trend={trend} measure={shown.measure} unit={shown.unit} />
      }
      sql={shown?.sql}
      words={words}
      actions={
        address.get('view') === 'table' && (
          <Button
            variant="ghost"
            onClick={() =>
              ask({
                path: '/pivot',
                words: { measures: measure.value, columns: split?.name ?? null },
              })
            }
          >
            Open as a pivot
          </Button>
        )
      }
      sentence={
        <>
          {measure.before}{' '}
          <WordMenu
            name="Measure"
            word={measure.word}
            options={measures.map(({ value, word, note, group }) => ({
              value,
              label: word,
              note,
              group,
            }))}
            values={[measure.value]}
            onChange={([value]) =>
              ask({ words: { measure: value === EVENTS.value ? null : value } })
            }
          />{' '}
          per <UnitWord end="," />{' '}
          <WordMenu
            name="Split"
            word={split ? `by ${split.label}` : 'all together'}
            end=","
            options={[
              { value: 'nothing', label: 'all together', note: 'one line' },
              ...splits.map(({ name, label }) => ({ value: name, label })),
            ]}
            values={[split?.name ?? 'nothing']}
            onChange={([by]) => {
              track('breakdown_applied', { dimension: by })
              ask({ words: { by: by === EVENT.name ? null : by } })
            }}
          />{' '}
          <Ending />
        </>
      }
    >
      {shown && trend && trend.apart ? (
        <SmallCharts trend={trend} measure={shown.measure} paint={paint} />
      ) : (
        shown &&
        trend && (
          <Layers
            layers={trend.figure.map(({ name, values, isOthers }) => ({
              name: name || `All ${shown.measure.word}`,
              values,
              fill: isOthers
                ? tone('other').fill
                : shown.split
                  ? paint(name).fill
                  : 'hsl(var(--data))',
            }))}
            labels={trend.labels}
            ticks={trend.ticks}
            unit={shown.measure.word}
            format={shown.measure.format}
            mark={trend.mark}
            open={trend.open}
            className="max-desk:h-[486px]"
          />
        )
      )}
    </QuestionPage>
  )
}
