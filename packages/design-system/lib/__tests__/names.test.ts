import { describe, expect, it } from "vitest";
import { linesOf, partsOf } from "../names";

describe("names that go to the line", () => {
  it.each([
    ["CheckoutStarted", ["Checkout", "Started"]],
    ["checkout_started", ["checkout_", "started"]],
    ["/docs/install", ["/", "docs/", "install"]],
    ["Opened checkout", ["Opened checkout"]],
  ])("can go there inside %s", (name, parts) => {
    expect(partsOf(name)).toEqual(parts);
  });

  it.each([
    [[50], 100, 1],
    [[50, 40], 100, 1],
    [[50, 48], 100, 2], // there is a space between them
    [[50, 48, 60, 30], 100, 3],
    [[150, 20], 100, 2], // a word is not cut
  ])("takes lines for its words: %j in %i", (words, wide, lines) => {
    expect(linesOf(words, wide)).toBe(lines);
  });
});
