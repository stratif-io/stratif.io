import { tone } from "@stratif-io/design-system/lib/tones";
import type { MetricKey } from "@/features/preview/formulaRegistry";

type Step =
  "mau" | "growth" | "seasonality" | "anomalies" | "jitter" | "virality";

/**
 * One metric, one colour: on its card, as a line, in a formula, above a column.
 * The tones 3 to 6 are the ones a thin line can wear in both themes.
 */
export const LINE_COLOR: Record<MetricKey | Step, string> = {
  newUsers: tone(6).fill,
  totalUsers: tone(4).fill,
  activeUsers: tone(3).fill,
  churnedUsers: "hsl(var(--hot-ink))",
  reactivatedUsers: tone(4).fill,
  stickiness: tone(5).fill,
  events: tone(5).fill,
  mau: tone(6).fill,
  // From the curve one asks for to the one that comes out
  growth: "hsl(var(--faint))",
  seasonality: tone(6).fill,
  anomalies: tone(5).fill,
  jitter: tone(4).fill,
  virality: tone(3).fill,
};
