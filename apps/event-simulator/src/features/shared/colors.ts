/** A colour of the theme, as CSS. */
export const LEFT = "hsl(var(--chart-7))";
export const LOYAL = "hsl(var(--chart-8))";
export const FRAGILE = "hsl(var(--chart-3))";
export const GONE = "hsl(var(--border))";

/** From loyal to fragile. Most users are near 0, so the scale opens there. */
export function loyaltyColor(leaving: number): string {
  const fragile = Math.round(Math.min(1, Math.sqrt(leaving) * 1.35) * 100);
  return `color-mix(in oklab, ${FRAGILE} ${fragile}%, ${LOYAL})`;
}
