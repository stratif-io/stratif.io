import { count, percent, type CrowdChoice, type CrowdStage } from '@stratif-io/design-system'
import { eachDayOfInterval, format, isSameYear, parseISO } from 'date-fns'
import { counted, people } from '@/lib/words'
import type { Loyalty, Stitch } from '@/types'

const MONTH = 31 // days
const NEW_IDENTITY = 'Some tools, like Umami, give everybody a new identity each month.'

const sizeOf = ({ here, away, gone }: { here: number; away: number; gone: number }) =>
  here + away + gone

/** What the page says and draws. Nothing when nobody came. */
export function loyaltyOf({ first, last, window, people: all, groups, crowd }: Loyalty) {
  if (!first || !last || !all) return null
  const dates = eachDayOfInterval({ start: parseISO(first), end: parseISO(last) })
  const words = isSameYear(dates[0], dates[dates.length - 1]) ? 'MMM d' : 'MMM d, yyyy'

  // The stages that somebody has reached, and the next one when the period allows it.
  const reached = groups.reduce((most, group, i) => (sizeOf(group) ? i : most), 0)
  const shown = groups.filter(({ days }, i) => i <= reached + 1 && days <= dates.length)
  const stages = shown.map(({ days, ...total }, i): CrowdStage => {
    const next = shown[i + 1]?.days
    const isOne = next ? next === days + 1 : dates.length === days
    const name = isOne
      ? counted(days, 'day')
      : next
        ? `${days} to ${next - 1} days`
        : `${days} days or more`
    return {
      days,
      name,
      short: name.replace(/ days( or more)?$/, (_, more) => (more ? '+' : '')),
      total,
    }
  })
  return {
    ...said({ all, stages, window, length: dates.length, crowd }),
    stages,
    dates: dates.map((date) => format(date, 'yyyy-MM-dd')),
    days: dates.map((date) => format(date, words)),
    people: crowd.map(([id, days]) => ({ id, days })),
  }
}

/** The title, and the sentence under it. */
function said({
  all,
  stages: [, ...returned],
  window,
  length,
  crowd,
}: Pick<Loyalty, 'window' | 'crowd'> & { all: number; stages: CrowdStage[]; length: number }) {
  if (length === 1)
    return {
      title: `${people(all)} came on this day`,
      detail: 'Choose a longer period to see who comes back.',
    }
  const back = returned.reduce((sum, { total }) => sum + sizeOf(total), 0)
  const isShort = length > 2 * MONTH && !crowd.some(([, days]) => days.at(-1)! - days[0] > MONTH)
  const why = isShort ? ` ${NEW_IDENTITY}` : ''
  if (!back)
    return {
      title: 'Nobody came back on another day',
      detail: `${people(all)} came, each of them on a single day.${why}`,
    }
  const gone = returned.reduce((sum, { total }) => sum + total.gone, 0)
  return {
    title: `${percent(back / all)} of people came back on another day`,
    detail: `${count(back)} of ${people(all)}${length > window ? still(back, back - gone, window) : '.'}${why}`,
  }
}

/** How many of those who came back are still here. */
function still(back: number, here: number, window: number) {
  const lately = `in the last ${window} days.`
  if (back === 1) return `, who ${here ? 'came' : 'did not come'} ${lately}`
  const many = here === back ? 'all' : here ? count(here) : 'none'
  return `, and ${many} of them came ${lately}`
}

/** These people as a thread: on how many days they came, then when they did not. */
export function stitchesOf(
  { stage, isGone, day }: CrowdChoice,
  stages: CrowdStage[],
  dates: string[],
  window: number
): Stitch[] {
  const cameOn = (days: number): Stitch => (days === 2 ? { returned: true } : { days })
  const least = stages[stage].days
  // When nobody went further on the last day, nobody had before.
  const next = stages.slice(stage + 1).some(({ total }) => sizeOf(total))
    ? stages[stage + 1].days
    : null
  return [
    ...(least > 1 ? [cameOn(least)] : []),
    ...(next ? [{ ...cameOn(next), not: true } as Stitch] : []),
    ...(isGone ? [{ from: dates[day - window + 1], to: dates[day], not: true }] : []),
  ]
}
