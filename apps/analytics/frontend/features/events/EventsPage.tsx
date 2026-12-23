import { useSearchParams } from 'react-router-dom'
import { count } from '@stratif-io/design-system'
import { DownloadMenu } from '@/features/question/components/DownloadMenu'
import { Ending } from '@/features/question/components/Ending'
import { QuestionPage } from '@/features/question/components/QuestionPage'
import { mainSql } from '@/features/question/hooks/useAnswer'
import { useAsk } from '@/features/question/hooks/useAsk'
import { useScope } from '@/features/question/hooks/useScope'
import { useSqlWords } from '@/features/question/hooks/useSqlWords'
import { clock } from '@/lib/period'
import { answerOf } from './answer'
import { cellOf } from './columns'
import { ColumnsMenu } from './components/ColumnsMenu'
import { EventsTable } from './components/EventsTable'
import { EventsWord } from './components/EventsWord'
import { useColumns } from './hooks/useColumns'
import { MOST, useLastEvents } from './hooks/useLastEvents'

export function EventsPage() {
  const [address] = useSearchParams()
  const { unit } = useScope()
  const { last, shown, sort, page, turnTo, fetchMost } = useLastEvents()
  const picked = useColumns()
  const words = useSqlWords({})
  const ask = useAsk()

  const total = last.data?.total ?? 0
  const { columns, properties } = picked
  const sheet = async () => {
    const { data } = await fetchMost()
    return [
      columns,
      ...data.map((event) => columns.map((column) => cellOf(event, column, properties))),
    ]
  }
  return (
    <QuestionPage
      chart="events"
      query={shown.error ? shown : last}
      answer={
        last.data && {
          ...answerOf(last.data, clock()),
          next: {
            label: `See them ${unit} by ${unit}`,
            onSelect: () => ask({ path: '/trends' }),
          },
        }
      }
      isEmpty={last.data?.total === 0}
      views={['table', 'sql']}
      table={
        shown.data && (
          <EventsTable
            key={shown.data.place}
            events={shown.data.data}
            columns={columns}
            properties={properties}
            sort={sort}
            old={shown.isPlaceholderData}
            page={page}
            total={total}
            onPage={turnTo}
          />
        )
      }
      sql={mainSql(shown.data?.sql)}
      words={words}
      actions={
        total > 0 &&
        address.get('view') !== 'sql' && (
          <>
            <ColumnsMenu {...picked} />
            <DownloadMenu
              name="events"
              note={total > MOST ? `The first ${count(MOST)} events` : 'All these events'}
              sheet={sheet}
            />
          </>
        )
      }
      sentence={
        <>
          What were the last <EventsWord /> <Ending every />
        </>
      }
    />
  )
}
