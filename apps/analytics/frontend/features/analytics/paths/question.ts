export const UNITS = ['seconds', 'minutes', 'hours', 'days'] as const

export interface Pause {
  length: number
  unit: (typeof UNITS)[number]
}

/** A question about the ways people take, the way its address says it. */
export interface PathsQuestion {
  start: string | null
  end: string | null
  /** Steps of the shortest and of the longest way, both ends included. */
  least: number | null
  most: number
  /** The longest time between two steps. */
  pause: Pause | null
  /** Each visit on its own, not the whole period. */
  oneVisit: boolean
  /** How many ways, the most common first. */
  top: number
}

export const SHORTEST = 2
export const LONGEST = 10
export const USUAL = 5
const MOST_WAYS = 100 // the server gives no more

const within = (text: string | null, least: number, most: number) => {
  const value = parseInt(text ?? '', 10)
  return Number.isNaN(value) ? null : Math.min(most, Math.max(least, value))
}

export function readQuestion(address: URLSearchParams): PathsQuestion {
  const start = address.get('start') || null
  const end = address.get('end') || null
  const most = within(address.get('max'), SHORTEST, LONGEST) ?? USUAL
  const least = within(address.get('min'), SHORTEST, most) ?? SHORTEST
  const length = parseInt(address.get('maxTime') ?? '', 10)
  return {
    start,
    end,
    // A tree is made of every way, the shortest ones too.
    least: start && end && least > SHORTEST ? least : null,
    most,
    pause:
      length > 0
        ? { length, unit: UNITS.find((unit) => unit === address.get('timeUnit')) ?? 'minutes' }
        : null,
    oneVisit: address.get('groupBy') === 'session_id',
    top: within(address.get('top'), 1, MOST_WAYS) ?? MOST_WAYS,
  }
}

/** "30 minutes", "1 day". */
export const saidPause = ({ length, unit }: Pause) =>
  `${length} ${length === 1 ? unit.slice(0, -1) : unit}`
