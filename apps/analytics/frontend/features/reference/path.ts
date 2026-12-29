import type { Question } from '@/features/question/hooks/useAsk'
import { parsePeriod } from '@/lib/period'
import { COMMON, type Address } from './reference'

const PAGE = '/reference'

/** The page of an address: "/reference/api/story". */
export const placeOf = ({ method, path }: Address) => ({
  path: PAGE + path,
  words: { method: method === 'GET' ? null : method },
})

const short = (path: string) => path.replace(/\/$/, '')
/** "/api/users/{user_id}/events", with somebody in it or not. */
const patternOf = ({ path }: Address) =>
  new RegExp(`^${PAGE}${short(path).replace(/\{(\w+)\}/g, '(?<$1>[^/]+)')}/?$`)

/** The address that a page is about, the first one when it does not say. */
export function addressAt(pathname: string, method: string | null, addresses: Address[]) {
  const isHere = (one: Address) => one.method === (method ?? 'GET') && patternOf(one).test(pathname)
  return addresses.find(isHere) ?? addresses[0]
}

/** What the page says of the names between braces. */
export function valuesIn(pathname: string, address: Address): Record<string, string> {
  const said = Object.entries(patternOf(address).exec(pathname)?.groups ?? {})
  return Object.fromEntries(
    said
      .map(([name, value]) => [name, decodeURIComponent(value)])
      .filter(([name, value]) => value !== `{${name}}`)
  )
}

/** The page of a question that the server was asked: its words, its period, its people. */
export function pageOf(asked: string): Question {
  const { pathname, searchParams } = new URL(asked, 'http://server')
  const from = searchParams.get('start_date') ?? ''
  const to = searchParams.get('end_date') ?? ''
  // A period of whole days that ends today is asked until now.
  const period = { from, to: from.includes('T') ? to : to.slice(0, 10) }
  return {
    path: PAGE + pathname,
    words: Object.fromEntries([...searchParams].filter(([name]) => !COMMON.includes(name))),
    range: parsePeriod(new URLSearchParams(period)) ?? { from: null, to: null },
    filters: JSON.parse(searchParams.get('filters') ?? '{}'),
    people: searchParams.get('people'),
  }
}
