import { WordMenu, type WordMenuProps } from '@stratif-io/design-system'
import { EVENT, useEvents, usePaint } from '../hooks/useWarehouse'

interface EventWordProps extends Pick<WordMenuProps, 'end' | 'last'> {
  /** What the event is for: "Step 1". */
  name: string
  /** Without one, the word is a "+". */
  value?: string | null
  /** What the sentence says when there is no event: "anywhere". */
  any?: string
  onChange: (event: string | null) => void
}

/** An event in the sentence, the most common ones first in its menu. */
export function EventWord({ name, value, any, end, onChange, last }: EventWordProps) {
  const { data: events = [] } = useEvents()
  const { paint } = usePaint(EVENT)
  return (
    <WordMenu
      name={name}
      word={value ?? any}
      end={end}
      options={[
        ...(any ? [{ value: '', label: any }] : []),
        ...events.map((event) => ({
          value: event.name,
          label: event.name,
          colour: paint(event.name).fill,
        })),
      ]}
      values={[value ?? '']}
      onChange={([event]) => onChange(event || null)}
      last={last}
    />
  )
}
