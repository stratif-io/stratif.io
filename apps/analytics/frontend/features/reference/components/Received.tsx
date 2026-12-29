import type { ReactNode } from 'react'
import { useIsFetching, useQuery } from '@tanstack/react-query'
import { Coded, JsonViewer, Skeleton, cn } from '@stratif-io/design-system'
import { Failed } from '@/features/question/components/Failed'
import { Progress } from '@/features/question/components/Progress'
import { fetchAsProgram } from '@/lib/api'
import type { Reference } from '@/types'
import { answerOf, exampleOf, fieldsOf, notesOf, type Address } from '../reference'

interface ReceivedProps {
  reference: Reference
  address: Address
  /** The question, with its words. */
  question: string
  /** The words that it needs, and that we have not found yet. */
  missing: string[]
}

/** What a program receives: the real answer of a question, or what the others give back. */
export function Received(props: ReceivedProps) {
  const { reference, address } = props
  const schema = answerOf(address)
  if (address.method === 'GET') return <Live {...props} />
  if (!schema)
    return <Part title="What comes back">Nothing: the status is 204 when it is done.</Part>
  return (
    <Part title="What comes back">
      <JsonViewer
        label="What comes back"
        value={exampleOf(schema, reference)}
        noteOf={notesOf(schema, reference)}
        className="mt-3"
      />
    </Part>
  )
}

function Live({ reference, address, question, missing }: ReceivedProps) {
  const schema = answerOf(address)
  const { path, route } = address
  const query = useQuery({
    queryKey: ['reference', path, question],
    queryFn: ({ signal }) =>
      fetchAsProgram(question, {
        signal,
        meta: { cardName: 'API', querySnippet: route.summary },
      }),
    enabled: !missing.length,
    // The words change under the same address: its answer stays until the next one is there.
    placeholderData: (before, last) => (last?.queryKey[1] === path ? before : undefined),
  })
  const isLooking = useIsFetching() > 0
  if (query.error) return <Failed query={query} className="mt-8" />
  if (missing.length && !isLooking)
    return (
      <Part title="What it answers">
        It answers once it has a <Coded>{`\`${missing[0]}\``}</Coded>.
      </Part>
    )
  if (!query.data)
    return (
      <Part title="What it answers">
        <div className="mt-1 min-h-5 animate-late">
          <Progress />
        </div>
        <Skeleton className="mt-3 h-64 rounded-xl" />
      </Part>
    )
  const { status, body } = query.data
  const isAnswer = status < 300
  const isObject = typeof body === 'object' && body !== null && !Array.isArray(body)
  const others =
    isAnswer && isObject ? fieldsOf(schema, reference).filter(({ name }) => !(name in body)) : []
  return (
    <Part title={isAnswer ? 'What it answers' : `It answers ${status}`}>
      <JsonViewer
        label="What it answers"
        value={body}
        noteOf={isAnswer ? notesOf(schema, reference) : undefined}
        className={cn(
          'mt-3 transition-opacity duration-200',
          query.isPlaceholderData && 'opacity-40'
        )}
      />
      {others.length > 0 && (
        <>
          <p className="mt-3">It can also have:</p>
          <dl className="mt-1.5 grid gap-1">
            {others.map(({ name, note }) => (
              <div key={name}>
                <dt className="inline">
                  <Coded>{`\`${name}\``}</Coded>
                </dt>{' '}
                <dd className="inline">
                  <Coded>{note ?? ''}</Coded>
                </dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </Part>
  )
}

export function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mt-8 text-sm text-muted-foreground">
      <h2 className="text-[15px] font-[640] text-foreground">{title}</h2>
      {children}
    </div>
  )
}
