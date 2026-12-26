import { bestUnit } from '@/lib/period'
import type { Granularity } from '@/types'

export type Unit = Exclude<Granularity, 'hour'>

/** For how many days: enough rows to compare them, few enough to read them. */
const UNITS: [Unit, least: number, most: number][] = [
  ['day', 1, 31],
  ['week', 14, 371],
  ['month', 56, Infinity],
  ['quarter', 270, Infinity],
  ['year', 731, Infinity],
]

/** The units that people can be followed by, when they arrived over so many days. */
export const cohortUnits = (days: number | null): Unit[] =>
  UNITS.filter(([, least, most]) =>
    days === null ? most === Infinity || least > 7 : least <= days && days <= most
  ).map(([unit]) => unit)

/** A month or more. The tools that change the identity of people do it each month. */
export const isLong = (unit: Unit) => unit !== 'day' && unit !== 'week'

/** The unit of the other pages if it is one of them, or the best one. */
export function cohortUnit(wanted: Granularity, days: number | null): Unit {
  const units = cohortUnits(days)
  const find = (unit: Granularity) => units.find((one) => one === unit)
  return find(wanted) ?? find(bestUnit(days)) ?? units[0]
}
