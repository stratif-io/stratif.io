import {
  tone,
  type Paint,
  type Tone,
} from "@stratif-io/design-system/lib/tones";
import type { MarkovEvent } from "@/types/simulation";

/** The eight tones of the data, as a scenario keeps them in its file. */
export const EVENT_COLORS = [
  "#01302b",
  "#01443d",
  "#005950",
  "#046e64",
  "#03857a",
  "#14a092",
  "#31b5a6",
  "#48cabb",
];

const LIGHTEST = EVENT_COLORS[EVENT_COLORS.length - 1];

/** The first tone that no event has yet, the lightest once all are taken. */
export function nextEventColor(events: Pick<MarkovEvent, "color">[]): string {
  const taken = new Set(events.map((event) => event.color));
  return EVENT_COLORS.find((color) => !taken.has(color)) ?? LIGHTEST;
}

/** Gives a tone to every event that came without a colour. */
export function colorEvents(events: MarkovEvent[]): MarkovEvent[] {
  return events.reduce<MarkovEvent[]>((done, event) => {
    const color = event.color || nextEventColor([...done, ...events]);
    return [...done, { ...event, color }];
  }, []);
}

/** What to paint: a tone follows the theme, any other colour stays as it is. */
export function eventPaint(color?: string | null): Paint {
  if (!color) return tone(5);
  const rank = EVENT_COLORS.indexOf(color.toLowerCase());
  return rank < 0
    ? { fill: color, ink: inkOn(color) }
    : tone((rank + 1) as Tone);
}

/** Dark or white, whichever reads better. White on a colour that is not in hex. */
function inkOn(color: string): string {
  const digits = color.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)?.[1];
  if (!digits) return "#ffffff";
  const size = digits.length / 3;
  const [r, g, b] = [0, 1, 2].map((i) => {
    const pair = digits.slice(i * size, (i + 1) * size).padStart(2, digits[i]);
    const value = parseInt(pair, 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.187 ? "#0a0b0d" : "#ffffff";
}
