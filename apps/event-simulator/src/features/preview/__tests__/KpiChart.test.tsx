import { cloneElement, type ReactElement } from "react";
import { afterEach, describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { SizedResizeObserver } from "@/test/sized";
import { KpiChart } from "../KpiChart";
import { formatNum } from "@/lib/format";

// jsdom gives no size to anything: without one, recharts draws no line
vi.mock("recharts", async (original) => ({
  ...(await original<typeof import("recharts")>()),
  ResponsiveContainer: ({ children }: { children: ReactElement }) =>
    cloneElement(children, { width: 600, height: 200 }),
}));

describe("KpiChart", () => {
  it("renders title and headline stat", () => {
    render(
      <KpiChart title="Events/day" values={[1, 2, 3]} headline="peak 3" />,
    );
    expect(screen.getByText("Events/day")).toBeInTheDocument();
    expect(screen.getByText("peak 3")).toBeInTheDocument();
  });

  it("renders the recharts chart container", () => {
    const { container } = render(<KpiChart title="X" values={[0, 1, 2, 3]} />);
    // Recharts renders inside a div with h-32
    expect(container.querySelector(".h-32")).not.toBeNull();
  });
});

describe("KpiChart lines", () => {
  it("draws each line with a longer dash than the one before, in the legend too", () => {
    const line = { label: "", values: [1, 2], color: "hsl(var(--data))" };
    const { container } = render(
      <KpiChart
        title="X"
        values={[1, 2]}
        ghostLines={[
          { ...line, key: "a" },
          { ...line, key: "b" },
        ]}
      />,
    );
    const dashes = [...container.querySelectorAll("button line")].map((l) =>
      l.getAttribute("stroke-dasharray"),
    );
    expect(dashes).toEqual(["3 3", "6 3"]);
  });

  it("draws the metric itself above the lines that make it", () => {
    const { container } = render(
      <KpiChart
        title="X"
        values={[1, 2]}
        color="black"
        ghostLines={[{ key: "a", label: "", values: [1, 2], color: "grey" }]}
      />,
    );
    const strokes = [...container.querySelectorAll(".recharts-line-curve")].map(
      (line) => line.getAttribute("stroke"),
    );
    expect(strokes).toEqual(["grey", "black"]);
  });
});

describe("KpiChart over a long period", () => {
  const onMondays = (_: unknown, day: number) => (day % 7 === 0 ? 7 : 0);
  const lineOf = (values: number[]) =>
    render(<KpiChart title="X" values={values} />)
      .container.querySelector(".recharts-line-curve")!
      .getAttribute("d");
  const isFlat = (days: number) =>
    lineOf(Array.from({ length: days }, onMondays)) ===
    lineOf(Array.from({ length: days }, () => 1));

  it("draws each day up to a year, the mean of its week beyond", () => {
    expect(isFlat(366)).toBe(false);
    expect(isFlat(367)).toBe(true);
  });

  it("says when it draws means", () => {
    render(<KpiChart title="X" values={Array(367).fill(1)} />);
    expect(screen.getByText(/7-day average/)).toBeInTheDocument();
  });
});

describe("KpiChart zoomed in", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("measures the lines on what is visible, like the metric", () => {
    vi.stubGlobal("ResizeObserver", SizedResizeObserver);
    vi.spyOn(Element.prototype, "setPointerCapture").mockReturnValue();
    vi.spyOn(Element.prototype, "releasePointerCapture").mockReturnValue();
    const values = [1, 2, 3, 4, 5, 6, 7, 8];
    const { container } = render(
      <KpiChart
        title="X"
        values={values}
        ghostLines={[{ key: "a", label: "", values, color: "grey" }]}
        showBrush
      />,
    );
    const plot = container.querySelector(".cursor-crosshair")!;
    fireEvent.pointerDown(plot, { clientX: 100 });
    fireEvent.pointerMove(plot, { clientX: 300 });
    fireEvent.pointerUp(plot, { clientX: 300 });

    expect(screen.getByText("Reset zoom")).toBeInTheDocument();
    const [line, metric] = container.querySelectorAll(".recharts-line-curve");
    expect(line.getAttribute("d")).toBe(metric.getAttribute("d"));
  });
});

