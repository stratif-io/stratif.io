import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { withBox } from "../../../test/box";
import { count } from "../../../lib/format";
import { Compare } from "../Compare";

const figure = (more: Partial<React.ComponentProps<typeof Compare>> = {}) =>
  render(
    <Compare
      name="People per week"
      now={[1200, 1500]}
      before={[800, 900]}
      labels={["week of Dec 7", "week of Dec 14"]}
      ticks={["Dec 7", "Dec 14"]}
      format={count}
      {...more}
    />,
  );

describe("Compare", () => {
  withBox(900, 300);

  it("reads one period, and the same moment of the period before", async () => {
    figure();
    await userEvent.tab();
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByRole("status")).toHaveTextContent(
      "1,200 week of Dec 7800 the period before",
    );
  });

  it("does not invent a period before", async () => {
    figure({ before: undefined });
    await userEvent.tab();
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByRole("status")).toHaveTextContent("1,200 week of Dec 7");
  });

  it("starts the period before later when it is shorter", async () => {
    const { container } = figure({ before: [null, 900] });
    await userEvent.tab();
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByRole("status")).toHaveTextContent(
      /^1,200 week of Dec 7$/,
    );
    expect(container.innerHTML).not.toMatch(/NaN|null/);
  });

  it("does not take today for a fall", () => {
    figure({
      now: [1200, 1500, 300],
      labels: ["Dec 21", "Dec 22", "Dec 23"],
      ticks: ["Dec 21", "Dec 22", "Dec 23"],
      open: { first: false, last: true, isNow: true },
    });
    expect(screen.getByText("not over yet")).toBeInTheDocument();
  });

  it("says it above the curve, however high it goes", () => {
    figure({
      now: [1200, 3000, 3000],
      labels: ["Dec 21", "Dec 22", "Dec 23"],
      ticks: ["Dec 21", "Dec 22", "Dec 23"],
      open: { first: false, last: true, isNow: true },
    });
    const heightOf = (words: string) =>
      Number(screen.getByText(words).getAttribute("y"));
    expect(heightOf("not over yet")).toBeLessThan(heightOf("3,000"));
  });

  it("does not say it of an old week that the period cuts", () => {
    figure({
      now: [1200, 1500, 300],
      labels: ["Dec 7", "Dec 14", "Dec 21"],
      ticks: ["Dec 7", "Dec 14", "Dec 21"],
      open: { first: false, last: true, isNow: false },
    });
    expect(screen.queryByText("not over yet")).not.toBeInTheDocument();
  });

  it("names both lines at their ends", () => {
    figure({ names: ["this period", "the 2 weeks before"] });
    expect(
      ["this period", "the 2 weeks before"].map((name) =>
        screen.getByText(name),
      ),
    ).toHaveLength(2);
  });
});

describe("Compare on a phone", () => {
  withBox(358, 230);

  it("only writes the highest number", () => {
    figure();
    expect(
      [...document.querySelectorAll("svg text")].map((t) => t.textContent),
    ).toEqual(["1,500", "Dec 7", "Dec 14"]);
  });

  it("names both lines under the figure", () => {
    figure({ names: ["this period", "the 2 weeks before"] });
    expect(
      screen.getAllByRole("listitem").map((item) => item.textContent),
    ).toEqual(["this period", "the 2 weeks before"]);
  });

  it("names only the line that is there", () => {
    figure({ before: undefined, names: ["this period", "the 2 weeks before"] });
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });
});

describe("Compare, on a phone", () => {
  withBox(358, 300);
  const YEAR = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
  const months = [2025, 2026].flatMap((y) => YEAR.map((m) => `${m} ${y}`));
  const twoYears = {
    now: months.map((_, i) => 1000 + i * 1000),
    before: undefined,
    labels: months,
    ticks: months,
    open: { first: true, last: false },
  };

  it("leaves a label and a half between the first date, at the edge, and the next one", () => {
    const { container } = figure(twoYears);
    const dates = [...container.querySelectorAll("text")].filter((text) =>
      months.includes(text.textContent ?? ""),
    );
    const [first, second] = dates.map((date) => Number(date.getAttribute("x")));
    expect(second - first).toBeGreaterThan(1.5 * 54);
  });

  it("writes the numbers of the side over a period that is not whole", () => {
    const { container } = figure(twoYears);
    const veil = container.querySelector("rect")!;
    const number = screen.getByText("30,000");
    expect(veil.compareDocumentPosition(number)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });
});
