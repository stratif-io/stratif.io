import { useEffect } from 'react'
import type { UseQueryResult } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { useSteps } from '@/features/analytics/funnel/hooks/useSteps'
import { useAsk } from '@/features/question/hooks/useAsk'
import {
  EVENT,
  useEvents,
  usePivotOptions,
  useProperties,
} from '@/features/question/hooks/useWarehouse'
import type { Analysis, AnalysisWord } from '@/types'

/**
 * What each word of the question is: the one that somebody chose, else one that makes sense here.
 * Empty when it can be anything. As long as one is not known, `query` is what it waits for.
 */
export function useWords({ words: kinds }: Analysis, chosen: URLSearchParams) {
  const { data: events } = useEvents()
  const { steps, query: search } = useSteps()
  const options = usePivotOptions()
  const properties = useProperties()

  const usual = (word: AnalysisWord): string | undefined => {
    if (word.kind === 'event') {
      const step = steps?.at(word.step === 'first' ? 0 : -1)
      return word.any ? '' : (step ?? (steps && events?.[0]?.name))
    }
    if (word.kind === 'choice') return ''
    if (word.kind !== 'property' || !options.data) return undefined
    const [best = EVENT] = word.categories.flatMap((category) =>
      properties.filter((property) => property.category === category)
    )
    return best.name
  }

  const words: Record<string, string> = {}
  let query: UseQueryResult | undefined
  for (const [name, word] of Object.entries(kinds)) {
    if (word.kind === 'unit') continue // it is in the address of every page
    const value = chosen.get(name) ?? usual(word)
    if (value === undefined) query = word.kind === 'event' ? search : options
    else words[name] = value
  }

  return { words, query }
}

/** Puts the words we found in the address of the page: it holds the whole question. */
export function useWordsInAddress(words: Record<string, string>) {
  const [address] = useSearchParams()
  const ask = useAsk()
  const found = JSON.stringify(
    Object.fromEntries(Object.entries(words).filter(([name, value]) => value && !address.has(name)))
  )
  useEffect(() => {
    if (found !== '{}') ask({ words: JSON.parse(found), replace: true })
  }, [ask, found])
}
