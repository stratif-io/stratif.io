import { Value, cn } from '@stratif-io/design-system'
import categories from '@/config/dimension-categories.json'
import type { Trait } from '../traits'

const MANY = 8 // properties, before they need headings

interface TraitsProps {
  /** Whose, or of what. */
  of: string
  traits: Trait[]
  /** Under something else: it takes less room. */
  tight?: boolean
  className?: string
}

/** Properties and their values. */
export function Traits({ of, traits, tight, className }: TraitsProps) {
  const kinds =
    traits.length > MANY
      ? categories.map(({ id, label }) => ({
          label,
          traits: traits.filter(({ category }) => category === id),
        }))
      : [{ label: null, traits }]
  return (
    <div role="group" aria-label={of} className={className}>
      {kinds
        .filter(({ traits }) => traits.length > 0)
        .map(({ label: kind, traits }) => (
          <section key={kind} className="not-first:mt-4">
            {kind && <h2 className="mb-1 text-[13px] text-faint">{kind}</h2>}
            <dl>
              {traits.map(({ label, value, icon }) => (
                <div
                  key={label}
                  className={cn(
                    'grid grid-cols-[88px_minmax(0,1fr)] gap-x-3',
                    tight ? 'py-0.5 text-[13.5px]' : 'py-1.5'
                  )}
                >
                  <dt className="text-faint wrap-anywhere">{label}</dt>
                  <dd className="font-[560] wrap-anywhere">
                    <Value icon={icon}>{value}</Value>
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
    </div>
  )
}
