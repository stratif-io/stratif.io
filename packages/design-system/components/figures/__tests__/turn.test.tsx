import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { withBox } from "../../../test/box";
import { percent } from "../../../lib/format";
import { Turn, type TurnProps } from "../Turn";

const PAID: TurnProps = {
  label: "Paid, week after week",
  line: { points: [0.9, 0.95, 0.4, 0.45], name: "Android" },
  others: { points: [0.9, 0.9, 0.9, 0.9], name: "elsewhere" },
  since: { at: 2, day: "Nov 16" },
  format: percent,
};
const show = (more: Partial<TurnProps> = {}) =>
  render(<Turn {...PAID} {...more} />);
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

describe("Turn", () => {
  withBox(500, 150);

  it("says since when, and has the name of each line at its end", () => {
    show();
    expect(
      screen.getByRole("img", { name: "Paid, week after week" }),
    ).toHaveTextContent("100%Nov 16elsewhereAndroid");
    // From 100% at the top to nothing at the bottom, there are 112 pixels.
    expect(heightOf("Android") - heightOf("elsewhere")).toBeCloseTo(
      112 * (0.9 - 0.45),
    );
  });

  it("has a name where the last point is, when the last week has none", () => {
    show({ line: { ...PAID.line, points: [0.9, 0.95, 0.4, null] } });
    expect(heightOf("Android") - heightOf("elsewhere")).toBeCloseTo(112 / 2);
  });

  it("is red from the day it turns, which is between two weeks", () => {
    show();
    const red = Number(document.querySelector("rect")!.getAttribute("x"));
    const day = Number(screen.getByText("Nov 16").getAttribute("x"));
    expect(red).toBe(day);
    // The four weeks go from 0 to 425.
    expect(red).toBeCloseTo((425 * 1.5) / 3, 0);
  });

  it("has no red when it is good news", () => {
    show({ better: true });
    expect(document.querySelector("path[clip-path]")).toHaveClass(
      "stroke-data",
    );
    expect(screen.getByText("Android")).toHaveClass("fill-data");
    expect(document.querySelector("[class*=hot]")).toBeNull();
  });

  it("nor its dot, when it has just turned", () => {
    show({
      better: true,
      line: { ...PAID.line, points: [null, null, null, 0.4] },
      since: { at: 3, day: "Nov 29" },
    });
    expect(document.querySelector("circle")).toHaveClass("fill-data");
    expect(document.querySelector("[class*=hot]")).toBeNull();
  });

  it("starts late when there was nothing before", () => {
    show({ line: { ...PAID.line, points: [null, null, 0.4, 0.45] } });
    expect(startOf("path[clip-path]")).toBeCloseTo((425 * 2) / 3, 0);
    expect(startOf("path[data-others]")).toBe(0);
  });

  it("is a red dot when it has just started", () => {
    show({
      line: { ...PAID.line, points: [null, null, null, 0.4] },
      since: { at: 3, day: "Nov 29" },
    });
    const dot = document.querySelector("circle")!;
    expect(dot).toHaveClass("fill-hot");
    // At the end of the figure, where the last word is.
    expect(Number(dot.getAttribute("cx"))).toBeCloseTo(425, 0);
    expect(Number(dot.getAttribute("cy"))).toBeCloseTo(
      heightOf("Android") - 4,
      0,
    );
  });

  it("has no dot when its line says it", () => {
    show();
    expect(document.querySelector("circle")).toBeNull();
  });

  it("keeps apart the names that are close to each other", () => {
    show({ line: { ...PAID.line, points: [0.9, 0.95, 0.4, 0.88] } });
    expect(heightOf("Android") - heightOf("elsewhere")).toBeGreaterThan(14);
  });

  it("can fall alone, under a round number", () => {
    show({
      line: { points: [24, 22, 9, 2] },
      others: undefined,
      format: (value) => `${value} people a week`,
    });
    // 20 would be under the line: its words would be on it.
    expect(screen.getByText("25 people a week")).toBeInTheDocument();
    expect(document.querySelector("path[data-others]")).toBeNull();
    // Without a name, it takes the whole width.
    expect(startOf("path[clip-path]")).toBe(0);
    expect(
      Number(document.querySelector("rect")!.getAttribute("x")),
    ).toBeCloseTo((490 * 1.5) / 3, 0);
  });
});
