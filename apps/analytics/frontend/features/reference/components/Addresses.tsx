import { Link } from 'react-router-dom'
import { Fold, cn } from '@stratif-io/design-system'
import { useAddressOf } from '@/features/question/hooks/useAsk'
import type { Reference } from '@/types'
import { placeOf } from '../path'
import type { Address } from '../reference'

interface AddressesProps {
  reference: Reference
  addresses: Address[]
  current: Address
}

/** Every address, under the name of its section. The one of this page is open. */
export function Addresses({ reference, addresses, current }: AddressesProps) {
  const addressOf = useAddressOf()
  return (
    <nav aria-label="Addresses" className="text-sm">
      {reference.tags.map(({ name }) => {
        const isHere = current.route.tags[0] === name
        return (
          <Fold key={name} name={name} startsOpen={isHere} className="font-[560]">
            <ul className="mb-2 mt-0.5 grid gap-0.5">
              {addresses
                .filter(({ route }) => route.tags[0] === name)
                .map((address) => (
                  <li key={`${address.method} ${address.path}`}>
                    <Link
                      to={addressOf(placeOf(address))}
                      aria-current={address === current ? 'page' : undefined}
                      className={cn(
                        'block rounded-md px-2 py-1 leading-[1.35] transition-colors',
                        address === current
                          ? 'bg-selected font-semibold'
                          : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                      )}
                    >
                      {address.route.summary}
                    </Link>
                  </li>
                ))}
            </ul>
          </Fold>
        )
      })}
    </nav>
  )
}
