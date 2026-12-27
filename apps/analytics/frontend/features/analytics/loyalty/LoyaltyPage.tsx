import { Crowd, type CrowdChoice } from '@stratif-io/design-system'
import { parseISO } from 'date-fns'
import { Ending } from '@/features/question/components/Ending'
import { QuestionPage } from '@/features/question/components/QuestionPage'
import { mainSql } from '@/features/question/hooks/useAnswer'
import { useAsk } from '@/features/question/hooks/useAsk'
import { useFollow } from '@/features/question/hooks/useFollow'
import { useScope } from '@/features/question/hooks/useScope'
import { useSqlWords } from '@/features/question/hooks/useSqlWords'
import { comingBack } from '@/lib/words'
import { stitchesOf } from './answer'
import { LoyaltyTable } from './components/LoyaltyTable'
import { useLoyalty } from './hooks/useLoyalty'

export function LoyaltyPage() {
  const { query, shown, loyalty } = useLoyalty()
  const { sew, sewIn } = useFollow()
  const ask = useAsk()
  const words = useSqlWords({})
  const { filters } = useScope()

  const follow = (choice: CrowdChoice) => {
    if (!shown || !loyalty) return
    const { stages, dates } = loyalty
    const stitches = stitchesOf(choice, stages, dates, shown.window)
    if (choice.day === dates.length - 1) return sew(...stitches)
    sewIn({ from: parseISO(dates[0]), to: parseISO(dates[choice.day]) }, ...stitches)
  }
  return (
    <QuestionPage
      chart="loyalty"
      query={query}
      answer={
        shown && {
          title: loyalty?.title ?? null,
          detail: loyalty
            ? [loyalty.detail, comingBack(filters.event_name)].join(' ').trim()
            : undefined,
          next: loyalty?.stages[1] && {
            label: 'Follow those who came back',
            onSelect: () => sew({ returned: true }),
          },
        }
      }
      isEmpty={loyalty === null}
      views={['chart', 'table', 'sql']}
      table={
        shown &&
        loyalty && (
          <LoyaltyTable
            stages={loyalty.stages}
            last={loyalty.days[loyalty.days.length - 1]}
            window={shown.window}
          />
        )
      }
      sql={mainSql(shown?.sql)}
      words={words}
      sentence={
        <>
          Who kept coming back <Ending />
        </>
      }
    >
      {shown && loyalty && (
        <Crowd
          people={loyalty.people}
          weight={shown.people / loyalty.people.length}
          stages={loyalty.stages}
          days={loyalty.days}
          window={shown.window}
          onSelect={follow}
          onOpen={(person) => ask({ path: '/people', words: { person } })}
          className="mt-2"
        />
      )}
    </QuestionPage>
  )
}
