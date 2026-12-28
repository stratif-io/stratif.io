import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { withBox } from "../../../test/box";
import { hold } from "../../../test/hold";
import { wait, withMotion } from "../../../test/motion";
import { colourAt } from "../../../lib/tones";
import { Rings } from "../Rings";

const WEEKS = ["Sep 14", "Sep 21", "Sep 28", "Oct 5"];
const ring = (name: string, values: number[], fill = "gold") => ({
  name,
  values,
  total: values.reduce((sum, value) => sum + value, 0),
  fill,
});
const drawn = (more: Partial<React.ComponentProps<typeof Rings>> = {}) => (
  <Rings
    whole={{ name: "All events", values: [40, 60, 50, 50], total: 200 }}
    rows={[
      ring("Mac", [30, 30, 20, 20]),
      ring("Linux", [0, 25, 25, 25], "violet"),
    ]}
    labels={WEEKS.map((week) => `week of ${week}`)}
    ticks={WEEKS}
    unit="events"
    per="week"
    says={(value) => `${value} events`}
    {...more}
  />
);
const figure = (more?: Partial<React.ComponentProps<typeof Rings>>) =>
  render(drawn(more));
const rows = () =>
  within(screen.getByRole("list"))
    .getAllByRole("listitem")
    .map((item) => item.textContent);
const rings = (fill: string) =>
  [...document.querySelectorAll<SVGCircleElement>("circle")].filter(
    ({ style }) => style.stroke === fill,
  );
const HOT = "hsl(var(--hot))";
const numberIn = (circle: Element, name: string) =>
  Number(circle.getAttribute(name));
const widthOf = (circle: Element) => 2 * numberIn(circle, "r");
const drawing = () => document.querySelector("svg")!;
const written = () =>
  [...drawing().querySelectorAll("text")].map((text) => text.textContent);
const curve = () =>
  drawing()
    .querySelector("path[stroke-width='2.25']")!
    .getAttribute("d")!
    .match(/-?[\d.]+/g)!
    .map(Number);
const press = async (keys: string) => {
  await userEvent.tab();
  await userEvent.keyboard(keys);
};

const TWELVE = [30, 25, 20, 10, 9, 8, 7, 6, 5, 4, 3, 2].map((n, i) =>
  ring(`Plan ${i + 1}`, [n]),
);
const oneWeek = {
  whole: { name: "All events", values: [129], total: 129 },
  rows: TWELVE,
  labels: ["week of Sep 14"],
  ticks: ["Sep 14"],
};

