/** Numbers as people read them. */

export const count = (value: number) =>
  Math.round(value).toLocaleString("en-US");

/** A share. It is 100% only when nothing is missing, and 0% when there is nothing. */
export function percent(share: number, decimals = 0) {
  const least = 10 ** -decimals;
  const value = 100 * share;
  if (value > 0 && value < least / 2) return `under ${least}%`;
  if (value < 100 && value >= 100 - least / 2) return `over ${100 - least}%`;
  return `${value.toFixed(decimals)}%`;
}
