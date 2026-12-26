import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Point } from "../../../lib/geometry";
import type { Open } from "../Axes";
import { Curve } from "../Curve";

const FOUR: Point[] = [
  [0, 50],
  [10, 40],
  [20, 30],
  [30, 60],
];
/** From where to where each line goes. */
const lines = (open?: Open) => {
  const { container } = render(
    <svg>
      <Curve points={FOUR} base={100} open={open} />
    </svg>,
  );
  const [solid, ...dashed] = [
    ...container.querySelectorAll("path:not([opacity])"),
  ].map((path) => {
    const at = path.getAttribute("d")!.match(/[\d.]+/g)!;
    return [at[0], at[at.length - 2]].join(" to ");
  });
  return { solid, dashed };
};

describe("Curve", () => {
  it.each<[string, Open | undefined, string, string[]]>([
    ["joins every period", undefined, "0 to 30", []],
    [
      "comes in dashes from a first one that is not whole",
      { first: true, last: false },
      "10 to 30",
      ["0 to 10"],
    ],
    [
      "goes in dashes to a last one that is not whole",
      { first: false, last: true },
      "0 to 20",
      ["30 to 20"],
    ],
    [
      "does both",
      { first: true, last: true },
      "10 to 20",
      ["0 to 10", "30 to 20"],
    ],
  ])("%s", (_, open, solid, dashed) => {
    expect(lines(open)).toEqual({ solid, dashed });
  });
});
