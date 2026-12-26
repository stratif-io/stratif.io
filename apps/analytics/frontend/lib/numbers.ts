/** What a few numbers make together. */

export const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)

export const mean = (values: number[]) => sum(values) / Math.max(1, values.length)

export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = sorted.length >> 1
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}
