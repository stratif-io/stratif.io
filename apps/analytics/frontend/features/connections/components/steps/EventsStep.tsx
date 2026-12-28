import { useState, type ReactNode } from 'react'
import { Button, Skeleton, Textarea, cn } from '@stratif-io/design-system'
import type { Discovery } from '@/types'
import type { SchemaForm } from '../../hooks/useSchemaForm'
import { useDiscovery } from '../../hooks/useConnectionsData'
import { withTable, type SchemaFormState } from '../../utils/schema'
import { summaryOf } from '../../utils/summaryOf'
import { Problem, Step } from '../Step'
import { Found, UseIt } from './events/Found'
import { Questions } from './events/Questions'
import { Replace } from './events/Replace'
import { TableStep } from './TableStep'

/** The search does everything. By hand, the events come from a table or from a query. */
type Way = 'search' | 'table' | 'query'

const WAYS: Record<Way, string> = {
  search: 'Search the whole database',
  query: 'Write a query',
  table: 'Choose a table',
}

function wayOf({ eventsTable, eventsQuery, answers }: SchemaFormState): Way {
  if (eventsTable) return 'table'
  // A search leaves the answers to its questions, and a query written by hand has none.
  return eventsQuery && !Object.keys(answers).length ? 'query' : 'search'
}

interface EventsStepProps {
  connId: string
  settings: SchemaForm
  /** The events are known: the pages can open. */
  onUsed: (found: Discovery) => void
  onNext: () => void
}

/** Where the events are. */
export function EventsStep({ settings, ...step }: EventsStepProps) {
  const { form, saveNow, upsert } = settings
  const [way, setWay] = useState(() => wayOf(form))
  const [query, setQuery] = useState(form.eventsQuery)
  const [replace, setReplace] = useState<() => void>()
  const isMine = wayOf(form) === 'query'
  const replacing = (act: () => void) => (isMine ? setReplace(() => act) : act())
  const question = (
    <Replace query={form.eventsQuery} replace={replace} onClose={() => setReplace(undefined)} />
  )

  const go = (next: Way) => (
    <Button variant="ghost" className="text-muted-foreground" onClick={() => setWay(next)}>
      {WAYS[next]}
    </Button>
  )
  if (way === 'table')
    return (
      <>
        <TableStep
          connId={step.connId}
          currentTable={form.eventsTable}
          save={upsert}
          onConfirm={(table) =>
            replacing(() => saveNow(withTable(form, table), { onSuccess: step.onNext }))
          }
          others={
            <>
              {go('search')}
              {go('query')}
            </>
          }
        />
        {question}
      </>
    )
  if (way === 'query')
    return (
      <Written
        {...step}
        settings={settings}
        query={query}
        others={
          <>
            {go('search')}
            {go('table')}
          </>
        }
      />
    )
  return (
    <>
      <Searched
        {...step}
        settings={settings}
        replacing={replacing}
        onEdit={(found) => {
          setQuery(found)
          setWay('query')
        }}
        others={go('table')}
      />
      {question}
    </>
  )
}

interface SearchedProps extends EventsStepProps {
  /** Asks first, when a query that somebody wrote would be lost. */
  replacing: (act: () => void) => void
  /** Goes on by hand, from the query that was found. */
  onEdit: (query: string) => void
  others: ReactNode
}

/** The search, and what it asks. */
function Searched({ connId, settings, replacing, onEdit, others, ...then }: SearchedProps) {
  const [given, setGiven] = useState(settings.form.answers)
  const search = useDiscovery(connId, { answers: given })
  const { data: found, error, isPlaceholderData: isOld } = search
  const isInUse = found?.settings.events_query === settings.form.eventsQuery
  const hint = found?.tool ? 'It is ready to use.' : 'It is a guess: change what is wrong.'

  return (
    <Step
      title={found?.tool ? `This is ${found.tool}` : 'Your events'}
      line={
        found
          ? `${summaryOf(found)} ${isInUse ? 'It is the setup in use.' : hint}`
          : 'Who does what in this database, and when. Nothing is written in it.'
      }
      saves={[settings.upsert, settings.upsertFilter]}
      onRetry={settings.retry}
      action={
        found && (
          <UseIt {...then} found={found} settings={settings} isOld={isOld} replacing={replacing} />
        )
      }
    >
      {error && <Problem>{error.message}</Problem>}
      {found && (
        <>
          <Questions
            questions={found.questions}
            given={isOld ? given : {}}
            onAnswer={(id, answer) => setGiven((others) => ({ ...others, [id]: answer }))}
          />
          <Found form={settings.form} found={found} isOld={isOld} />
        </>
      )}
      {search.isPending && (
        <div role="status" aria-label="Looking for the events" className="mt-6">
          <Skeleton className="h-60" />
        </div>
      )}
      {!search.isPending && (
        <div className={cn('mt-8 flex flex-wrap items-center gap-x-1.5 gap-y-2', found && '-ml-4')}>
          {!found && (
            <Button
              onClick={() => (Object.keys(given).length ? setGiven({}) : void search.refetch())}
            >
              Search again
            </Button>
          )}
          <Button
            variant="ghost"
            className="text-muted-foreground"
            onClick={() => onEdit(found?.settings.events_query ?? '')}
          >
            {found ? 'Edit the query' : WAYS.query}
          </Button>
          {others}
        </div>
      )}
    </Step>
  )
}

interface WrittenProps extends EventsStepProps {
  /** The one to start from. */
  query: string
  others: ReactNode
}

/** A query that somebody writes. It is read before it is used. */
function Written({ connId, settings, query, others, ...then }: WrittenProps) {
  const [text, setText] = useState(query)
  const [asked, setAsked] = useState(query)
  const { data, error, isFetching, refetch } = useDiscovery(connId, { query: asked })
  const found = text === asked && !error ? data : undefined

  return (
    <Step
      title="The query of your events"
      line="It gives user_id, timestamp and event_name. Every other column says something about the event."
      saves={[settings.upsert, settings.upsertFilter]}
      onRetry={settings.retry}
    >
      <Textarea
        aria-label="Query"
        spellCheck={false}
        value={text}
        onChange={(event) => setText(event.target.value)}
        className="mt-5 min-h-[300px] font-mono text-[13.5px] leading-[1.7]"
      />
      {text === asked && error && <Problem>{error.message}</Problem>}
      <div className="mt-4 flex flex-wrap items-center gap-x-1.5 gap-y-2">
        {found ? (
          <UseIt {...then} found={found} settings={settings} isOld={isFetching} />
        ) : (
          <Button
            disabled={!text.trim()}
            loading={isFetching}
            onClick={() => (text === asked ? void refetch() : setAsked(text))}
          >
            Read the query
          </Button>
        )}
        {others}
      </div>
      {found && (
        <>
          <p className="mt-7">{summaryOf(found)}</p>
          <Found form={settings.form} found={found} isOld={isFetching} />
        </>
      )}
    </Step>
  )
}
