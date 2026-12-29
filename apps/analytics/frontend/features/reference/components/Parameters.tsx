import { useId, useState, type KeyboardEvent } from 'react'
import { Coded, Input, WordMenu, type WordOption } from '@stratif-io/design-system'
import { joined, namesIn } from '@/features/analytics/funnel/steps'
import { useAsk } from '@/features/question/hooks/useAsk'
import { EVENT, useEvents, usePaint, useProperties } from '@/features/question/hooks/useWarehouse'
import { optionOf } from '@/features/question/options'
import type { Given } from '../hooks/useValues'
import { COMMON, limitsOf } from '../reference'

/** What the address takes. Another value changes the code, and what it answers. */
export function Parameters({ given }: { given: Given[] }) {
  const own = given.filter(({ name }) => !COMMON.includes(name))
  const common = given.filter(({ name }) => COMMON.includes(name))
  return (
    <section aria-label="What it takes" className="@container mt-4 text-sm">
      {own.length > 0 && (
        <dl className="grid gap-y-0.5">
          {own.map((parameter) => (
            <div
              key={parameter.name}
              className="grid min-h-9 grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] items-center gap-x-6 py-2 @2xl:grid-cols-[10.5rem_14rem_minmax(0,1fr)] @2xl:py-0.5"
            >
              <dt className="truncate font-mono text-[13.5px] font-semibold">{parameter.name}</dt>
              <dd className="min-w-0">
                <Value parameter={parameter} />
              </dd>
              <dd className="text-pretty text-muted-foreground @max-2xl:col-span-2 @max-2xl:mt-1">
                <Coded>{parameter.description ?? ''}</Coded>
              </dd>
            </div>
          ))}
        </dl>
      )}
      {common.length > 0 && (
        <p className="mt-2 text-pretty text-muted-foreground">
          <Coded>{`${own.length ? 'And' : 'It takes'} ${listed(common)}: ${common.length > 1 ? 'those' : 'the one'} of this page.`}</Coded>
        </p>
      )}
    </section>
  )
}

const listed = (parameters: Given[]) => {
  const names = parameters.map(({ name }) => `\`${name}\``)
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]
}

/** What the program sends for one of them, and a way to change it. */
function Value({ parameter }: { parameter: Given }) {
  const { name, value, schema, isNeeded } = parameter
  const ask = useAsk()
  const events = useEvents().data ?? []
  const paint = usePaint(EVENT)
  const properties = useProperties()
  const usual = String(schema.default ?? '') || undefined
  const change = (next: string) => ask({ words: { [name]: next || null }, replace: true })

  const options: Record<string, WordOption[]> = {
    event: events.map(({ name }) => ({ value: name, label: name, colour: paint(name) })),
    property: properties.map(optionOf),
  }
  options.events = options.event
  const menu = schema.enum?.map((one) => ({ value: one, label: one })) ?? options[schema.format!]
  if (name === 'conn_id')
    return (
      <span className="text-faint">{value ? 'the connection of this page' : 'yours to write'}</span>
    )
  if (!menu)
    return (
      <Field
        name={name}
        value={value}
        usual={usual}
        isNeeded={isNeeded}
        limits={limitsOf(schema)}
        {...{ change }}
      />
    )

  const values = schema.format === 'events' ? namesIn(value ?? '') : value ? [value] : []
  return (
    <WordMenu
      name={name}
      word={value ?? usual}
      options={menu}
      values={values.length ? values : usual ? [usual] : []}
      several={schema.format === 'events'}
      onChange={(next) => change(schema.format === 'events' ? joined(next) : next[0])}
      last={
        value && !isNeeded ? [{ label: 'Leave it out', onSelect: () => change('') }] : undefined
      }
    />
  )
}

interface FieldProps {
  name: string
  value?: string
  usual?: string
  isNeeded: boolean
  limits?: string
  change: (next: string) => void
}

/** A number or a text. It is asked once it is written. */
function Field({ name, value = '', usual, isNeeded, limits, change }: FieldProps) {
  // What is written is about a value. When there is another one, it is over.
  const [written, setWritten] = useState({ about: value, text: value })
  const draft = written.about === value ? written.text : value
  const id = useId()
  const done = () => draft !== value && change(draft.trim())
  return (
    <span className="flex items-center gap-2.5">
      <Input
        aria-label={name}
        aria-describedby={limits && id}
        value={draft}
        placeholder={usual ?? (isNeeded ? 'It needs one' : 'Not said')}
        onChange={(event) => setWritten({ about: value, text: event.target.value })}
        onBlur={done}
        onKeyDown={(event: KeyboardEvent) => event.key === 'Enter' && done()}
        className="h-8 min-w-0 font-mono text-[13.5px]"
      />
      {limits && (
        <span id={id} className="shrink-0 text-faint">
          {limits}
        </span>
      )}
    </span>
  )
}
