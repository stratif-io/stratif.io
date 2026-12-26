import { describe, expect, it } from "vitest";
import { colourAt, heat, tone, toneAt } from "../tones";

describe("toneAt", () => {
  it("goes from the deepest tone to the lightest", () => {
    const tones = [0, 1, 2, 3, 4, 5, 6, 7].map((rank) => toneAt(rank, 8));
    expect(tones).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it("spreads a few values over the whole range", () => {
    expect([0, 1, 2].map((rank) => toneAt(rank, 3))).toEqual([1, 5, 8]);
  });

  it("gives the last tone to every value after the eighth", () => {
    expect([6, 7, 8, 40].map((rank) => toneAt(rank, 41))).toEqual([7, 8, 8, 8]);
  });
});

describe("tone", () => {
  it("names the colour and the ink that can be read on it", () => {
    expect(tone(3)).toEqual({
      fill: "hsl(var(--tone-3))",
      ink: "hsl(var(--on-tone-3))",
    });
  });
});

describe("colourAt", () => {
  it("gives a colour to each of the three most common values", () => {
    expect([0, 1, 2].map(colourAt)).toEqual([
      "hsl(var(--value-1))",
      "hsl(var(--value-2))",
      "hsl(var(--value-3))",
    ]);
  });

  it("gives the same grey to all the others, known or not", () => {
    const grey = "hsl(var(--value-other))";
    expect([3, 40, -1].map(colourAt)).toEqual([grey, grey, grey]);
  });
});

describe("heat", () => {
  it("mixes the two nearest steps", () => {
    expect(heat(0.5)).toEqual({
      fill: "color-mix(in oklab, hsl(var(--heat-4)) 50%, hsl(var(--heat-3)))",
      ink: "hsl(var(--on-heat-4))",
    });
  });

  it("stays inside the scale", () => {
    expect([heat(-1), heat(2)]).toEqual([heat(0), heat(1)]);
  });
});
