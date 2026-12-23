import { useAnswer } from '@/features/question/hooks/useAnswer'
import { EVENT } from '@/features/question/hooks/useWarehouse'
import { fetchPivot } from '@/lib/api'

const FEW = 5

/** What the most people did. */
export function useTopEvents() {
  return useAnswer('overview-events', [], async (asked) => {
    const { data } = await fetchPivot(
      { ...asked, row_dimensions: [EVENT.name], measures: ['unique_users'], limit: FEW },
      { meta: { cardName: 'What do they do?', querySnippet: 'people per event' } }
    )
    return data
      .map((row) => ({ name: String(row[EVENT.name]), value: Number(row.unique_users) }))
      .sort((a, b) => b.value - a.value)
  })
}
