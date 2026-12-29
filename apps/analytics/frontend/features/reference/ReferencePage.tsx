import { useMemo, useState } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import {
  Answer,
  CodeBlock,
  Coded,
  JsonViewer,
  Prose,
  Segmented,
  Sentence,
  WordMenu,
} from '@stratif-io/design-system'
import { Ending } from '@/features/question/components/Ending'
import { Failed } from '@/features/question/components/Failed'
import { PeriodWord } from '@/features/question/components/PeriodWord'
import { useAsk } from '@/features/question/hooks/useAsk'
import { serverUrl } from '@/lib/api'
import type { Reference } from '@/types'
import { LANGUAGES, type LanguageName } from './code'
import { Addresses } from './components/Addresses'
import { Parameters } from './components/Parameters'
import { Part, Received } from './components/Received'
import { useReference } from './hooks/useReference'
import { useValues } from './hooks/useValues'
import { addressAt, placeOf } from './path'
import { addressesOf, answerOf, bodyOf, exampleOf, notesOf, takes, type Address } from './reference'

/** How a program asks the same questions. The server says everything that is written here. */
export function ReferencePage() {
  const query = useReference()
  if (query.error) return <Failed query={query} className="mt-4" />
  return query.data ? <Page reference={query.data} /> : null
}

const NAMES = Object.keys(LANGUAGES) as LanguageName[]
/** "The people" in a sentence: "How does a program ask for the people?" */
const said = (name: string) => name[0].toLowerCase() + name.slice(1)

function Page({ reference }: { reference: Reference }) {
  const { pathname } = useLocation()
  const [words] = useSearchParams()
  const ask = useAsk()
  const addresses = useMemo(() => addressesOf(reference), [reference])
  const address = addressAt(pathname, words.get('method'), addresses)
  const [language, setLanguage] = useState<LanguageName>('curl')
  const given = useValues(address)

  const { method, path, route } = address
  const isQuestion = method === 'GET'
  const missing = given.flatMap(({ name, isNeeded, value }) => (isNeeded && !value ? name : []))
  const asked = given.flatMap(({ name, in: where, value }): [string, string][] =>
    where === 'query' && value ? [[name, value]] : []
  )
  const filled = path.replace(/\{(\w+)\}/g, (unknown, name: string) => {
    const value = given.find((one) => one.name === name)?.value
    return value ? encodeURIComponent(value) : unknown
  })
  const body = bodyOf(address)
  const sent = body && exampleOf(body, reference)
  const code = LANGUAGES[language]({
    method,
    url: serverUrl() + filled,
    asked,
    body: sent,
    hasKey: Boolean(route.security),
    hasAnswer: Boolean(answerOf(address)),
  })
  const [first, ...others] = route.description.split(/\n\s*\n/)
  const hasPeriod = takes(address, 'start_date') || takes(address, 'end_date')
  const key = (one: Address) => `${one.method} ${one.path}`

  return (
    <div className="xl:grid xl:grid-cols-[186px_minmax(0,1fr)] xl:gap-9">
      <div className="hidden xl:block">
        <div className="sticky top-0 -mx-2 max-h-[calc(100dvh-3.25rem)] overflow-y-auto px-2 pb-4">
          <Addresses {...{ reference, addresses, current: address }} />
        </div>
      </div>
      <div className="min-w-0">
        <Sentence>
          {isQuestion ? 'How does a program ask for ' : 'How does a program '}
          <WordMenu
            name="Address"
            word={said(route.summary)}
            end={hasPeriod ? undefined : '?'}
            options={addresses.map((one) => ({
              value: key(one),
              label: one.route.summary,
              group: one.route.tags[0],
            }))}
            values={[key(address)]}
            onChange={([next]) => ask(placeOf(addresses.find((one) => key(one) === next)!))}
          />{' '}
          {hasPeriod && (takes(address, 'filters') ? <Ending /> : <PeriodWord end="?" />)}
        </Sentence>
        <Answer
          title={`${method} ${path}`}
          detail={<Coded>{first}</Coded>}
          actions={
            <Segmented
              label="Language"
              value={language}
              options={NAMES.map((name) => ({ value: name, label: name }))}
              onChange={(name) => setLanguage(name as LanguageName)}
              className="max-tablet:grow"
            />
          }
        />
        <div className="mt-[22px] max-desk:mt-[18px]">
          <CodeBlock label={`The question in ${language}`} code={code} />
        </div>
        <Parameters given={given} />
        {others.length > 0 && <Prose text={others.join('\n\n')} className="mt-4 text-sm" />}
        {body && (
          <Part title="What it sends">
            <JsonViewer
              label="What it sends"
              value={sent}
              noteOf={notesOf(body, reference)}
              className="mt-3"
            />
          </Part>
        )}
        <Received
          key={key(address)}
          {...{ reference, address }}
          question={`${filled}${asked.length ? `?${new URLSearchParams(asked)}` : ''}`}
          missing={missing}
        />
        <Part title="For every question">
          <Prose text={reference.info.description} className="mt-3 text-sm" />
          <p className="mt-3">
            An agent, or a tool that makes a client, reads all of this in{' '}
            <a
              href={`${serverUrl()}/openapi.json`}
              className="font-semibold text-foreground underline decoration-mark underline-offset-[3px] hover:decoration-foreground"
            >
              /openapi.json
            </a>
            , in the OpenAPI format.
          </p>
        </Part>
      </div>
    </div>
  )
}
