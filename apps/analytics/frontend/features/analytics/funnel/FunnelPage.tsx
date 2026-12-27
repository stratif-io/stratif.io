import { Fragment, useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Flow } from '@stratif-io/design-system'
import { Ending } from '@/features/question/components/Ending'
import { EventWord } from '@/features/question/components/EventWord'
import { QuestionPage } from '@/features/question/components/QuestionPage'
import { useAsk } from '@/features/question/hooks/useAsk'
import { useFollow } from '@/features/question/hooks/useFollow'
import { literal, useSqlWords } from '@/features/question/hooks/useSqlWords'
import { useAnalytics } from '@/lib/analytics'
import { eventName, verbOf } from '@/lib/words'
import { FunnelTable } from './components/FunnelTable'
import { useFunnel } from './hooks/useFunnel'
import { WORD, useLastSteps, useSteps } from './hooks/useSteps'

const MOST = 10

/** "then ", or "then saw " when the step before was not a page. */
function then(name: string, before: string) {
  const verb = verbOf(name, 'did')
  return verb === verbOf(before, 'did') ? 'then ' : `then ${verb} `
}

export function FunnelPage() {
  const [address] = useSearchParams()
  const { track } = useAnalytics()
  const ask = useAsk()
  const { sew } = useFollow({ every: true })
  const { steps, query: search } = useSteps()
  useLastSteps(steps)
  const { query, sql, funnel } = useFunnel(steps, search)

  // The steps we found go to the address too: it holds the whole question.
  const isAsked = address.has(WORD)
  useEffect(() => {
    if (!isAsked && steps?.length) ask({ words: { [WORD]: steps.join() }, replace: true })
  }, [ask, isAsked, steps])

  const names = steps ?? []
  const change = (at: number, event: string | null) => {
    track('funnel_step_selected', { step: at })
    const next = [...names.slice(0, at), event, ...names.slice(at + 1)]
    ask({ words: { [WORD]: next.filter(Boolean).join() } })
  }
  const first = names[0]
  const last = names[names.length - 1]

  return (
    <QuestionPage
      chart="funnel"
      query={query}
      answer={
        funnel && {
          title: funnel.title,
          detail: funnel.detail,
          next:
            funnel.steps[0].users > 0
              ? {
                  label: `See the ways from ${eventName(first)} to ${eventName(last)}`,
                  onSelect: () => ask({ path: '/paths', words: { start: first, end: last } }),
                }
              : undefined,
        }
      }
      isEmpty={steps?.length === 0}
      views={['chart', 'table', 'sql']}
      table={funnel && <FunnelTable {...funnel} />}
      sql={sql}
      words={useSqlWords(
        Object.fromEntries(names.map((name, k) => [`Step ${k + 1}`, [literal(name)]]))
      )}
      sentence={
        <>
          How many people {verbOf(first, 'did')}{' '}
          {names.map((name, k) => (
            <Fragment key={k}>
              {k > 0 && then(name, names[k - 1])}
              <EventWord
                name={`Step ${k + 1}`}
                value={name}
                end={k < names.length - 1 ? ',' : undefined}
                onChange={(event) => change(k, event)}
                last={
                  names.length > 2
                    ? { label: 'Remove this step', onSelect: () => change(k, null) }
                    : undefined
                }
              />{' '}
            </Fragment>
          ))}
          {names.length < MOST && (
            <EventWord name="Add a step" onChange={(event) => change(names.length, event)} />
          )}{' '}
          <Ending every />
        </>
      }
    >
      {funnel && (
        <Flow
          steps={funnel.steps}
          worst={funnel.worst}
          onSelect={(k, isLost) =>
            sew(
              ...funnel.steps
                .slice(0, k + 1)
                .map(({ name }, i) => ({ did: name, ...(isLost && i === k && { not: true }) }))
            )
          }
        />
      )}
    </QuestionPage>
  )
}
