/** 0.375 → "37.5%" */
export const percent = (share: number) => `${(share * 100).toFixed(1)}%`;

/** 0.4 → "40%", for the settings, which move by whole points. */
export const wholePercent = (share: number) => `${Math.round(share * 100)}%`;

/** "+3.2 pts", or "no change" when nothing would show. */
export function change(now: number, before: number): string {
  const points = ((now - before) * 100).toFixed(1);
  if (Number(points) === 0) return "no change";
  return `${Number(points) > 0 ? "+" : "−"}${points.replace("-", "")} pts`;
}

/** 1016.4 → "1,016" */
export const people = (count: number) => Math.round(count).toLocaleString("en");

/** "+12", or "no change" when nothing would show. */
export function peopleChange(now: number, before: number): string {
  const more = Math.round(now) - Math.round(before);
  if (more === 0) return "no change";
  return `${more > 0 ? "+" : "−"}${people(Math.abs(more))}`;
}

/** 16000 → "16K", where there is little room. */
export const shortPeople = (count: number) =>
  count.toLocaleString("en", { notation: "compact" });

const ROUND = [1, 1.5, 2, 3, 4, 5, 6, 8, 10];

/** 1016 → 1500: the top of an axis, whose half is easy to read too. */
export function roundUp(value: number): number {
  if (value <= 0) return 1;
  const unit = 10 ** Math.floor(Math.log10(value));
  return ROUND.find((round) => round * unit >= value)! * unit;
}