describe("Rings", () => {
  withBox(1000, 600);

  it("says how much each value makes, under everything together", () => {
    figure();
    expect(rows()).toEqual([
      "All events200",
      "Mac50% of the events100",
      "Linux38% of the events75",
    ]);
  });

  it("draws a ring for each period where there was something", () => {
    figure();
    expect([rings("gold").length, rings("violet").length]).toEqual([4, 3]);
  });

  it("makes a ring twice as wide for four times as many", () => {
    figure({ rows: [ring("Mac", [40, 10, 40, 40])] });
    const [big, small] = rings("gold").map(widthOf);
    expect(big / small).toBeCloseTo(2);
  });

  it("keeps the rings of both ends off the names and the numbers", () => {
    figure();
    const [first, , , last] = rings("gold");
    const sides = [
      numberIn(first, "cx") - numberIn(first, "r"),
      numberIn(last, "cx") + numberIn(last, "r"),
    ];
    expect([sides[0] > 170, sides[1] < 908]).toEqual([true, true]);
  });

  it("leaves the curve where it is, however long the names are", () => {
    const { rerender } = figure({ rows: [ring("/", [40, 60, 50, 50])] });
    const before = curve();
    const long = "A page with a title that is longer than all the others";
    rerender(drawn({ rows: [ring(long, [40, 60, 50, 50])] }));
    expect(curve()).toEqual(before);
  });

  it("gives the whole of a long name under the pointer", () => {
    const name = "A page with a very, very long title";
    figure({ rows: [ring(name, [40, 60, 50, 50])] });
    expect(screen.getByTitle(name)).toHaveTextContent(name);
  });

  it("shows what a value looks like, in place of the ring of its colour", () => {
    figure({
      rows: [
        { ...ring("Mac", [30, 30, 20, 20]), icon: "logos/apple" },
        ring("Linux", [10, 30, 30, 30]),
      ],
    });
    const [, mac, linux] = screen.getAllByRole("listitem");
    const logo = mac.querySelector("img");
    expect(logo).toHaveAttribute("src", expect.stringContaining("apple.svg"));
    expect([mac, linux].map((row) => row.querySelectorAll("i").length)).toEqual(
      [0, 1],
    );
  });

  it("reads one period with the arrow keys", async () => {
    figure();
    await press("{ArrowRight}{ArrowRight}");
    expect(rows()).toEqual([
      "All events60",
      "Mac50% of the events30",
      "Linux42% of the events25",
    ]);
    expect(screen.getByText("week of Sep 21")).toHaveTextContent(
      "week of Sep 21: 60 events",
    );
  });

  it("shows which one, on the curve and behind the rings", async () => {
    figure();
    await press("{ArrowRight}");
    expect(drawing().querySelectorAll("rect, circle.fill-data")).toHaveLength(
      2,
    );
  });

  it("reads the period under the pointer, but not over the names", () => {
    figure();
    const period = (x: number) => {
      fireEvent.pointerMove(drawing(), { clientX: x });
      return document.querySelector("[aria-live]")!.firstChild!.textContent;
    };
    expect([period(860), period(60)]).toEqual([
      "week of Oct 5",
      "the whole period",
    ]);
  });

  it("goes back to the whole period when the pointer leaves", () => {
    figure();
    fireEvent.pointerMove(drawing(), { clientX: 860 });
    fireEvent.pointerLeave(drawing());
    expect(screen.getByText("the whole period")).toBeInTheDocument();
  });

  it("has no share of a period where nothing happened", async () => {
    figure({
      whole: { name: "All events", values: [0, 60, 50, 50], total: 160 },
      rows: [ring("Mac", [0, 60, 50, 50])],
    });
    await press("{ArrowRight}");
    expect(rows()).toEqual(["All events0", "Mac0% of the events0"]);
  });

  it("puts together the values that have no place, in grey", () => {
    figure(oneWeek);
    expect(rows().slice(-2)).toEqual([
      "Plan 5" + "7% of the events9",
      "7 others" + "27% of the events35",
    ]);
    expect(rings(colourAt(-1))).toHaveLength(1);
  });

  it("does not add up values that overlap", () => {
    figure({ ...oneWeek, apart: true });
    expect(rows().pop()).toMatch(/^Plan 5/);
    expect(screen.getByText(/^7 others are not drawn/)).toBeInTheDocument();
  });

  it("points at one ring, with its number, however small its row is", () => {
    figure({ ...oneWeek, mark: { at: 0, name: "Plan 12", text: "2!" } });
    expect(rings(HOT)).toHaveLength(1);
    expect(drawing()).toHaveTextContent("2!");
  });

  it("writes this number beside a long name too", () => {
    const name = "A page with a title that is longer than all the others";
    const rows = [ring(name, [40, 60, 50, 50])];
    figure({ rows, mark: { at: 0, name, text: "40!" } });
    expect(drawing()).toHaveTextContent("40!");
  });

  it("or at a point of the curve", () => {
    figure({ mark: { at: 1, text: "+50% in one week" } });
    expect(screen.getByText("+50% in one week")).toBeInTheDocument();
  });

  it.each([
    ["ring", { at: 1, name: "Linux", text: "25!" }],
    ["point", { at: 1, text: "25!" }],
  ])("forgets this %s while people read a period", async (_, mark) => {
    figure({ mark });
    await press("{ArrowRight}");
    expect(rings(HOT)).toHaveLength(0);
    expect(drawing()).not.toHaveTextContent("25!");
  });

  it("does not take a week that is not over for a fall", () => {
    figure({ open: { first: false, last: true, isNow: true } });
    const isDashed = rings("gold").map((one) =>
      one.hasAttribute("stroke-dasharray"),
    );
    expect(isDashed).toEqual([false, false, false, true]);
    expect(screen.getByText("not over yet")).toBeInTheDocument();
  });

  it("has no dashes on a ring that is too small for them", () => {
    figure({
      rows: [ring("Mac", [1, 9000, 9000, 9000])],
      open: { first: true, last: false, isNow: false },
    });
    const [small] = rings("gold");
    expect([
      small.hasAttribute("stroke-dasharray"),
      numberIn(small, "fill-opacity"),
    ]).toEqual([false, 0]);
  });

  it("says how much a ring is, with a round number", () => {
    figure({ rows: [ring("Mac", [300, 300, 200, 200])] });
    expect(
      screen.getByText(
        "10 events in one week. The bigger the ring, the higher the number.",
      ),
    ).toBeInTheDocument();
  });
});

