import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { withBox } from "../../../test/box";
import { hold } from "../../../test/hold";
import { withMotion } from "../../../test/motion";
import { count } from "../../../lib/format";
import { Compare } from "../Compare";

const THREE_DAYS = {
  before: undefined,
  labels: ["Dec 21", "Dec 22", "Dec 23"],
  ticks: ["Dec 21", "Dec 22", "Dec 23"],
};
const written = () =>
  [...document.querySelectorAll("svg text")].map((text) => text.textContent);

const drawn = (more: Partial<React.ComponentProps<typeof Compare>> = {}) => (
  <Compare
    name="People per week"
    now={[1200, 1500]}
    before={[800, 900]}
    labels={["week of Dec 7", "week of Dec 14"]}
    ticks={["Dec 7", "Dec 14"]}
    format={count}
    {...more}
  />
);
const figure = (more?: Partial<React.ComponentProps<typeof Compare>>) =>
  render(drawn(more));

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

  describe("whose people can be followed", () => {
    const drawing = () => document.querySelector("svg")!;

    it("takes the period under the pointer, and says so", () => {
      const onSelect = vi.fn();
      figure({ onSelect });
      fireEvent.pointerMove(drawing(), { clientX: 700 });
      expect(screen.getByRole("status")).toHaveTextContent(
        /click to follow the people behind$/,
      );
      fireEvent.click(drawing(), { clientX: 700 });
      expect(onSelect.mock.calls).toEqual([[1]]);
    });

    it("takes the period that is read with the keyboard", async () => {
      const onSelect = vi.fn();
      figure({ onSelect });
      await userEvent.tab();
      await userEvent.keyboard("{Enter}{ArrowRight}{Enter}");
      expect(onSelect.mock.calls).toEqual([[0]]);
    });

    it("has nobody to follow where nothing happened", () => {
      const onSelect = vi.fn();
      figure({ onSelect, now: [1200, 0] });
      fireEvent.click(drawing(), { clientX: 700 });
      expect(onSelect).not.toHaveBeenCalled();
    });
  });

  describe("with periods to look at closer", () => {
    const WEEKS = ["Nov 2", "Nov 9", "Nov 16", "Nov 23"];
    const weeks = () => {
      const takes = { onStretch: vi.fn(), onSelect: vi.fn() };
      figure({
        ...{ now: [30, 40, 50, 60], before: undefined, ticks: WEEKS },
        labels: WEEKS.map((week) => `week of ${week}`),
        ...takes,
      });
      return takes;
    };
    const [SECOND, LAST] = [331, 890]; // pixels
    const drawing = () => document.querySelector("svg")!;

    it("takes those that the pointer goes over", () => {
      const { onStretch, onSelect } = weeks();
      const release = hold(drawing(), LAST, SECOND);
      expect(screen.getByRole("status")).toHaveTextContent(
        /^week of Nov 9 to week of Nov 23release to zoom in$/,
      );
      release();
      expect(onStretch.mock.calls).toEqual([[1, 3]]);
      expect(onSelect).not.toHaveBeenCalled();
    });

    it("shows them behind the curve, inside the figure", () => {
      weeks();
      hold(drawing(), SECOND, LAST);
      const { x, width } = document.querySelector("[data-held]")!
        .attributes as unknown as Record<string, Attr>;
      expect([x, width].map(({ value }) => Math.round(Number(value)))).toEqual([
        192, 698,
      ]);
    });

    it("says that they can be held, and a click is still one", () => {
      const { onSelect } = weeks();
      fireEvent.pointerMove(drawing(), { clientX: SECOND });
      expect(screen.getByRole("status")).toHaveTextContent(/drag to zoom in$/);
      hold(drawing(), SECOND, SECOND + 5)();
      expect(onSelect.mock.calls).toEqual([[1]]);
    });
  });

  describe("with a stretch to look at", () => {
    const stretch = () =>
      document.querySelector<SVGGElement>("[data-lit]")?.dataset.lit;

    it("lights it, from the middle before to the middle after", () => {
      const { rerender } = figure({ now: [5, 9, 7], before: undefined });
      expect(stretch()).toBeUndefined();
      rerender(drawn({ now: [5, 9, 7], before: undefined, lit: [1, 1] }));
      expect(stretch()).toBe("1-1");
      const { x, width } = document.querySelector("clipPath rect")!
        .attributes as unknown as Record<string, Attr>;
      // Three points on 838 pixels, after the numbers: the second one is in the middle.
      expect([Number(x.value), Number(width.value)]).toEqual([261.5, 419]);
    });

    it("only lights the dashes when it is about them", () => {
      const cut = {
        now: [5, 9, 7],
        before: undefined,
        open: { first: true, last: true },
      };
      const surfaces = () =>
        document
          .querySelector("[data-lit] > path")!
          .getAttribute("d")!
          .match(/Z/g);
      const { rerender } = figure({ ...cut, lit: [1, 1] });
      expect(surfaces()).toHaveLength(1);
      rerender(drawn({ ...cut, lit: [0, 1] }));
      expect(surfaces()).toHaveLength(2);
    });

    it("goes out when the period that it was on is no longer there", () => {
      const { rerender } = figure({
        ...{ now: [5, 9, 7], before: undefined, lit: [2, 2] },
      });
      rerender(drawn({ now: [5], before: undefined, lit: null }));
      expect(document.querySelector("[data-lit], clipPath")).toBeNull();
    });

    it("says which period is read", async () => {
      const onRead = vi.fn();
      figure({ onRead });
      await userEvent.tab();
      await userEvent.keyboard("{ArrowRight}{ArrowRight}");
      await userEvent.tab();
      expect(onRead.mock.calls).toEqual([[0], [1], [null]]);
    });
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
    const line = container.querySelector("path.stroke-faint")!;
    expect(line.getAttribute("d")).toMatch(/^M[\d.]+ [\d.]+$/);
  });

  it("does not take today for a fall", () => {
    const { container } = figure({
      ...THREE_DAYS,
      now: [1200, 1500, 300],
      open: { first: false, last: true, isNow: true },
    });
    expect(container.querySelectorAll("[stroke-dasharray='3 4']")).toHaveLength(
      1,
    );
    expect(written().slice(-2)).toEqual(["Dec 22", "not over yet"]);
  });

  describe("over months", () => {
    const over = (months: string[]) =>
      figure({
        now: months.map((_, i) => 800 + 10 * i),
        before: undefined,
        labels: months,
        ticks: months,
        open: { first: false, last: true, isNow: true },
      });

    it("names the last whole one, beside the one that is going on", () => {
      const whole = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug"];
      over([...whole, "Sep"]);
      expect(written().slice(-9)).toEqual([...whole, "not over yet"]);
    });

    it("says the year once, then again where it changes", () => {
      const last = ["Oct 2025", "Nov 2025", "Dec 2025"];
      over([...last, ...["Jan", "Feb", "Mar", "Apr"].map((m) => `${m} 2026`)]);
      expect(written().slice(-7)).toEqual([
        ...["Oct 2025", "Nov", "Dec", "Jan 2026", "Feb", "Mar"],
        "not over yet",
      ]);
    });

    it("says it once for the weeks too", () => {
      over(["Dec 14, 2025", "Dec 21, 2025", "Jan 4, 2026", "Jan 11, 2026"]);
      expect(written().slice(-4)).toEqual([
        ...["Dec 14, 2025", "Dec 21", "Jan 4, 2026"],
        "not over yet",
      ]);
    });
  });

  it("does not date a first period that is not whole", () => {
    figure({
      ...THREE_DAYS,
      now: [300, 1500, 1200],
      open: { first: true, last: false },
    });
    expect(written()).toEqual([
      "0",
      "500",
      "1,000",
      "1,500",
      "Dec 22",
      "Dec 23",
    ]);
  });

  it("always has the date of one period alone", () => {
    figure({
      now: [1200],
      before: undefined,
      labels: ["Dec 23"],
      ticks: ["Dec 23"],
      open: { first: true, last: true, isNow: true },
    });
    expect(written().pop()).toBe("Dec 23");
  });

  it("keeps the dates of both ends inside the figure", () => {
    figure({ ...THREE_DAYS, now: [300, 1500, 1200] });
    const anchors = ["Dec 21", "Dec 22", "Dec 23"].map((date) =>
      screen.getByText(date).getAttribute("text-anchor"),
    );
    expect(anchors).toEqual(["start", "middle", "end"]);
  });

  it("does not say it of an old week that the period cuts", () => {
    figure({
      ...THREE_DAYS,
      now: [1200, 1500, 300],
      open: { first: false, last: true, isNow: false },
    });
    expect(written().slice(-2)).toEqual(["Dec 22", "Dec 23"]);
  });

  describe("where a period has no number", () => {
    const lines = () =>
      [...document.querySelectorAll("path[stroke-width='2.25']")].map((path) =>
        path.getAttribute("d")!,
      );
    const dashes = () => document.querySelectorAll("[stroke-dasharray]").length;

    it("goes straight over it, and never down to zero", () => {
      figure({ ...THREE_DAYS, now: [1500, null, 1500] });
      const heights = lines()[0]
        .match(/[\d.]+/g)!
        .filter((_, i) => i % 2);
      expect(new Set(heights).size).toBe(1);
    });

    it("says that there is none, and has nobody to follow", async () => {
      const onSelect = vi.fn();
      figure({ ...THREE_DAYS, now: [1200, null, 1500], onSelect });
      await userEvent.tab();
      await userEvent.keyboard("{ArrowRight}{ArrowRight}{Enter}");
      expect(screen.getByRole("status")).toHaveTextContent(
        /^no number Dec 22$/,
      );
      expect(document.querySelector("circle")).toBeNull();
      expect(onSelect).not.toHaveBeenCalled();
    });

    it("starts with the first number, and stops with the last one", () => {
      const open = { first: true, last: true, isNow: true };
      const now = [null, 1200, 1500, null];
      const days = ["Dec 20", ...THREE_DAYS.ticks];
      figure({ before: undefined, now, labels: days, ticks: days, open });
      const across = lines()[0]
        .match(/[\d.]+/g)!
        .filter((_, i) => i % 2 === 0);
      expect([across[0], across[across.length - 1]].map(Number)).toEqual([
        331.3, 610.7,
      ]);
      // Nothing goes to a day that has no number, not even in dashes.
      expect(dashes()).toBe(0);
    });
  });

  it("points at the one thing to look at, until people read a period", async () => {
    figure({ mark: { at: 1, text: "+25% in one week" } });
    expect(screen.getByText("+25% in one week")).toBeInTheDocument();
    await userEvent.tab();
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.queryByText("+25% in one week")).not.toBeInTheDocument();
  });

  it("has the colour of the value that it draws", async () => {
    const { container } = figure({ colour: "gold" });
    await userEvent.tab();
    await userEvent.keyboard("{ArrowRight}");
    const line = container.querySelector<SVGElement>("g.fill-none[style]")!;
    const dot = container.querySelector<SVGElement>("circle.fill-data")!;
    expect([line.style.stroke, dot.style.fill]).toEqual(["gold", "gold"]);
  });

  it("only writes the numbers of both ends when it is one of many", () => {
    figure({ bare: true });
    expect(written()).toEqual(["0", "1,500", "Dec 7", "Dec 14"]);
  });

  it("draws one period too", () => {
    const { container } = figure({
      now: [1200],
      before: undefined,
      labels: ["week of Dec 7"],
      ticks: ["Dec 7"],
    });
    expect(container.querySelectorAll("circle")).toHaveLength(1);
  });

  it("keeps what is under zero above the dates", () => {
    figure({ ...THREE_DAYS, now: [100, -100, 100] });
    const lowest = document
      .querySelector("path[d*=C]")!
      .getAttribute("d")!
      .split(/[ MCLZ]/)
      .filter((_, i) => i % 2 === 0)
      .map(Number);
    const date = Number(screen.getByText("Dec 22").getAttribute("y"));
    expect(Math.max(...lowest)).toBe(date - 21);
  });

  it("says how far under zero a number is", () => {
    figure({ ...THREE_DAYS, now: [-100, -700, -300] });
    expect(written()).toEqual(["-500", "-250", "0", ...THREE_DAYS.ticks]);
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

  it("only writes the lowest one, when all of them are under zero", () => {
    figure({ ...THREE_DAYS, now: [-100, -700, -300] });
    expect(written()[0]).toBe("-500");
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

  const flagAt = (at: number) => ({
    ...twoYears,
    now: months.map((_, i) => (i < at ? 1000 : 30_000)),
    mark: { at, text: "+2,900% in one month" },
  });

  it("leaves out the number that a flag would cross", () => {
    figure(flagAt(1));
    expect(screen.queryByText("30,000")).not.toBeInTheDocument();
  });

  it("but not one that is far from it", () => {
    figure(flagAt(20));
    expect(screen.getByText("30,000")).toBeInTheDocument();
  });
});

describe("Compare, when the numbers change", () => {
  withBox(900, 300);
  withMotion();

  it("does not jump out of the figure on its way to much smaller ones", () => {
    const line = () =>
      document.querySelector("path[stroke-width='2.25']")!.getAttribute("d");
    const { rerender } = figure({ now: [1200, 1500], before: undefined });
    const before = line();
    rerender(drawn({ now: [12, 15], before: undefined }));
    expect(line()).toBe(before);
  });
});
