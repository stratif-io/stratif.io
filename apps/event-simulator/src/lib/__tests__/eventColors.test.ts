import { describe, expect, it } from "vitest";
import {
  EVENT_COLORS,
  colorEvents,
  eventPaint,
  nextEventColor,
} from "../eventColors";

describe("nextEventColor", () => {
  it("is the first tone that no event has yet", () => {
    const events = [{ color: EVENT_COLORS[0] }, { color: EVENT_COLORS[2] }];
    expect(nextEventColor(events)).toBe(EVENT_COLORS[1]);
  });

  it("is the lightest tone once all are taken", () => {
    const events = EVENT_COLORS.map((color) => ({ color }));
    expect(nextEventColor(events)).toBe(EVENT_COLORS[7]);
  });
});

describe("colorEvents", () => {
  it("gives the tones in order and keeps a colour that came with the file", () => {
    const events = [
      { name: "a" },
      { name: "b", color: "#f59e0b" },
      { name: "c" },
    ];
    expect(colorEvents(events)).toEqual([
      { name: "a", color: EVENT_COLORS[0] },
      { name: "b", color: "#f59e0b" },
      { name: "c", color: EVENT_COLORS[1] },
    ]);
  });
});

describe("eventPaint", () => {
  it("follows the theme when the colour is one of the tones", () => {
    expect(eventPaint("#046E64")).toEqual({
      fill: "hsl(var(--tone-4))",
      ink: "hsl(var(--on-tone-4))",
    });
  });

  it("paints an event without a colour in the tone of the data", () => {
    expect(eventPaint(null)).toEqual(eventPaint(EVENT_COLORS[4]));
  });

  it.each([
    ["#f59e0b", "#0a0b0d"],
    ["#1d4ed8", "#ffffff"],
    ["#ff0", "#0a0b0d"],
    ["rebeccapurple", "#ffffff"],
  ])("keeps %s as it is, under an ink that can be read", (color, ink) => {
    expect(eventPaint(color)).toEqual({ fill: color, ink });
  });
});