describe("Rings, whose people can be followed", () => {
  withBox(1000, 600);
  const HINT = "click to follow the people behind";
  const MAC = { ...ring("Mac", [30, 30, 20, 20]), id: "mac" };
  const LINUX = { ...ring("Linux", [0, 25, 25, 25], "violet"), id: "linux" };
  const taken = (rows: ReturnType<typeof ring>[] = [MAC, LINUX]) => {
    const onSelect = vi.fn();
    figure({ rows, onSelect });
    return onSelect.mock.calls;
  };
  /** The middle of the ring of a period, or of the curve above it. */
  const over = (fill: string, at = 0) => {
    const one = rings(fill)[at];
    return { clientX: numberIn(one, "cx"), clientY: numberIn(one, "cy") };
  };

  it("take a period on the curve, and say so", () => {
    const calls = taken();
    const place = { ...over("gold", 1), clientY: 60 };
    fireEvent.pointerMove(drawing(), place);
    expect(screen.getByText(HINT)).toBeInTheDocument();
    fireEvent.click(drawing(), place);
    expect(calls).toEqual([[{ at: 1 }]]);
  });

  it("take a value in a period, on its ring", () => {
    const calls = taken();
    fireEvent.pointerMove(drawing(), over("violet"));
    expect(screen.getByText(`Linux: ${HINT}`)).toBeInTheDocument();
    fireEvent.click(drawing(), over("violet"));
    expect(calls).toEqual([[{ at: 1, id: "linux" }]]);
  });

  it("take a value in all of them, by its name", async () => {
    const calls = taken();
    await userEvent.click(screen.getByRole("button", { name: "Mac" }));
    await userEvent.click(screen.getByRole("button", { name: "All events" }));
    expect(calls).toEqual([[{ id: "mac" }], [{}]]);
  });

  it("have nobody to take where there is no ring, nor for a row without a name of its own", () => {
    const calls = taken([ring("no country", [30, 30, 20, 20]), LINUX]);
    const nowhere = { ...over("violet"), clientX: over("gold").clientX };
    fireEvent.click(drawing(), nowhere);
    fireEvent.click(drawing(), over("gold"));
    fireEvent.pointerMove(drawing(), over("gold"));
    expect(calls).toEqual([]);
    expect(screen.queryByText(HINT)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "no country" })).toBeNull();
  });

  it("take the period that is read with the keyboard", async () => {
    const calls = taken();
    await press("{ArrowRight}{ArrowRight}{Enter}");
    expect(calls).toEqual([[{ at: 1 }]]);
  });
});

