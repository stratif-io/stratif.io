import { useSearchParams } from 'react-router-dom'
import { NumberTabs } from '@stratif-io/design-system'
import { Ending } from '@/features/question/components/Ending'
import { QuestionPage } from '@/features/question/components/QuestionPage'
import { UnitWord } from '@/features/question/components/UnitWord'
import { useAsk } from '@/features/question/hooks/useAsk'
import { useFollow } from '@/features/question/hooks/useFollow'
import { overviewOf } from './answer'
import { Doors } from './components/Doors'
import { MeasureCurve } from './components/MeasureCurve'
import { Measures } from './components/Measures'
import { MeasureTab } from './components/MeasureTab'
import { useCurve } from './hooks/useCurve'
import { useFigure } from './hooks/useFigure'
import { usePicked } from './hooks/usePicked'
import { MEASURES, type Measure } from './measures'

const WORD = 'measure'
const measure = (key: Measure['key']) => MEASURES.find((one) => one.key === key)!
const PEOPLE = measure('unique_users')
const EVENTS = measure('total_events')
const VISITS = measure('total_sessions')
const TIME = measure('avg_session_duration_sec')

export function OverviewPage() {
  const [address] = useSearchParams()
  const ask = useAsk()
  const { open: follow } = useFollow()
  const picked = usePicked()

  const people = useFigure(PEOPLE)
  const events = useFigure(EVENTS)
  const visits = useFigure(VISITS)
  const time = useFigure(TIME)

  const asked = address.get(WORD)
  const tabs = MEASURES.filter(({ key }) => picked.isPicked(key) || key === asked)
  const open = tabs.find(({ key }) => key === asked) ?? tabs[0]
  const show = (key: string | null) =>
    ask({ words: { [WORD]: key === tabs[0].key ? null : key }, replace: true })
  const { figure } = useFigure(open)
  const drawn = useCurve(open)

  return (
    <QuestionPage
      chart="overview"
      query={people.query}
      answer={
        people.figure && {
          ...overviewOf(
            {
              people: people.figure.now,
              events: events.figure?.now,
              visits: visits.figure?.now,
              seconds: time.figure?.now,
            },
            people.figure.before,
            people.figure.days
          ),
          next: { label: 'Follow these people', onSelect: follow },
        }
      }
      isEmpty={people.figure?.now === 0}
      views={['chart', 'sql']}
      sql={[figure?.sql, drawn.shown?.sql].flat().filter(Boolean).join(';\n\n')}
      actions={
        <Measures
          {...picked}
          toggle={(key) => {
            if (key === asked && picked.isPicked(key)) show(null)
            picked.toggle(key)
          }}
        />
      }
      top={
        <NumberTabs label="Measures">
          {tabs.map((one) => (
            <MeasureTab
              key={one.key}
              measure={one}
              open={one === open}
              onOpen={() => show(one.key)}
            />
          ))}
        </NumberTabs>
      }
      sentence={
        <>
          What happened each <UnitWord /> <Ending />
        </>
      }
    >
      <div className="flex flex-col gap-[30px]">
        <div role="tabpanel" aria-label={open.name} className="flex min-h-[190px] flex-1 flex-col">
          <MeasureCurve {...drawn} />
        </div>
        <Doors />
      </div>
    </QuestionPage>
  )
}
