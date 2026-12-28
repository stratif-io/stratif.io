import { useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Button, WayTree, Ways, WordMenu, count } from '@stratif-io/design-system'
import { useSteps } from '@/features/analytics/funnel/hooks/useSteps'
import { joined, WORD as STEPS } from '@/features/analytics/funnel/steps'
import { Ending } from '@/features/question/components/Ending'
import { EventWord } from '@/features/question/components/EventWord'
import { QuestionPage } from '@/features/question/components/QuestionPage'
import { useAsk } from '@/features/question/hooks/useAsk'
import { literal, useSqlWords } from '@/features/question/hooks/useSqlWords'
import { EVENT, useEvents, usePaint } from '@/features/question/hooks/useWarehouse'
import { eventName } from '@/lib/words'
import { isCut, type Way } from './answer'
import { Limits } from './components/Limits'
import { WaysTable } from './components/WaysTable'
import { usePaths } from './hooks/usePaths'
import { LONGEST, SHORTEST, USUAL, readQuestion } from './question'

const SHOWN = 9 // ways in the figure, for each to be thick enough to read
const ANYWHERE = 'anywhere'

export function PathsPage() {
  const [address] = useSearchParams()
  const ask = useAsk()
  const { data: events } = useEvents()
  const paint = usePaint(EVENT)
  const { steps, query: search } = useSteps()

  // Without any end there is no way. The one we suggest goes to the address too.
  const asked = readQuestion(address)
  const isFound = steps || search.error
  const first = isFound && (steps?.[0] ?? events?.[0]?.name)
  const isOpen = !asked.start && !asked.end
  useEffect(() => {
    if (isOpen && first) ask({ words: { start: first }, replace: true })
  }, [ask, first, isOpen])
  const question = isOpen ? { ...asked, start: first ?? null } : asked
  const { start, end, most } = question

  const { query, sql, answer } = usePaths(question)
  const { ways = [], list, tree } = answer ?? {}
  const shown = count(ways.length)
  const asFunnel = (way: Way) => ask({ path: '/funnel', words: { [STEPS]: joined(way.steps) } })

  const nextOf = () => {
    if (ways.length && list)
      return { label: 'See the first one as a funnel', onSelect: () => asFunnel(ways[0]) }
    if (list)
      return most < LONGEST
        ? {
            label: `Allow ${LONGEST} steps`,
            onSelect: () => ask({ words: { max: String(LONGEST) } }),
          }
        : undefined
    const other = start ? steps?.[steps.length - 1] : first
    return other && other !== (start ?? end)
      ? {
          label: `See the ways that ${start ? 'end' : 'start'} with ${eventName(other)}`,
          onSelect: () => ask({ words: { [start ? 'end' : 'start']: other } }),
        }
      : undefined
  }

  return (
    <QuestionPage
      chart="paths"
      query={query}
      answer={answer && { ...(list ?? tree)!, next: nextOf() }}
      isEmpty={events?.length === 0 || tree?.root.count === 0}
      views={['chart', 'table', 'sql']}
      table={<WaysTable ways={ways} onOpen={asFunnel} />}
      sql={sql}
      words={useSqlWords({
        From: start ? [literal(start)] : [],
        To: end ? [literal(end)] : [],
      })}
      sentence={
        <>
          Which way do people go from{' '}
          <EventWord
            name="From"
            value={start}
            any={end || !start ? ANYWHERE : undefined}
            onChange={(event) => ask({ words: { start: event } })}
          />{' '}
          to{' '}
          <EventWord
            name="To"
            value={end}
            any={start || !end ? ANYWHERE : undefined}
            end=","
            onChange={(event) => ask({ words: { end: event } })}
          />{' '}
          in up to{' '}
          <WordMenu
            name="Steps"
            word={`${most} steps`}
            end=","
            options={Array.from({ length: LONGEST - 1 }, (_, i) => ({
              value: String(i + SHORTEST),
              label: `${i + SHORTEST} steps`,
            }))}
            values={[String(most)]}
            onChange={([max]) => ask({ words: { max: max === String(USUAL) ? null : max } })}
          />{' '}
          <Limits question={question} /> <Ending every />
        </>
      }
    >
      {list && (
        <div className="flex flex-col items-start gap-4">
          <Ways
            rows={ways.slice(0, SHOWN)}
            common={list.common}
            onOpen={asFunnel}
            className="min-h-0 w-full flex-1"
          />
          {ways.length > SHOWN && (
            <Button
              variant="ghost"
              className="-ml-3.5"
              onClick={() => ask({ words: { view: 'table' }, replace: true })}
            >
              See {isCut(ways, question) ? `the ${shown} most common` : `all ${shown}`} ways in a
              table
            </Button>
          )}
        </div>
      )}
      {tree && (
        <WayTree
          root={tree.root}
          backwards={tree.isBefore}
          fill={paint}
          className="max-desk:h-[620px]"
        />
      )}
    </QuestionPage>
  )
}
