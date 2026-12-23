import { WordMenu } from '@stratif-io/design-system'
import { useAsk } from '@/features/question/hooks/useAsk'
import { useScope } from '@/features/question/hooks/useScope'
import { EVENT, useEvents, usePaint } from '@/features/question/hooks/useWarehouse'
import { useAnalytics } from '@/lib/analytics'
import { withCondition } from '@/lib/conditions'

/** "events", or which ones: "Signed up events", "Signed up or 2 other events". */
export function EventsWord() {
  const { filters } = useScope()
  const { data: events = [] } = useEvents()
  const { paint } = usePaint(EVENT)
  const { track } = useAnalytics()
  const ask = useAsk()

  const names = filters[EVENT.name]?.split('|') ?? []
  const gone = names.filter((name) => !events.some((event) => event.name === name))
  const some = names.length > 2 ? `${names[0]} or ${names.length - 1} other` : names.join(' or ')
  return (
    <>
      <WordMenu
        name="Event"
        word={some || 'events'}
        options={[
          { value: '', label: 'all events' },
          ...events.map(({ name }) => ({ value: name, label: name, colour: paint(name).fill })),
          ...gone.map((name) => ({ value: name, label: name })),
        ]}
        values={names}
        onChange={(next) => {
          track('breakdown_applied', { dimension: EVENT.name })
          ask({ filters: withCondition(filters, EVENT, next) })
        }}
        several
      />
      {some && ' events'}
    </>
  )
}
