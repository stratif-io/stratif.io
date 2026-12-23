import { describe, expect, it } from "vitest";
import { ACTIVE, AWAY, GONE, type People } from "../people";
import { findWhales, personaOf, readLives } from "../personas";

/** One person per line: `x` they come, `.` they do not, `-` they have left. */
function draw(...lines: string[]): People {
  const days = lines[0].length;
  const what = { x: ACTIVE, ".": AWAY, "-": GONE, " ": 0 };
  return {
    size: lines.length,
    weight: 1,
    days,
    seeds: new Float64Array(lines.length),
    joined: Uint16Array.from(lines, (line) => line.search(/\S/)),
    gone: Uint16Array.from(lines, (line) =>
      line.includes("-") ? line.indexOf("-") : days,
    ),
    status: Uint8Array.from(
      lines.flatMap((line) =>
        [...line].map((c) => what[c as keyof typeof what]),
      ),
    ),
  };
}
const last = (line: string, whaleFrom?: number) => {
  const people = draw(line);
  const from = whaleFrom === undefined ? null : Uint16Array.of(whaleFrom);
  return personaOf(people, readLives(people), from, 0, people.days - 1);
};

it("counts active days, and days since the last one", () => {
  const lives = readLives(draw(" x.x--"));
  expect([...lives.active]).toEqual([0, 1, 1, 2, 2, 2]);
  expect([...lives.since]).toEqual([0, 0, 1, 0, 1, 2]);
});

describe("a persona", () => {
  it.each([
    ["new", "x.x"],
    ["regular", "x..x..x..x..x"],
    ["addict", "x".repeat(20)],
    ["asleep", "xxx" + ".".repeat(7)],
    ["passer-by", "x" + ".".repeat(30)],
    ["churned", "xx" + ".".repeat(30)],
  ])("is %s", (persona, line) => {
    expect(last(line)).toBe(persona);
  });

  it("does not know who left for good before the data shows it", () => {
    expect(last("xxx" + "-".repeat(7))).toBe("asleep");
  });

  it("stays a whale until it is lost", () => {
    const line = "x".repeat(20);
    expect(last(line, 5)).toBe("whale");
    expect(last(line, 25)).toBe("addict");
    expect(last(line + ".".repeat(30), 5)).toBe("churned");
  });
});

it("finds the whales, and what they weigh", () => {
  // The day of each purchase, for a hundred people: three buy a lot.
  const big = [1, 1, 2, 3];
  const all = Array.from({ length: 100 }, (_, i) => (i < 3 ? big : [2]));
  const whales = findWhales(all, 5);
  expect(whales.least).toBe(4);
  expect([...whales.from.slice(0, 4)]).toEqual([3, 3, 3, 5]);
  expect(whales.share[2]).toBe(0);
  expect(whales.share[4]).toBeCloseTo(12 / 109);
});