describe("Rings, to look at closer", () => {
  withBox(1000, 600);
  const held = () => {
    const takes = { onStretch: vi.fn(), onSelect: vi.fn() };
    figure(takes);
    const [, second, third] = rings("gold").map((one) => numberIn(one, "cx"));
    return { ...takes, release: hold(drawing(), second, third) };
  };

  it("take the periods that the pointer goes over, and nobody behind them", () => {
    const { release, onStretch, onSelect } = held();
    release();
    expect(onStretch.mock.calls).toEqual([[1, 2]]);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("say which ones meanwhile, with the numbers of the whole period", () => {
    held();
    expect(screen.getByText(/^week of Sep 21 to/)).toHaveTextContent(
      "week of Sep 21 to week of Sep 28release to zoom in",
    );
    expect(document.querySelector("[data-held]")).toBeInTheDocument();
    expect(rows()[1]).toBe("Mac50% of the events100");
  });

  it("say that they can be", () => {
    figure({ onStretch: vi.fn() });
    fireEvent.pointerMove(drawing(), { clientX: 500, clientY: 60 });
    expect(screen.getByText("drag to zoom in")).toBeInTheDocument();
  });
});

describe("Rings, when nothing separates them", () => {
  withBox(1000, 600);

  it("are the curve alone, as wide as it can", () => {
    figure({ rows: [] });
    const [[first], last] = [curve(), curve().slice(-2)];
    expect([first < 70, last[0] > 970]).toEqual([true, true]);
    expect(screen.queryAllByRole("listitem")).toEqual([]);
    expect(screen.getByText(/The bigger the ring/)).not.toBeVisible();
  });

  it("say the number of a period next to it", async () => {
    figure({ rows: [] });
    await press("{ArrowRight}{ArrowRight}");
    const said = screen.getByText("week of Sep 21");
    expect(said).toHaveTextContent("week of Sep 21: 60 events");
    const { width } = (said.previousElementSibling as HTMLElement).style;
    expect(parseFloat(width) - 12).toBeCloseTo(
      numberIn(document.querySelector("circle.fill-data")!, "cx"),
    );
  });

  it("say that a period has no number, and are not at zero there", async () => {
    const values = [40, 40, null, 40];
    figure({ rows: [], whole: { name: "Average price", values, total: 40 } });
    expect(new Set(curve().filter((_, i) => i % 2)).size).toBe(1);
    await press("{ArrowRight}{ArrowRight}{ArrowRight}");
    expect(screen.getByText("week of Sep 28")).toHaveTextContent(
      "week of Sep 28: no number",
    );
    expect(document.querySelector("circle.fill-data")).toBeNull();
  });

  it("stop with the last number, when there is none so far", () => {
    figure({
      rows: [],
      whole: { name: "Average price", values: [40, 60, 50, null], total: 50 },
      open: { first: false, last: true, isNow: true },
    });
    expect(curve().slice(-2)[0]).toBeLessThan(800);
    expect(document.querySelector("[stroke-dasharray]")).toBeNull();
  });

  it("keep what is under zero above the dates", () => {
    const values = [100, -100, 100, 100];
    figure({ rows: [], whole: { name: "Margin", values, total: 200 } });
    const lowest = Math.max(...curve().filter((_, i) => i % 2));
    expect(lowest).toBe(
      Number(screen.getByText("Sep 21").getAttribute("y")) - 21,
    );
  });
});

describe("Rings, when the question changes", () => {
  withBox(1000, 600);
  withMotion();
  const pages = [ring("/", [30, 30, 20, 20], "green")];
  const heightOf = (fill: string) => numberIn(rings(fill)[0], "cy");

  it("let the old values fade away, as they were", () => {
    const { rerender } = figure();
    const before = rings("gold").map(widthOf);
    rerender(drawn({ rows: pages }));
    expect(rings("gold").map(widthOf)).toEqual(before);
    expect(screen.getByTitle("Mac").closest("li")).toHaveClass("animate-leave");
  });

  it("only read the new ones", () => {
    const { rerender } = figure();
    rerender(drawn({ rows: pages }));
    expect(rows()).toEqual(["All events200", "/50% of the events100"]);
  });

  it("open these from nothing", () => {
    const { rerender } = figure();
    rerender(drawn({ rows: pages }));
    expect(rings("green").map(widthOf)).toEqual([]);
    expect(screen.getByTitle("/").closest("li")).toHaveStyle({ opacity: 0 });
  });

  it("move those that stay from where they were", () => {
    const { rerender } = figure();
    const before = heightOf("violet");
    rerender(drawn({ rows: [ring("Linux", [0, 25, 25, 25], "violet")] }));
    expect(heightOf("violet")).toBe(before);
  });

  it("make room for themselves under the curve, that is not replaced", () => {
    const { rerender } = figure({ rows: [] });
    const before = curve();
    rerender(drawn());
    expect(curve()).toEqual(before);
  });

  it("leave with the words around them, as they were", () => {
    const key = () => screen.getByText(/in one week/).closest("p")!;
    const line = () => screen.getByTitle("All events").closest("li")!;
    const both = () => [key().textContent, line().style.cssText];
    const { rerender } = figure({ rows: [ring("Mac", [300, 300, 200, 200])] });
    const before = both();
    rerender(drawn({ rows: [] }));
    expect(both()).toEqual(before);
    expect(key()).toHaveClass("animate-leave");
    expect(line()).toHaveClass("animate-leave");
  });
});

describe("Rings, under a curve that leaves them its place", () => {
  withBox(1000, 600);
  withMotion();
  const opacityOf = (fill: string) =>
    Number(rings(fill)[0].closest("g")!.style.opacity);

  it("are not drawn over it: the last ones come out first", () => {
    const { rerender } = figure({ rows: [] });
    rerender(drawn());
    wait(80);
    expect(opacityOf("gold")).toBe(0);
    expect(opacityOf("violet")).toBeGreaterThan(0.2);
  });

  it("nor are their words", () => {
    const { rerender } = figure({ rows: [] });
    rerender(drawn());
    wait(130);
    const [mac, linux] = ["Mac", "Linux"].map((name) =>
      Number(screen.getByTitle(name).closest("li")!.style.opacity),
    );
    expect([mac, linux > 0.1]).toEqual([0, true]);
  });

  it("are all there at the end", () => {
    const { rerender } = figure({ rows: [] });
    rerender(drawn());
    wait(1000);
    expect([opacityOf("gold"), opacityOf("violet")]).toEqual([1, 1]);
  });
});

describe("Rings, on a phone, when the question changes", () => {
  withBox(358, 2000);
  withMotion();

  it("give their place back little by little", () => {
    const height = () => parseInt(screen.getByRole("group").style.minHeight);
    const { rerender } = figure(oneWeek);
    const before = height();
    rerender(drawn({ ...oneWeek, rows: [] }));
    expect(height()).toBe(before);
  });
});

describe("Rings, over many periods", () => {
  withBox(1000, 600);
  const days = Array.from({ length: 200 }, (_, i) => `day ${i + 1}`);
  const every = days.map(() => 100);
  const daily = {
    whole: { name: "All events", values: every, total: 20_000 },
    rows: [ring("Mac", every)],
    labels: days,
    ticks: days,
    per: "day",
  };

  it("become a ribbon, that is as thick", () => {
    figure(daily);
    expect(rings("gold")).toHaveLength(0);
    expect(
      screen.getByText(
        "20 events in one day. The thicker the ribbon, the higher the number.",
      ),
    ).toBeInTheDocument();
  });

  const ribbon = () =>
    drawing()
      .querySelector("path[fill-opacity]")!
      .getAttribute("d")!
      .match(/[\d.]+/g)!
      .filter((_, i) => i % 2 === 0)
      .map(Number);

  it("start at the names: a ribbon has no radius on its sides", () => {
    figure(daily);
    expect(Math.min(...ribbon())).toBe(214);
  });

  it("but the day that is not over has its ring, after the ribbon", () => {
    figure({ ...daily, open: { first: false, last: true, isNow: true } });
    const [today, ...more] = rings("gold");
    expect([more, today.hasAttribute("stroke-dasharray")]).toEqual([[], true]);
    expect(Math.max(...ribbon())).toBeLessThan(numberIn(today, "cx"));
  });

  it("show the day that is read", async () => {
    figure(daily);
    await press("{ArrowRight}");
    expect(
      drawing().querySelectorAll("path[stroke-linecap=round]"),
    ).toHaveLength(1);
  });
});

describe.each([
  ["a high window", 1000, 2000, 8],
  ["a low one", 1000, 100, 5],
  ["a phone", 358, 2000, 6],
])("Rings, in %s", (_, width, height, places) => {
  withBox(width, height);

  it(`have ${places} rows`, () => {
    figure(oneWeek);
    expect(rows()).toHaveLength(1 + places);
  });
});

describe("Rings, in a window that gets smaller", () => {
  withBox(1000, 900);

  it("fill it, with a higher curve", () => {
    figure();
    expect(drawing()).toHaveAttribute("height", "900");
  });

  it("keep a quarter of it for the curve, whatever the rings would take", () => {
    figure(oneWeek);
    const zero = drawing().querySelector("g.stroke-border path")!;
    expect(zero.getAttribute("d")).toMatch(/^M[\d.]+ 236h/); // from 26 to 236
  });

  it("but only ask for the height of small ones", () => {
    figure();
    const height = parseInt(screen.getByRole("group").style.minHeight);
    expect(height).toBeLessThan(300);
  });
});

describe("Rings, in a narrow window", () => {
  withBox(800, 600);

  it("leave room for a name such as PurchaseCompleted, beside its icon", () => {
    figure({ rows: [ring("PurchaseCompleted", [40, 60, 50, 50])] });
    const row = screen.getByTitle("PurchaseCompleted").closest("li")!;
    const side = row.firstElementChild as HTMLElement;
    const [icon, gap, letters] = [18, 8, 139];
    expect(parseInt(side.style.maxWidth)).toBeGreaterThanOrEqual(
      icon + gap + letters,
    );
  });
});

describe("Rings on a phone", () => {
  withBox(358, 0);

  it("take the height that they need, however low the window is", () => {
    figure();
    const height = parseInt(screen.getByRole("group").style.minHeight);
    expect(height).toBeGreaterThan(280);
    expect(Math.max(...rings("gold").map(widthOf))).toBe(44);
  });

  it("have the name of a value above them, not on them", () => {
    figure();
    const top = (name: string) =>
      parseInt(screen.getByTitle(name).closest("li")!.style.top);
    const middle = numberIn(rings("gold")[0], "cy");
    expect(top("Mac")).toBeLessThan(middle - 40);
  });

  it("keep the words of a flag clear of the total, that is above them", () => {
    figure({
      whole: { name: "All events", values: [40, 60, 60, 60], total: 220 },
      mark: { at: 1, text: "+50% in one week" },
    });
    const total = screen.getByTitle("All events").closest("li")!.style.top;
    const words = numberIn(screen.getByText("+50% in one week"), "y");
    // Its letters are 10 pixels high, and a line of text is 22.
    expect(words - 10).toBeGreaterThanOrEqual(parseInt(total) + 22 + 4);
  });

  it("leave out the numbers of the curve that a flag would cross", () => {
    figure({
      whole: { name: "All events", values: [10, 60, 50, 50], total: 170 },
      mark: { at: 0, text: "+50% in one week" },
    });
    expect(written()).toEqual(["+50% in one week", ...WEEKS]);
  });

  it("only name the values: there is no room for their share", () => {
    figure();
    expect(rows()).toEqual(["All events200", "Mac100", "Linux75"]);
  });

  it("do not write a number over a name, nor over another number", () => {
    figure({ mark: { at: 3, name: "Linux", text: "1,234" } });
    expect(screen.queryByText("1,234")).not.toBeInTheDocument();
  });
});
