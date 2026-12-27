import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Button, WordMenu, count, type WordOption } from '@stratif-io/design-system'
import { DownloadMenu } from '@/features/question/components/DownloadMenu'
import { Ending } from '@/features/question/components/Ending'
import { QuestionPage } from '@/features/question/components/QuestionPage'
import { useAsk } from '@/features/question/hooks/useAsk'
import { useScope } from '@/features/question/hooks/useScope'
import { useSqlWords } from '@/features/question/hooks/useSqlWords'
import { optionOf } from '@/features/question/options'
import { COLUMN } from '@/lib/buckets'
import type { Property } from '@/lib/conditions'
import { listed } from '@/lib/words'
import { EVENTS, PEOPLE } from '../trends/measures'
import { arranged } from './answer'
import { PivotTable } from './components/PivotTable'
import { usePivot, usePivotWords } from './hooks/usePivot'
import { saidMeasures } from './question'

const WORDS = ['measures', 'rows', 'columns'] as const
const SORT = 'sort'
const USUAL = [EVENTS.value, PEOPLE.value].join()

const optionsOf = (properties: Property[]): WordOption[] =>
  properties.map((property) => ({
    ...optionOf(property),
    group: property.category === 'time' ? 'Time' : 'Properties',
  }))
const labelsOf = (properties: Property[]) => listed(properties.map(({ label }) => label))

export function PivotPage() {
  const [address] = useSearchParams()
  const ask = useAsk()
  const { unit } = useScope()
  const words = usePivotWords()
  const { names, dimensions } = words
  const { measures, rows, columns } = words.named(names)
  const { query, shown, pivot } = usePivot(words)
  const sort = address.get(SORT)
  const table = useMemo(() => pivot && arranged(pivot, sort), [pivot, sort])

  /** The usual words are not worth saying. */
  const say = (word: (typeof WORDS)[number], next: string[], usual: string) =>
    ask({ words: { [word]: next.join() === usual ? null : next.join(), [SORT]: null } })
  const said = saidMeasures(measures)
  const others = (used: Property[]) => dimensions.filter((one) => !used.includes(one))

  return (
    <QuestionPage
      chart="pivot"
      query={query}
      answer={pivot && { title: pivot.title, detail: table?.detail }}
      isEmpty={pivot?.isEmpty}
      views={['table', 'sql']}
      table={
        pivot &&
        table && (
          <PivotTable
            key={address.toString()}
            heads={pivot.heads}
            total={pivot.total}
            lines={table.lines}
            sort={sort}
            onSort={(next) => ask({ words: { [SORT]: next }, replace: true })}
          />
        )
      }
      sql={shown?.sql}
      words={useSqlWords({
        Measures: measures.map(({ value, column }) =>
          value === EVENTS.value
            ? 'COUNT(*)'
            : value === PEOPLE.value
              ? 'COUNT(DISTINCT user_id)'
              : column
        ),
        Rows: names.rows,
        Columns: names.columns,
      })}
      actions={
        <>
          {WORDS.some((word) => address.has(word)) && (
            <Button
              variant="ghost"
              onClick={() =>
                ask({ words: { measures: null, rows: null, columns: null, sort: null } })
              }
            >
              Start over
            </Button>
          )}
          {pivot && table && !pivot.isEmpty && (
            <DownloadMenu
              name="pivot"
              note={table.lines.length > 1 ? `All ${count(table.lines.length)} rows` : 'This table'}
              sheet={() => [
                pivot.heads.map(({ group, name }) =>
                  group ? `${group}, ${name.toLowerCase()}` : name
                ),
                [...rows.map((_, i) => (i === 0 ? 'All' : '')), ...pivot.total],
                ...table.lines.map((line) => [...line.names, ...line.numbers]),
              ]}
            />
          )}
        </>
      }
      sentence={
        <>
          {said.before}{' '}
          <WordMenu
            name="Measures"
            word={said.words}
            end=","
            several
            options={words.measures.map(({ value, word, note, group }) => ({
              value,
              label: word,
              note,
              group,
            }))}
            values={names.measures}
            onChange={(next) => next.length > 0 && say('measures', next, USUAL)}
          />{' '}
          {rows.length > 0 ? 'with a row for each' : 'with one row for'}{' '}
          <WordMenu
            name="Rows"
            word={rows.length > 0 ? labelsOf(rows) : 'everything'}
            several
            options={[
              { value: '', label: 'everything', note: 'one row' },
              ...optionsOf(others(columns)),
            ]}
            values={names.rows}
            onChange={(next) => say('rows', next, COLUMN[unit])}
          />{' '}
          and a column for each{' '}
          <WordMenu
            name="Columns"
            word={columns.length > 0 ? labelsOf(columns) : 'measure'}
            end=","
            several
            options={[
              { value: '', label: 'measure', note: 'no other column' },
              ...optionsOf(others(rows).filter(({ name }) => name !== 'user_id')),
            ]}
            values={names.columns}
            onChange={(next) => say('columns', next, '')}
          />{' '}
          <Ending />
        </>
      }
    />
  )
}