describe("KpiChart bands + guide", () => {
  it("renders without crashing when bands are provided", () => {
    const { container } = render(
      <KpiChart
        title="X"
        values={[0, 1, 2, 3, 4, 5, 6, 7, 8, 9]}
        bands={[{ start: 2, end: 5, color: "hsl(var(--hot))" }]}
      />,
    );
    // ResponsiveContainer in jsdom has width=0 so ReferenceArea rects may not render.
    // Assert the component accepted the props without throwing.
    expect(container.querySelector(".h-32")).not.toBeNull();
  });

  it("renders without crashing (no guideIndex prop)", () => {
    const { container } = render(<KpiChart title="X" values={[0, 1, 2, 3]} />);
    expect(container.querySelector(".h-32")).not.toBeNull();
  });
});

describe("KpiChart tooltip formatter via formatNum", () => {
  it("formatNum formats thousands values for tooltip display", () => {
    // Validates the formatter logic used in the Tooltip: formatNum(v)
    expect(formatNum(12400)).toBe("12.4K");
    expect(formatNum(0.35)).toBe("0.35");
    expect(formatNum(2_000_000)).toBe("2M");
  });

  it("renders formatted headline string with K suffix", () => {
    render(
      <KpiChart
        title="Events/day"
        values={[12400, 8000, 500]}
        headline="peak 12.4K · avg 7K · min 500"
      />,
    );
    expect(
      screen.getByText("peak 12.4K · avg 7K · min 500"),
    ).toBeInTheDocument();
  });
});

describe("KpiChart date tick labels", () => {
  const ticksOver = (days: number) => {
    const { container } = render(
      <KpiChart
        title="X"
        values={Array(days).fill(1)}
        startDate={new Date(2026, 0, 1)}
        endDate={new Date(2026, 0, days)}
      />,
    );
    const ticks = container.querySelectorAll(".recharts-cartesian-axis-tick");
    return [ticks[0].textContent, ticks[ticks.length - 1].textContent];
  };

  it("names the days up to a year, the months beyond", () => {
    expect(ticksOver(60)).toEqual(["Jan 1, 2026", "Mar 1, 2026"]);
    expect(ticksOver(730)).toEqual(["Jan 2026", "Dec 2027"]);
  });

  it("renders without crashing when dates are not provided", () => {
    const { container } = render(<KpiChart title="X" values={[1, 2, 3]} />);
    expect(container.querySelector(".h-32")).not.toBeNull();
  });
});

describe("KpiChart formula display", () => {
  it("renders inline KaTeX formula when formulaLatex is provided", () => {
    render(
      <KpiChart
        title="Test"
        values={[1, 2, 3]}
        formulaLatex="\text{DAU}(t)"
        formulaWhere="where: d = 10"
        formulaExplanation="Daily active users."
      />,
    );
    expect(screen.getByTestId("math-formula")).toBeInTheDocument();
  });

  it("renders where line when formulaWhere is provided", () => {
    render(
      <KpiChart
        title="Test"
        values={[1, 2, 3]}
        formulaLatex="\text{DAU}(t)"
        formulaWhere="where: d = 10"
        formulaExplanation="Daily active users."
      />,
    );
    expect(screen.getByText("where: d = 10")).toBeInTheDocument();
  });

  it("renders info button when formulaExplanation is provided", () => {
    render(
      <KpiChart
        title="Test"
        values={[1, 2, 3]}
        formulaLatex="\text{DAU}(t)"
        formulaWhere="where: d = 10"
        formulaExplanation="Daily active users."
      />,
    );
    expect(screen.getByRole("button", { name: /info/i })).toBeInTheDocument();
  });

  it("renders nothing extra when no formula props are given", () => {
    render(<KpiChart title="Test" values={[1, 2, 3]} />);
    expect(screen.queryByTestId("math-formula")).not.toBeInTheDocument();
    expect(screen.queryByTestId("kpi-formula-where")).not.toBeInTheDocument();
  });
});
