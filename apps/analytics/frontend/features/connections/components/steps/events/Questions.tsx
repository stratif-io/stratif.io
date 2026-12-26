import { useId } from 'react'
import { Checkbox, WordMenu } from '@stratif-io/design-system'
import type { Answers, DiscoveryQuestion } from '@/types'

interface QuestionsProps {
  questions: DiscoveryQuestion[]
  /** What was just answered, while the search goes on. */
  given: Answers
  onAnswer: (id: string, answer: string[]) => void
}

/** What the search could not be sure of. Each question has its answer already. */
export function Questions({ questions, given, onAnswer }: QuestionsProps) {
  return (
    <div className="mt-6 border-t">
      {questions.map((question) => {
        const { id, several } = question
        const asked = {
          question: { ...question, answer: given[id] ?? question.answer },
          onAnswer: (answer: string[]) => onAnswer(id, answer),
        }
        return several ? <Boxes key={id} {...asked} /> : <Line key={id} {...asked} />
      })}
    </div>
  )
}

interface AskedProps {
  question: DiscoveryQuestion
  onAnswer: (answer: string[]) => void
}

/** "Which website do you want to follow? shop.com" */
function Line({ question: { text, options, answer }, onAnswer }: AskedProps) {
  const word = options.find(({ value }) => value === answer[0])?.label ?? ''
  return (
    <p className="border-b py-3 leading-[1.75] text-muted-foreground">
      {text}{' '}
      {options.length > 1 ? (
        <WordMenu
          name={text}
          word={word}
          options={options.map(({ value, label, detail }) => ({ value, label, note: detail }))}
          values={answer}
          onChange={onAnswer}
        />
      ) : (
        <span className="font-semibold text-foreground">{word}</span>
      )}
    </p>
  )
}

/** Everything there is, and what counts in it. */
function Boxes({ question: { text, options, optional, answer }, onAnswer }: AskedProps) {
  const id = useId()
  const toggle = (value: string) =>
    onAnswer(
      options.map((one) => one.value).filter((one) => answer.includes(one) !== (one === value))
    )
  return (
    <fieldset className="border-b py-3">
      <legend className="float-left mb-1.5 w-full text-muted-foreground">{text}</legend>
      <ul className="clear-both grid gap-x-8 desk:grid-cols-2">
        {options.map(({ value, label, detail }) => {
          const isOn = answer.includes(value)
          return (
            <li key={value} className="flex min-h-8 items-start gap-2.5 py-1 max-desk:min-h-11">
              <Checkbox
                id={`${id}${value}`}
                checked={isOn}
                disabled={isOn && answer.length === 1 && !optional}
                onCheckedChange={() => toggle(value)}
                className="mt-1"
              />
              <label htmlFor={`${id}${value}`} className="min-w-0 flex-1 cursor-pointer">
                <span className="font-medium">{label}</span>{' '}
                <span className="text-sm text-faint">{detail}</span>
              </label>
            </li>
          )
        })}
      </ul>
    </fieldset>
  )
}
