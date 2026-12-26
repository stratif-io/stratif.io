import { useState } from 'react'
import { Button, Input, Label } from '@stratif-io/design-system'
import type { SchemaForm } from '../../hooks/useSchemaForm'
import type { SchemaFormState } from '../../utils/schema'
import { Step } from '../Step'

interface Option {
  id: string
  name: keyof SchemaFormState &
    (
      | 'sessionTimeoutMinutes'
      | 'resurrectionWindowDays'
      | 'powerUserThresholdDays'
      | 'queryTimeoutSeconds'
      | 'maxConcurrentQueries'
    )
  label: string
  help: string
  unit: string
  max?: number
}

const OPTIONS: Option[] = [
  {
    id: 'session-timeout',
    name: 'sessionTimeoutMinutes',
    label: 'Visit timeout',
    help: 'A visit ends when nothing happens for longer than this.',
    unit: 'minutes',
  },
  {
    id: 'resurrection-window',
    name: 'resurrectionWindowDays',
    label: 'Resurrection window',
    help: 'On the overview, “Back after a break” counts the people who did nothing in this many days before the period. In Loyalty, people are gone after them.',
    unit: 'days',
  },
  {
    id: 'power-user-threshold',
    name: 'powerUserThresholdDays',
    label: 'Power user threshold',
    help: 'On how many different days of the period people must come to be power users.',
    unit: 'days',
  },
  {
    id: 'query-timeout',
    name: 'queryTimeoutSeconds',
    label: 'Query timeout',
    help: 'How long the overview waits for an answer.',
    unit: 'seconds',
    max: 600,
  },
  {
    id: 'max-concurrent-queries',
    name: 'maxConcurrentQueries',
    label: 'Max concurrent queries',
    help: 'How many queries one open tab sends to your warehouse at once.',
    unit: 'queries',
    max: 50,
  },
]

interface OptionRowProps extends Option {
  value: number
  onChange: (value: number) => void
}

function OptionRow({ id, label, help, unit, max = Infinity, value, onChange }: OptionRowProps) {
  const [draft, setDraft] = useState<string>()
  const isRight = (text: string) => /^\d+$/.test(text) && Number(text) >= 1 && Number(text) <= max
  const text = draft ?? String(value)

  return (
    <div className="flex items-start justify-between gap-x-6 gap-y-3 border-b py-4 max-desk:flex-col">
      <div>
        <Label htmlFor={id}>{label}</Label>
        <p id={`${id}-help`} className="mt-1.5 text-sm text-muted-foreground">
          {help}
          {!isRight(text) && (
            <span className="text-hot-ink">
              {max < Infinity ? ` From 1 to ${max}.` : ' At least 1.'}
            </span>
          )}
        </p>
      </div>
      <div className="flex items-center gap-2.5 text-sm text-muted-foreground">
        <Input
          id={id}
          type="number"
          min={1}
          max={max < Infinity ? max : undefined}
          value={text}
          aria-invalid={!isRight(text)}
          aria-describedby={`${id}-help`}
          onChange={({ target }) => {
            setDraft(target.value)
            if (isRight(target.value)) onChange(Number(target.value))
          }}
          onBlur={() => setDraft(undefined)}
          className="w-24 text-foreground"
        />
        <span className="w-14">{unit}</span>
      </div>
    </div>
  )
}

interface AdvancedStepProps {
  settings: Pick<SchemaForm, 'form' | 'updateForm' | 'upsert' | 'retry'>
  onDone: () => void
}

export function AdvancedStep({ settings, onDone }: AdvancedStepProps) {
  const { form, updateForm, upsert, retry } = settings
  return (
    <Step
      title="Advanced options"
      line="Nothing to do here, unless one of the usual values does not suit you."
      saves={[upsert]}
      onRetry={retry}
    >
      <div className="mt-4 border-t">
        {OPTIONS.map((option) => (
          <OptionRow
            key={option.id}
            {...option}
            value={form[option.name]}
            onChange={(value) => updateForm({ [option.name]: value })}
          />
        ))}
      </div>
      <Button variant="outline" className="mt-6" onClick={onDone}>
        Done, back to connections
      </Button>
    </Step>
  )
}
