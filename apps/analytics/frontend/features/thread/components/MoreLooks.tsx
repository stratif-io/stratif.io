import { WordOptions, WordPopover } from '@stratif-io/design-system'
import { optionOf } from '@/features/question/options'
import { useProperties } from '@/features/question/hooks/useWarehouse'
import { lookOfProperty } from '@/lib/thread'

const NOT_THEIRS = ['event_name', 'user_id'] // one has its look, the other tells them apart

/** The properties that are not among the first looks. */
export function MoreLooks({ known, onLook }: { known: string[]; onLook: (look: string) => void }) {
  const others = useProperties().filter(
    ({ name }) => !NOT_THEIRS.includes(name) && !known.includes(name)
  )
  if (!others.length) return null
  return (
    <WordPopover name="Look at another property">
      {(close) => (
        <WordOptions
          name="Property"
          options={others.map(optionOf)}
          values={[]}
          onChange={([name]) => onLook(lookOfProperty(name))}
          close={close}
        />
      )}
    </WordPopover>
  )
}
