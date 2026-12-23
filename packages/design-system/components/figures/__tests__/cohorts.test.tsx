import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { withBox } from "../../../test/box";
import { Cohorts, MiniCohorts } from "../Cohorts";
import { Curves } from "../Curves";

const ROWS = [
  { label: "Oct 26", size: 200, shares: [0.31, 0.2, 0.125] },
  { label: "Nov 2", size: 1240, shares: [0.45, 0.4, null] },
];
const cells = () =>
  screen
    .getAllByRole("row")
    .slice(1)
    .map((row) => within(row).getAllByRole("cell"));

describe("Cohorts", () => {
  withBox(1000, 500);

  it("shows the share of people who came back in each unit", () => {
    render(<Cohorts rows={ROWS} unit="week" turn={1} />);
    expect(cells().map((row) => row.map((cell) => cell.textContent))).toEqual([
      ["200", "31", "20", "13"],
      ["1,240", "45", "40", ""],
    ]);
  });

  it("says how many people are behind a share", () => {
    render(<Cohorts rows={ROWS} unit="week" turn={1} />);
    expect(cells()[0][1]).toHaveAttribute("title", "62 of 200");
  });

  it("numbers the units", () => {
    render(<Cohorts rows={ROWS} unit="month" turn={-1} />);
    expect(
      screen.getAllByRole("columnheader").map((head) => head.textContent),
    ).toEqual(["Arrived the month of", "People", "Month 1", "2", "3"]);
  });

  it("marks the one where things change", () => {
    render(<Cohorts rows={ROWS} unit="week" turn={1} />);
    expect(screen.getByRole("rowheader", { name: "Nov 2" })).toHaveAttribute(
      "data-turn",
      "true",
    );
  });
});

describe("MiniCohorts", () => {
  it("is one picture", () => {
    render(<MiniCohorts rows={ROWS} unit="week" turn={1} />);
    expect(
      screen.getByRole("img", { name: "Who came back, week after week" }),
    ).toBeInTheDocument();
  });

  const numbers = (units: number) => {
    const shares = Array.from({ length: units }, () => 0.5);
    const { container } = render(
      <MiniCohorts
        rows={[{ label: "Oct 26", size: 2, shares }]}
        unit="week"
        turn={-1}
      />,
    );
    return [...container.querySelectorAll("thead th")]
      .map((th) => th.textContent)
      .join("|");
  };

  it("numbers one unit in four, without touching the first one", () => {
    expect([numbers(5), numbers(9)]).toEqual([
      "|Week 1|||4|",
      "|Week 1|||||||8|",
    ]);
  });
});

describe("Curves", () => {
  withBox(330, 290);

  it("names each curve at its end", () => {
    render(
      <Curves
        unit="week"
        sets={[
          { name: "before", kind: "before", shares: [0.3, 0.2] },
          { name: "since Nov 2", kind: "since", shares: [0.45, 0.4] },
        ]}
      />,
    );
    expect(
      ["before", "since Nov 2", "Week 1", "Week 2"].map(
        (text) => screen.getByText(text).tagName,
      ),
    ).toEqual(["text", "text", "text", "text"]);
  });

  it("writes a number under its line when a curve ends just above it", () => {
    render(
      <Curves
        unit="week"
        sets={[{ name: "before", kind: "before", shares: [0.45, 0.22] }]}
      />,
    );
    const toItsLine = (text: string) => {
      const number = screen.getByText(text);
      const line = number.previousElementSibling!.getAttribute("d")!;
      return (
        Number(number.getAttribute("y")) - Number(line.match(/M0 (\S+)h/)![1])
      );
    };
    expect([toItsLine("20%"), toItsLine("40%")].map(Math.round)).toEqual([
      15, -5,
    ]);
  });
});
