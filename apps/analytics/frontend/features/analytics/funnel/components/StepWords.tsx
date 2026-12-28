import { Fragment } from 'react'
import { EventWord } from '@/features/question/components/EventWord'
import { useAsk } from '@/features/question/hooks/useAsk'
import { useAnalytics } from '@/lib/analytics'
import { verbOf } from '@/lib/words'
import { canSkip, isAgain, wordsOf, type Step } from '../steps'

const MOST = 10

/** "then ", "then saw " when the step before was not a page, or "with or without ". */
function link(steps: Step[], at: number) {
  const { name, optional } = steps[at]
  if (optional) return 'with or without '
  const before = steps[at - 1].optional ? steps[at - 2] : steps[at - 1]
  const verb = verbOf(name, 'did')
  return verb === verbOf(before.name, 'did') ? 'then ' : `then ${verb} `
}

/** The steps in the question: each one can change, go away, or be one that people can skip. */
export function StepWords({ steps }: { steps: Step[] }) {
  const { track } = useAnalytics()
  const ask = useAsk()
  const change = (at: number, step: Step | null) => {
    track('funnel_step_selected', { step: at })
    const next = [...steps.slice(0, at), ...(step ? [step] : []), ...steps.slice(at + 1)]
    ask({ words: wordsOf(next) })
  }
  return (
    <>
      {steps.map((step, k) => {
        const { name, optional } = step
        const skip = {
          label: 'People can skip it',
          isOn: Boolean(optional),
          onSelect: () => change(k, { name, optional: !optional }),
        }
        const remove = { label: 'Remove this step', onSelect: () => change(k, null) }
        const comma = k < steps.length - 1 ? ',' : ''
        const again = isAgain(steps, k)
        return (
          <Fragment key={k}>
            {k > 0 && link(steps, k)}
            <EventWord
              name={`Step ${k + 1}`}
              value={name}
              end={again ? undefined : comma}
              onChange={(event) => event && change(k, { ...step, name: event })}
              last={[...(canSkip(steps, k) ? [skip] : []), ...(steps.length > 2 ? [remove] : [])]}
            />
            {again && ` again${comma}`}{' '}
          </Fragment>
        )
      })}
      {steps.length < MOST && (
        <EventWord
          name="Add a step"
          onChange={(event) => event && change(steps.length, { name: event })}
        />
      )}
    </>
  )
}
