import { useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Flow, RingFlow, WordMenu, type RingGroup } from '@stratif-io/design-system'
import { Ending } from '@/features/question/components/Ending'
import { QuestionPage } from '@/features/question/components/QuestionPage'
import { useAsk } from '@/features/question/hooks/useAsk'
import { useFollow } from '@/features/question/hooks/useFollow'
import { literal, useSqlWords } from '@/features/question/hooks/useSqlWords'
import { optionOf } from '@/features/question/options'
import { useAnalytics } from '@/lib/analytics'
import { eventName, verbOf } from '@/lib/words'
import type { FunnelGoing, Stitch } from '@/types'
import { goingOf, type Funnel } from './answer'
import { FunnelTable } from './components/FunnelTable'
import { GroupTable } from './components/GroupTable'
import { StepWords } from './components/StepWords'
import { useDirection } from './hooks/useDirection'
import { useFunnel } from './hooks/useFunnel'
import { BY, GROUP, useGroups, useSplits } from './hooks/useGroups'
import { useLastSteps, useSteps } from './hooks/useSteps'
import { WORD, wordsOf } from './steps'

const TOGETHER = { value: '', label: 'all together' }

const ringsOf = (name: string, { users, went_on }: FunnelGoing, fill?: string): RingGroup => ({
  ...{ name, users, onward: went_on, fill },
})

export function FunnelPage() {
  const [address] = useSearchParams()
  const { track } = useAnalytics()
  const ask = useAsk()
  const { sew, peopleWho } = useFollow({ every: true })
  const { all, steps: line, query: search } = useSteps()
  useLastSteps(line)
  const { splits, split } = useSplits()
  const { query, sql, funnel, shown } = useFunnel(all, search, split?.name)
  const { groups, paint } = useGroups(shown)
  const [direction, setDirection] = useDirection()

  // The steps we found go to the address too: it holds the whole question.
  const isAsked = address.has(WORD)
  useEffect(() => {
    if (!isAsked && all?.length) ask({ words: wordsOf(all), replace: true })
  }, [ask, isAsked, all])

  const steps = all ?? []
  const answer = groups ?? funnel
  // The stairs say better how many people stop. The rings compare them, or the ways they take.
  const hasRings = groups || funnel?.steps.some(({ optional }) => optional)
  const chosen = groups?.chosen
  /** The way to a step, for the people of the group that is looked at: they start there. */
  const upTo = (at: number): Stitch[] => {
    const { steps } = funnel!
    const [first, ...next] = steps
      .slice(0, at + 1)
      .filter(({ optional }, k) => !optional || k === at)
      .map(({ name, optional }) =>
        optional ? { did: name, before: steps[at + 1].name } : { did: name }
      )
    const there: Stitch[] = chosen ? [{ is: groups.by.name, value: chosen.value, step: true }] : []
    return [first, ...there, ...next]
  }

  /** From the first step to the last, for the same people. */
  const waysOf = ({ steps }: Funnel) => {
    const [start, end] = [steps[0].name, steps[steps.length - 1].name]
    const ways = `See ${chosen ? 'their' : 'the'} ways from ${eventName(start)} to ${eventName(end)}`
    const people = chosen && { people: peopleWho(...upTo(0)) }
    return {
      label: start === end ? `${ways} again` : ways,
      onSelect: () => ask({ path: '/paths', words: { start, end }, ...people }),
    }
  }

  return (
    <QuestionPage
      chart="funnel"
      query={query}
      answer={
        answer && {
          title: answer.title,
          detail: answer.detail,
          next: funnel!.steps[0].users > 0 ? waysOf(funnel!) : undefined,
        }
      }
      isEmpty={all?.length === 0}
      views={['chart', 'table', 'sql']}
      table={
        groups ? (
          <GroupTable {...groups} steps={funnel!.steps} />
        ) : (
          funnel && <FunnelTable {...funnel} />
        )
      }
      sql={sql}
      words={useSqlWords({
        ...Object.fromEntries(steps.map(({ name }, k) => [`Step ${k + 1}`, [literal(name)]])),
        Split: split ? [split.name] : [],
      })}
      sentence={
        <>
          How many people {verbOf(steps[0]?.name, 'did')} <StepWords steps={steps} />{' '}
          <WordMenu
            name="Split"
            word={split ? `by ${split.label}` : TOGETHER.label}
            end=","
            options={[TOGETHER, ...splits.map(optionOf)]}
            values={[split?.name ?? TOGETHER.value]}
            onChange={([by]) => {
              track('breakdown_applied', { dimension: by })
              ask({ words: { [BY]: by || null, [GROUP]: null } })
            }}
          />{' '}
          <Ending every />
        </>
      }
    >
      {hasRings ? (
        <RingFlow
          steps={funnel!.steps}
          groups={
            groups?.groups.map(({ name, ...going }) => ringsOf(name, going, paint(name))) ?? [
              ringsOf('Everybody', goingOf(funnel!.steps)),
            ]
          }
          rest={groups?.rest && { ...groups.rest, onward: groups.rest.went_on }}
          mark={groups?.mark}
          chosen={chosen?.name}
          onChoose={(name) => {
            const chosen = groups?.groups.find((one) => one.name === name)
            ask({ words: { [GROUP]: chosen ? (chosen.value ?? '') : null }, replace: true })
          }}
          direction={direction}
          onDirection={setDirection}
          onSelect={(step) => sew(...upTo(step))}
        />
      ) : (
        funnel && (
          <Flow
            steps={funnel.steps}
            worst={funnel.worst}
            onSelect={(step, isLost) => {
              const thread = upTo(step)
              if (isLost) thread.push({ ...thread.pop()!, not: true })
              sew(...thread)
            }}
          />
        )
      )}
    </QuestionPage>
  )
}
