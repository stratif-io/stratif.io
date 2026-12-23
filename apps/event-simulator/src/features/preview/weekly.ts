const ONE_YEAR = 366;

/** Beyond a year a day is thinner than a pixel: the rhythm of the week fills the chart with ink. */
export const isLong = (days: number) => days > ONE_YEAR;

/** The mean of the seven days around each day; at both ends, of the seven nearest. */
export function weeklyMean(values: (number | null)[]): (number | null)[] {
  return values.map((_, day) => {
    const start = Math.max(0, Math.min(day - 3, values.length - 7));
    const week = values
      .slice(start, start + 7)
      .filter((value): value is number => value !== null);
    return week.length
      ? week.reduce((sum, value) => sum + value, 0) / week.length
      : null;
  });
}
