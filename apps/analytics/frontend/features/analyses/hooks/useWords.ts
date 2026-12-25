import { useEffect } from 'react'
import type { UseQueryResult } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { useSteps } from '@/features/analytics/funnel/hooks/useSteps'
import { useAsk } from '@/features/question/hooks/useAsk'
import { useEvents, usePivotOptions, useProperties } from '@/features/question/hooks/useWarehouse'
import type { Analysis, AnalysisWord } from '@/types'

const EVERY_EVENT = ['event_name', 'user_id'] // they tell nothing about where, or how

/**
 * What each word of the question is: the one of the address, else one that makes sense here. Empty
 * when it can be anything. As long as one is not known, `query` is what it waits for.
 */
export function useWords({ words: kinds }: Analysis) {
  const [address] = useSearchParams()
  const ask = useAsk()
  const { data: events } = useEvents()
  const { steps, query: search } = useSteps()
  const options = usePivotOptions()
  const properties = useProperties()

  const usual = (word: AnalysisWord): string | undefined => {
    if (word.kind === 'event') {
      const step = steps?.at(word.step === 'first' ? 0 : -1)
      return word.any ? '' : (step ?? (steps && events?.[0]?.name))
    }
    if (options.isPending) return undefined
    const named = properties.filter(({ name }) => !EVERY_EVENT.includes(name))
    const isRight = ({ category }: { category: string }) =>
      word.kind === 'property' && category === word.category
    return (named.find(isRight) ?? named[0] ?? properties[0])?.name
  }

  const words: Record<string, string> = {}
  let query: UseQueryResult | undefined
  for (const [name, word] of Object.entries(kinds)) {
    if (word.kind === 'unit') continue // it is in the address of every page
    const value = address.get(name) ?? usual(word)
    if (value === undefined) query = word.kind === 'event' ? search : options
    else words[name] = value
  }

  // The words we found go to the address too: it holds the whole question.
  const found = JSON.stringify(
    Object.fromEntries(Object.entries(words).filter(([name, value]) => value && !address.has(name)))
  )
  useEffect(() => {
    if (found !== '{}') ask({ words: JSON.parse(found), replace: true })
  }, [ask, found])

  return { words, query }
}
