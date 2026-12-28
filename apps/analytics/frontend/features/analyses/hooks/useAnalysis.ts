import { useAnswer } from '@/features/question/hooks/useAnswer'
import { useScope } from '@/features/question/hooks/useScope'
import { EVENT, useProperties } from '@/features/question/hooks/useWarehouse'
import { fetchAnalysis } from '@/lib/api'
import { propertyNamed, withCondition } from '@/lib/conditions'
import { unitsFor } from '@/lib/period'
import type { Analysis, Granularity } from '@/types'
import type { Shown } from '../answer'
import { useWords } from './useWords'

/** The unit of the other pages, or a day: nobody is new, or gone, for an hour. */
function useWholeUnits() {
  const { unit, period } = useScope()
  const units = unitsFor(period?.days ?? null).filter((one) => one !== 'hour')
  const all: Granularity[] = units.length ? units : ['day']
  return { unit: all.includes(unit) ? unit : all[0], units: all }
}

/** The words of an analysis, some of them chosen, and its answer. */
export function useAnalysis(analysis: Analysis, chosen: URLSearchParams) {
  const { asked } = useScope()
  const properties = useProperties()
  const { unit, units } = useWholeUnits()
  const { words, query: search } = useWords(analysis, chosen)

  const kinds = Object.entries(analysis.words)
  const has = (kind: string) => kinds.some(([, word]) => word.kind === kind)
  const by = kinds.find(([, word]) => word.kind === 'property')?.[0]
  // To keep a single event would empty a question that has its own.
  const hasEvent = has('event')
  const filters = hasEvent ? withCondition(asked.filters, EVENT, []) : asked.filters
  const { event_name: only } = filters

  const query = useAnswer(
    analysis.id,
    [words, has('unit') && unit],
    async (about) => {
      const answer = await fetchAnalysis(
        analysis.id,
        { ...about, words, unit: has('unit') ? unit : undefined },
        { meta: { cardName: analysis.name, querySnippet: Object.values(words).join(', ') } }
      )
      // The question goes with its answer: the page may already be asking the next one.
      return {
        ...answer,
        unit,
        by: by && words[by],
        asked: {
          ...(Object.keys(words).length && { words }),
          ...(has('unit') && unit !== 'day' && { unit }),
          ...(only && { filters: { event_name: only } }),
        },
      }
    },
    search ? null : { ...asked, filters }
  )
  const { by: named, ...answer } = query.data ?? {}
  // An address can name a property before we know what it is.
  const property = named ? propertyNamed(named, properties) : undefined
  const isAnswer = query.data?.columns !== undefined
  return {
    words,
    unit,
    units,
    hasEvent,
    query: search ?? query,
    sql: query.data?.sql,
    isEmpty: query.data !== undefined && !isAnswer,
    shown: isAnswer ? ({ ...answer, by: property } as Shown) : undefined,
  }
}
