import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { NumberTabs } from '@stratif-io/design-system'
import { Ending } from '@/features/question/components/Ending'
import { Failed } from '@/features/question/components/Failed'
import { QuestionPage } from '@/features/question/components/QuestionPage'
import { UnitWord } from '@/features/question/components/UnitWord'
import { ItsTurn } from '@/features/question/hooks/useAnswer'
import { useAsk } from '@/features/question/hooks/useAsk'
import { useFollow } from '@/features/question/hooks/useFollow'
import { useScope } from '@/features/question/hooks/useScope'
import type { StoryMoment } from '@/types'
import { overviewOf } from './answer'
import { detailOf, titleOf } from './breaks'
import { Breaks } from './components/Breaks'
import { Doors } from './components/Doors'
import { Engagement } from './components/Engagement'
import { MeasureCurve } from './components/MeasureCurve'
import { Measures } from './components/Measures'
import { MeasureTab } from './components/MeasureTab'
import { StoryOf } from './components/StoryOf'
import { NOTHING, useBreaks } from './hooks/useBreaks'
import { useCurve } from './hooks/useCurve'
import { useFigure } from './hooks/useFigure'
import { usePicked } from './hooks/usePicked'
import { useStory } from './hooks/useStory'
import { useWay } from './hooks/useWay'
import { MEASURES, type Measure } from './measures'
import { nextOf } from './ways'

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
  const { error, refetch, isPlaceholderData } = people.query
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

  const { period, filters } = useScope()
  const go = useWay()
  const { found, about, old, isExpected, ...search } = useBreaks(
    Boolean(people.figure) && !isPlaceholderData
  )
  const { breaks, better } = found
  const [first] = breaks
  const next = first && nextOf(first, about)
  const story = useStory()
  const [lit, setLit] = useState<StoryMoment | null>(null)
  const known = story.isPlaceholderData ? undefined : story.data
  const isTold = Boolean(period) || !story.isPending
  const isEmpty = people.figure?.now === 0

  return (
    <QuestionPage
      chart="overview"
      query={{
        ...{ error, refetch },
        isPlaceholderData: isPlaceholderData || (old && Boolean(first) && !isEmpty),
      }}
      answer={
        people.figure &&
        (first
          ? {
              title: titleOf(first, about),
              detail: detailOf(first, about),
              // With other conditions, they are other people.
              next: old ? undefined : { label: next.label, onSelect: () => go(next.way) },
            }
          : {
              ...overviewOf(
                {
                  people: people.figure.now,
                  events: events.figure?.now,
                  visits: visits.figure?.now,
                  seconds: time.figure?.now,
                },
                people.figure.before,
                people.figure.days,
                period ? undefined : known?.days
              ),
              ...((isExpected || !isTold) && { title: null }),
              next: { label: 'Follow these people', onSelect: follow },
            })
      }
      isEmpty={isEmpty}
      views={['chart', 'sql']}
      sql={[figure?.sql, drawn.shown?.sql, story.data?.sql]
        .concat(
          breaks.map(({ sql }) => sql),
          better?.sql
        )
        .flat()
        .filter(Boolean)
        .join(';\n\n')}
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
        <>
          <Breaks found={people.figure ? found : NOTHING} about={about} old={old} />
          {search.error && (
            <Failed
              query={search}
              title="stratif.io could not look for what goes wrong"
              className="pb-7 pt-0"
            />
          )}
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
        </>
      }
      sentence={
        <>
          What happened each <UnitWord /> <Ending />
        </>
      }
    >
      <div className="flex flex-col gap-[30px]">
        <div role="tabpanel" aria-label={open.name} className="flex min-h-[236px] flex-1 flex-col">
          <MeasureCurve {...drawn} moments={story.data?.moments} lit={lit} onLight={setLit} />
        </div>
        <ItsTurn.Provider value={!isPlaceholderData}>
          <StoryOf query={story} lit={lit} onLight={setLit} />
          {/* These answers are about everybody: an event has no source, nor a funnel. */}
          {!filters.event_name && (
            <>
              <Engagement />
              <Doors />
            </>
          )}
        </ItsTurn.Provider>
      </div>
    </QuestionPage>
  )
}
