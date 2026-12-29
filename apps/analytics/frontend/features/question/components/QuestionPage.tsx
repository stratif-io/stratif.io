import { useEffect, useState, type ReactNode, type SyntheticEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { UseQueryResult } from '@tanstack/react-query'
import {
  Answer,
  Sentence,
  Skeleton,
  type AnswerProps,
  type SqlWords,
  type View,
} from '@stratif-io/design-system'
import { useAnalytics } from '@/lib/analytics'
import { useAsk } from '../hooks/useAsk'
import { useNothing } from '../hooks/useNothing'
import { Failed } from './Failed'
import { Progress } from './Progress'
import { SqlView } from './SqlView'

export interface QuestionPageProps {
  /** What our own usage events call it. */
  chart: string
  /** The question, in words. */
  sentence: ReactNode
  /** What the server says. */
  query: Pick<UseQueryResult, 'error' | 'refetch' | 'isPlaceholderData'>
  /** The same, in one sentence. Nothing while the server is thinking. */
  answer?: Pick<AnswerProps, 'title' | 'detail' | 'next'>
  isEmpty?: boolean
  /** The ways to read it, when the figure is not the only one. It starts with the first. */
  views?: readonly View[]
  table?: ReactNode
  sql?: string
  /** What each word of the question looks like in the SQL. */
  words?: SqlWords
  actions?: ReactNode
  /** Stays above the figure, and above its SQL. */
  top?: ReactNode
  /** The figure. */
  children?: ReactNode
}

/** A question in plain words, its answer in one sentence, and the figure that shows it. */
export function QuestionPage({
  chart,
  sentence,
  query,
  answer,
  isEmpty = false,
  views,
  table,
  sql,
  words,
  actions,
  top,
  children,
}: QuestionPageProps) {
  const { track } = useAnalytics()
  useEffect(() => track('chart_viewed', { chart_type: chart }), [chart, track])

  const [address] = useSearchParams()
  const ask = useAsk()
  const nothing = useNothing()
  const first = views?.[0] ?? 'chart'
  const view = views?.find((one) => one === address.get('view')) ?? first

  const [lit, setLit] = useState<string | null>(null)
  const light = ({ target }: SyntheticEvent) =>
    setLit((target as Element).closest<HTMLElement>('[data-word]')?.dataset.word ?? null)

  return (
    <div className="flex min-h-full flex-col">
      <Sentence
        onPointerOver={light}
        onPointerLeave={() => setLit(null)}
        onFocus={light}
        onBlur={() => setLit(null)}
      >
        {sentence}
      </Sentence>
      {query.error ? (
        <Failed query={query} className="mt-4" />
      ) : (
        <>
          <Answer
            {...(isEmpty ? nothing : (answer ?? { title: null }))}
            views={views}
            view={view}
            onView={(next) => ask({ words: { view: next === first ? null : next }, replace: true })}
            actions={actions}
            old={query.isPlaceholderData}
            waiting={<Progress key={address.toString()} />}
          />
          {top && !isEmpty && <div className="mt-[22px] max-desk:mt-4">{top}</div>}
          <div className="relative mt-[22px] flex min-h-[460px] flex-1 flex-col *:min-h-0 *:flex-1 max-desk:mt-[18px] max-desk:block max-desk:min-h-0">
            {view === 'sql' && sql ? (
              <SqlView sql={sql} words={words} lit={lit} />
            ) : isEmpty ? null : !answer ? (
              <Skeleton className="rounded-xl max-desk:h-[420px]" />
            ) : view === 'table' ? (
              table
            ) : (
              children
            )}
          </div>
        </>
      )}
    </div>
  )
}
