import { describe, expect, it } from "vitest";
import { LOGOS } from "../icon-files";
import { colourAt, colourOf, distinct, heat, tone, toneAt } from "../tones";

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

describe("colourOf", () => {
  it("is the one of the logo", () => {
    expect(colourOf("logos/chrome")).toBe("hsl(var(--brand-blue))");
  });

  it("keeps red for the one thing to look at", () => {
    expect(colourOf("logos/youtube")).toBe(colourAt(-1));
  });

  it("knows every logo", () => {
    expect(LOGOS.filter((logo) => !colourOf(`logos/${logo}`))).toEqual([]);
  });

  it("has nothing for a flag: too many are blue or red", () => {
    expect([colourOf("flags/fr"), colourOf()]).toEqual([undefined, undefined]);
  });
});

describe("distinct", () => {
  const share = (fill: string) => Number(/(\d+)%/.exec(fill)?.[1] ?? 100) / 100;

  it("keeps the colours that are alone", () => {
    expect(distinct(["red", "green"])).toEqual(["red", "green"]);
  });

  it("makes a colour lighter each time it comes back", () => {
    const [ink, green, second, third] = distinct([
      "ink",
      "green",
      "ink",
      "ink",
    ]);
    expect([ink, green]).toEqual(["ink", "green"]);
    expect(second).toBe("color-mix(in oklab, ink 60%, hsl(var(--background)))");
    expect(share(third)).toBeLessThan(share(second));
  });

  it("never makes it so light that nobody sees it", () => {
    const shares = distinct(Array<string>(6).fill("grey")).map(share);
    expect(new Set(shares).size).toBe(6);
    expect(Math.min(...shares)).toBeGreaterThanOrEqual(0.29);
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
