import { useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { WordMenu, WordOptions, WordPopover, type WordMenuProps } from '@stratif-io/design-system'
import categories from '@/config/dimension-categories.json'
import { useAbout } from '@/features/thread/hooks/useThread'
import { useAnalytics } from '@/lib/analytics'
import { fetchPivot } from '@/lib/api'
import {
  allOf,
  conditionsOf,
  saidValues,
  valueName,
  withCondition,
  type Condition,
  type Property,
} from '@/lib/conditions'
import { QUERY_STALE_TIME } from '@/lib/constants'
import { iconOf } from '@/lib/icons'
import { readPeople, saidPeople } from '@/lib/people'
import { capital, counted, people } from '@/lib/words'
import { useAsk } from '../hooks/useAsk'
import { useFollow } from '../hooks/useFollow'
import { useScope } from '../hooks/useScope'
import { EVENT, useConditions } from '../hooks/useWarehouse'
import { optionOf } from '../options'
import { PeriodWord } from './PeriodWord'

const MOST = 5000 // values in a menu. The others can still be typed
const MANY = 8 // properties, before they need headings

/**
 * How every question ends: "between Sep 14 and Dec 13, among those who saw /demo, in France, on all
 * devices? +". `every` event has its part in the answer of some pages: they do not offer to keep
 * only one.
 */
export function Ending({ every = false }: { every?: boolean }) {
  const { filters, people } = useScope()
  const known = useConditions()
  const properties = every ? known.filter(({ name }) => name !== EVENT.name) : known
  const conditions = conditionsOf(properties, filters)
  const others = properties.filter(({ name }) => !conditions.some((c) => c.property.name === name))
  const last = <>? {others.length > 0 && <AddCondition properties={others} />}</>
  const end = conditions.length > 0 ? ',' : last
  return (
    <>
      <PeriodWord end={people ? ',' : end} />
      {people && <PeopleWord end={end} />}
      {conditions.map((condition, i) => (
        <ConditionWord
          key={condition.property.name}
          {...condition}
          end={i < conditions.length - 1 ? ',' : last}
        />
      ))}
    </>
  )
}

/** "among those who saw /demo", the people that a thread has left. */
function PeopleWord({ end }: { end: ReactNode }) {
  const ask = useAsk()
  const { open } = useFollow()
  const { range, people } = useScope()
  const about = useAbout()
  return (
    <>
      {' among those who '}
      <WordMenu
        name="People"
        word={saidPeople(readPeople(people), range, about)}
        end={end}
        options={[{ value: 'thread', label: 'Open their thread' }]}
        values={[]}
        onChange={open}
        last={[{ label: 'Everybody again', onSelect: () => ask({ people: null }) }]}
      />
    </>
  )
}

const isAlwaysSaid = ({ filter }: Property) => filter === 0 || filter === 1

function ConditionWord({ property, values, end }: Condition & { end: ReactNode }) {
  const ask = useAsk()
  const { filters } = useScope()
  const { before, words } = saidValues(property, values)
  return (
    <>
      {` ${before} `}
      <WordPopover
        name={capital(property.label)}
        word={words}
        icon={values.length === 1 ? iconOf(property, values[0]) : undefined}
        end={end}
      >
        {(close) => (
          <Values
            property={property}
            values={values}
            close={close}
            last={
              isAlwaysSaid(property)
                ? undefined
                : [
                    {
                      label: 'Remove this condition',
                      onSelect: () => ask({ filters: withCondition(filters, property, []) }),
                    },
                  ]
            }
          />
        )}
      </WordPopover>
    </>
  )
}

function AddCondition({ properties }: { properties: Property[] }) {
  return (
    <WordPopover name="Add a condition">
      {(close) => <NewCondition properties={properties} close={close} />}
    </WordPopover>
  )
}

const HEADINGS = new Map(categories.map(({ id, label }) => [id, label]))

/** First which property, then which of its values. */
function NewCondition({ properties, close }: { properties: Property[]; close: () => void }) {
  const [property, setProperty] = useState<Property>()
  if (property) return <Values property={property} values={[]} close={close} />
  return (
    <WordOptions
      name="Property"
      options={properties.map((one) => ({
        ...optionOf(one),
        group: properties.length > MANY ? HEADINGS.get(one.category) : undefined,
      }))}
      values={[]}
      onChange={([name]) => setProperty(properties.find((one) => one.name === name))}
      close={() => {}}
    />
  )
}

interface ValuesProps extends Condition, Pick<WordMenuProps, 'last'> {
  close: () => void
}

/** The values that are there in this period, the most common first. */
function Values({ property, values, close, last }: ValuesProps) {
  const { asked, filters } = useScope()
  const { track } = useAnalytics()
  const ask = useAsk()

  // Each person is one person: what tells them apart is how much they did.
  const isPerson = property.name === 'user_id'
  const measure = isPerson ? 'count_events' : 'unique_users'
  const said = (number: number) => (isPerson ? counted(number, 'event') : people(number))
  const question = {
    ...asked,
    row_dimensions: [property.name],
    measures: [measure],
    filters: withCondition(filters, property, []),
    limit: MOST,
  }
  const { data, isLoading } = useQuery({
    queryKey: ['condition', question],
    queryFn: () =>
      fetchPivot(question, {
        meta: {
          cardName: 'Conditions',
          querySnippet: `the values of ${property.label}`,
          auxiliary: true,
        },
      }),
    staleTime: QUERY_STALE_TIME.default,
  })
  const all = data?.data ?? []
  const rows = all.filter((row) => row[property.name] !== null) // no condition says "no value"
  const option = (value: unknown) => ({
    value: String(value),
    label: valueName(property, value),
    icon: iconOf(property, value),
  })
  const there = rows.map((row) => ({
    ...option(row[property.name]),
    note: said(Number(row[measure])),
  }))
  const gone = values.filter((value) => !there.some((option) => option.value === value))

  return (
    <WordOptions
      name={capital(property.label)}
      options={[
        ...(isAlwaysSaid(property) ? [{ value: '', label: allOf(property.label) }] : []),
        ...there,
        ...gone.map(option),
      ]}
      values={values}
      onChange={(next) => {
        track('breakdown_applied', { dimension: property.name })
        ask({ filters: withCondition(filters, property, next) })
      }}
      several
      open={all.length >= MOST}
      loading={isLoading}
      last={last}
      close={close}
    />
  )
}
