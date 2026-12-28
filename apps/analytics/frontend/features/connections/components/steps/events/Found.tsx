import type { ReactNode } from 'react'
import { Button, Ranks, cn } from '@stratif-io/design-system'
import { TYPOGRAPHY } from '@/lib/constants'
import { listed } from '@/lib/words'
import type { Discovery } from '@/types'
import type { SchemaForm } from '../../../hooks/useSchemaForm'
import { withFound, type SchemaFormState } from '../../../utils/schema'

interface FoundProps {
  /** The setup that this one would replace. */
  form: SchemaFormState
  found: Discovery
  /** Another answer is on its way. */
  isOld: boolean
}

/** What a setup gives, to check it before it is used. */
export function Found({ form, found: { preview, settings, notes }, isOld }: FoundProps) {
  const more = preview.kinds - preview.actions.length
  const [before, names] = [form, withFound(form, settings)].map(({ customProps }) =>
    customProps.map(({ name }) => name)
  )
  const lost = before.filter((name) => !names.includes(name))
  const known = [
    ...(lost.length
      ? [
          `You will lose ${listed(lost)}: this setup does not have ${lost.length > 1 ? 'them' : 'it'}.`,
        ]
      : []),
    ...notes,
  ]
  return (
    <div
      aria-busy={isOld}
      className={cn(
        'mt-8 grid gap-x-12 gap-y-8 transition-opacity desk:grid-cols-2',
        isOld && 'opacity-50'
      )}
    >
      <Part title="The most common events">
        <Ranks rows={preview.actions.map(({ name, events }) => ({ name, value: events }))} />
        {more > 0 && <p className="text-sm text-faint">and {more.toLocaleString('en-US')} more</p>}
      </Part>
      <div className="flex flex-col gap-8">
        <Part title="What each one says">
          <p className="break-words text-muted-foreground">
            {listed(names) || 'Who did it, and when. Nothing more.'}
          </p>
        </Part>
        {known.length > 0 && (
          <Part title="Good to know">
            {known.map((note) => (
              <p key={note} className="mb-3 text-muted-foreground">
                {note}
              </p>
            ))}
          </Part>
        )}
      </div>
    </div>
  )
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <h3 className={cn(TYPOGRAPHY.cardTitle, 'mb-2.5')}>{title}</h3>
      {children}
    </section>
  )
}

interface UseProps {
  found: Discovery
  settings: SchemaForm
  isOld: boolean
  /** Asks first, when something would be lost. */
  replacing?: (act: () => void) => void
  onUsed: (found: Discovery) => void
  onNext: () => void
}

/** Saves the setup and opens the pages, or goes on with the one that is saved. */
export function UseIt({
  found,
  settings,
  isOld,
  replacing = (act) => act(),
  onUsed,
  onNext,
}: UseProps) {
  const { form, adopt, upsert } = settings
  if (form.eventsQuery === found.settings.events_query && !upsert.isPending)
    return <Button onClick={onNext}>Next</Button>
  return (
    <Button
      disabled={isOld}
      loading={upsert.isPending}
      onClick={() => replacing(() => adopt(found, { onSuccess: () => onUsed(found) }))}
    >
      Use this setup
    </Button>
  )
}
