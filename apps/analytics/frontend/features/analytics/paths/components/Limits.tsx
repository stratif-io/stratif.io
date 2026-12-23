import { WordMenu } from '@stratif-io/design-system'
import { useAsk } from '@/features/question/hooks/useAsk'
import { UNITS, type PathsQuestion } from '../question'

const LENGTHS = ['1', '2', '3', '5', '10', '15', '20', '30', '45', '60', '90']
const NONE = {
  steps: { min: null },
  pause: { maxTime: null, timeUnit: null },
  visits: { groupBy: null },
}

/** What the ways must be like, for those who want to say more. */
export function Limits({ question }: { question: PathsQuestion }) {
  const { start, end, least, most, pause, oneVisit } = question
  const ask = useAsk()
  const without = (words: Record<string, null>) => ({
    label: 'Remove this limit',
    onSelect: () => ask({ words }),
  })
  const others = (
    [
      ['at least 3 steps', { min: '3' }, start && end && !least && most > 2],
      ['30 minutes at most between two steps', { maxTime: '30', timeUnit: 'minutes' }, !pause],
      ['in one visit', { groupBy: 'session_id' }, !oneVisit],
    ] as [label: string, words: Record<string, string>, isFree: boolean][]
  ).filter(([, , isFree]) => isFree)

  return (
    <>
      {least && (
        <>
          but at least{' '}
          <WordMenu
            name="At least"
            word={String(least)}
            end=","
            options={Array.from({ length: most - 2 }, (_, i) => ({
              value: String(i + 3),
              label: `${i + 3} steps`,
            }))}
            values={[String(least)]}
            onChange={([min]) => ask({ words: { min } })}
            last={without(NONE.steps)}
          />{' '}
        </>
      )}
      {pause && (
        <>
          each within{' '}
          <WordMenu
            name="Time"
            word={String(pause.length)}
            options={LENGTHS.map((value) => ({ value, label: value }))}
            open
            values={[String(pause.length)]}
            onChange={([length]) => {
              if (Number(length) >= 1)
                ask({ words: { maxTime: String(Math.round(Number(length))) } })
            }}
            last={without(NONE.pause)}
          />{' '}
          <WordMenu
            name="Unit of time"
            word={pause.length === 1 ? pause.unit.slice(0, -1) : pause.unit}
            options={UNITS.map((value) => ({ value, label: value }))}
            values={[pause.unit]}
            onChange={([timeUnit]) => ask({ words: { timeUnit } })}
          />{' '}
          of the last,{' '}
        </>
      )}
      {oneVisit && (
        <>
          in{' '}
          <WordMenu
            name="Visits"
            word="one visit"
            end=","
            options={[
              { value: 'one', label: 'one visit' },
              { value: 'any', label: 'any number of visits' },
            ]}
            values={['one']}
            onChange={([visits]) => visits === 'any' && ask({ words: NONE.visits })}
          />{' '}
        </>
      )}
      {others.length > 0 && (
        <WordMenu
          name="Add a limit"
          options={others.map(([label]) => ({ value: label, label }))}
          values={[]}
          onChange={([label]) => ask({ words: others.find(([one]) => one === label)![1] })}
        />
      )}
    </>
  )
}
