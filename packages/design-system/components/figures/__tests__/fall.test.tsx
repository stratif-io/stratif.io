import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { withBox } from "../../../test/box";
import { percent } from "../../../lib/format";
import { Fall, type FallProps } from "../Fall";

const PAID: FallProps = {
  label: "Paid, week after week",
  line: {
    points: [0.9, 0.95, 0.4, 0.45],
    end: { value: 0.42, text: "42%" },
  },
  others: {
    points: [0.9, 0.9, 0.9, 0.9],
    end: { value: 0.9, text: "90% elsewhere" },
  },
  since: { at: 2, day: "Nov 16" },
  format: percent,
};
const show = (more: Partial<FallProps> = {}) =>
  render(<Fall {...PAID} {...more} />);
const heightOf = (text: string) =>
  Number(screen.getByText(text).getAttribute("y"));
/** Where a line starts, from left to right. */
const startOf = (selector: string) =>
  Number(
    document
      .querySelector(selector)!
      .getAttribute("d")!
      .match(/^M([\d.]+)/)![1],
  );

describe("Fall", () => {
  withBox(500, 150);

  it("says what falls, since when, and how high the others are", () => {
    show();
    expect(
      screen.getByRole("img", { name: "Paid, week after week" }),
    ).toHaveTextContent("100%Nov 1690% elsewhere42%");
    expect(heightOf("42%")).toBeGreaterThan(heightOf("90% elsewhere"));
  });

  it("is red from the day it starts, which is between two weeks", () => {
    show();
    const red = Number(document.querySelector("rect")!.getAttribute("x"));
    const day = Number(screen.getByText("Nov 16").getAttribute("x"));
    expect(red).toBe(day);
    // The four weeks go from 0 to 396.
    expect(red).toBeCloseTo((396 * 1.5) / 3, 0);
  });

  it("starts late when there was nothing before", () => {
    show({ line: { ...PAID.line, points: [null, null, 0.4, 0.45] } });
    expect(startOf("path[clip-path]")).toBeCloseTo((396 * 2) / 3, 0);
    expect(startOf("path[data-others]")).toBe(0);
  });

  it.each([
    { points: [0.9, 0.95, 0.92, null], at: 3 },
    { points: [null, null, null, 0.4], at: 3 },
  ])("is a red dot when it has just started: $points", ({ points, at }) => {
    show({
      line: { ...PAID.line, points },
      since: { at, day: "Nov 29" },
    });
    const dot = document.querySelector("circle")!;
    expect(dot).toHaveClass("fill-hot");
    // At the end of the figure, where the last word is.
    expect(Number(dot.getAttribute("cx"))).toBeCloseTo(396, 0);
    expect(Number(dot.getAttribute("cy"))).toBeCloseTo(heightOf("42%") - 4, 0);
  });

  it("has no dot when its line says it", () => {
    show();
    expect(document.querySelector("circle")).toBeNull();
  });

  it("keeps apart the ends that are close to each other", () => {
    show({ line: { ...PAID.line, end: { value: 0.88, text: "88%" } } });
    expect(heightOf("88%") - heightOf("90% elsewhere")).toBeGreaterThan(14);
  });

  it("can fall alone, under a round number", () => {
    show({
      line: { points: [24, 22, 9, 2], end: { value: 2, text: "2" } },
      others: undefined,
      format: (value) => `${value} people a week`,
    });
    // 20 would be under the line: its words would be on it.
    expect(screen.getByText("25 people a week")).toBeInTheDocument();
    expect(document.querySelector("path[data-others]")).toBeNull();
  });
});
