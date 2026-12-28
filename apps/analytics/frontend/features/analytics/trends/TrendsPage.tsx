import { useSearchParams } from 'react-router-dom'
import { Button, WordMenu } from '@stratif-io/design-system'
import { addDays, subDays } from 'date-fns'
import { Ending } from '@/features/question/components/Ending'
import { QuestionPage } from '@/features/question/components/QuestionPage'
import { UnitWord } from '@/features/question/components/UnitWord'
import { useAsk, type Question } from '@/features/question/hooks/useAsk'
import { useFollow } from '@/features/question/hooks/useFollow'
import { useSqlWords } from '@/features/question/hooks/useSqlWords'
import { useZoom } from '@/features/question/hooks/useZoom'
import { EVENT } from '@/features/question/hooks/useWarehouse'
import { optionOf } from '@/features/question/options'
import { useAnalytics } from '@/lib/analytics'
import { bucketAfter } from '@/lib/buckets'
import { bestUnit } from '@/lib/period'
import { TrendFigure } from './components/TrendFigure'
import { TrendTable } from './components/TrendTable'
import { useTrend, useTrendWords, type Shown } from './hooks/useTrend'
import { leftOut, type Trend } from './answer'
import { EVENTS } from './measures'

const QUARTER = 91

/** What somebody would ask after reading this figure. */
function nextOf(shown: Shown, { mark, names, labels }: Trend): [string, Question] | undefined {
  const { unit, period } = shown
  if (mark && unit !== 'hour') {
    const from = new Date(`${names[mark.at]}T00:00`)
    const after = new Date(`${bucketAfter(names[mark.at], unit)}T00:00`)
    const finer = bestUnit(Math.round((after.getTime() - from.getTime()) / 86_400_000))
    const what = `${unit === 'week' ? 'the ' : ''}${labels[mark.at]}`
    const range = { from, to: subDays(after, 1) }
    return [`See ${what} ${finer} by ${finer}`, { range, unit: finer }]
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
  const { sew } = useFollow()
  const zoom = useZoom()
  const view = address.get('view')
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
          detail: [trend.detail, leftOut(trend, view)].filter(Boolean).join(' '),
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
        view === 'table' && (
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
              ...splits.map(optionOf),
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
      {shown && trend && <TrendFigure {...{ shown, trend, paint, sew, zoom }} />}
    </QuestionPage>
  )
}
