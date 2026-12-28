import { useAnswer } from '@/features/question/hooks/useAnswer'
import { fetchStory } from '@/lib/api'

/** What happened in the period, and what people do more or less than before. */
export const useStory = () =>
  useAnswer('story', [], (asked) =>
    fetchStory(asked, { meta: { cardName: 'Story', querySnippet: 'what happened' } })
  )
