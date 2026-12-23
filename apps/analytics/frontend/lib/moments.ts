/**
 * The moments of the events, as the warehouse wrote them. It keeps them without a zone: here they
 * are in UTC, so that no clock changes them.
 */

/** Not a number when nobody can read it. */
export const timeOf = (timestamp: string) =>
  Date.parse(`${timestamp.slice(0, 19).replace(' ', 'T')}Z`)

const written = (at: number) => new Date(at).toISOString()

/** "23:41". */
export const saidTime = (at: number) => written(at).slice(11, 16)
/** "23:41:05". */
export const saidSecond = (at: number) => written(at).slice(11, 19)

export const isThisYear = (at: number, now: Date) =>
  new Date(at).getUTCFullYear() === now.getFullYear()

/** "Dec 13", with the year when it is not this one. */
export const saidDay = (at: number, now: Date) =>
  new Date(at).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: isThisYear(at, now) ? undefined : 'numeric',
    timeZone: 'UTC',
  })

/** "Dec 13 at 23:41", or what the warehouse wrote when nobody can read it. */
export function saidMoment(timestamp: string, now: Date): string {
  const at = timeOf(timestamp)
  return Number.isNaN(at) ? timestamp : `${saidDay(at, now)} at ${saidTime(at)}`
}
