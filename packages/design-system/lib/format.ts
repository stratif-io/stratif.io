/** Numbers as people read them. */

export const count = (value: number) =>
  Math.round(value).toLocaleString("en-US");

const SHORT = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});
/** "890K", "6.5M": where there is no room for the whole number. */
export const short = (value: number) => SHORT.format(value);

/** An average of nothing is not zero. */
export const NO_NUMBER = "no number";

/** "1 person", "2,014 people". */
export const inPeople = (number: number) =>
  number === 1 ? "1 person" : `${count(number)} people`;

/** How many on an average day: "41", "2.4". Under ten, one decimal says more. */
export function average(value: number) {
  if (value >= 9.95) return count(value);
  if (value > 0 && value < 0.05) return "under 0.1";
  return value.toFixed(1).replace(".0", "");
}

/** A share. It is 100% only when nothing is missing, and 0% when there is nothing. */
export function percent(share: number, decimals = 0) {
  const least = 10 ** -decimals;
  const value = 100 * share;
  if (value > 0 && value < least / 2) return `under ${least}%`;
  if (value < 100 && value >= 100 - least / 2) return `over ${100 - least}%`;
  return `${value.toFixed(decimals)}%`;
}
