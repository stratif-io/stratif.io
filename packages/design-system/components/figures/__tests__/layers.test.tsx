import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { withBox } from "../../../test/box";
import { hold } from "../../../test/hold";
import { withMotion } from "../../../test/motion";
import { Layers } from "../Layers";

const drawn = (more: Partial<React.ComponentProps<typeof Layers>> = {}) => (
  <Layers
    layers={[
      { name: "Page viewed", values: [100, 200, 300], fill: "teal" },
      { name: "Signed up", values: [10, 20, 30], fill: "navy" },
    ]}
    labels={["week of Sep 14", "week of Sep 21", "week of Sep 28"]}
    ticks={["Sep 14", "Sep 21", "Sep 28"]}
    unit="events"
    {...more}
  />
);
const figure = (more?: Partial<React.ComponentProps<typeof Layers>>) =>
  render(drawn(more));
const legend = () =>
  within(screen.getByRole("list"))
    .getAllByRole("listitem")
    .map((item) => item.textContent);

describe("Layers", () => {
  withBox(1000, 500);

  it("names each layer next to it, the top one first, with its last number", () => {
    figure();
    expect(legend()).toEqual(["Signed up30", "Page viewed300"]);
  });

  it("gives the total of the last period", () => {
    figure();
    expect(
      screen.getByText("events, week of Sep 28").parentElement,
    ).toHaveTextContent("330 events, week of Sep 28");
  });

  it("reads another period with the arrow keys", async () => {
    figure();
    await userEvent.tab();
    await userEvent.keyboard("{ArrowLeft}");
    expect([screen.getByText("events, week of Sep 21"), legend()]).toEqual([
      expect.anything(),
      ["Signed up20", "Page viewed200"],
    ]);
  });

  it("says when the last period is not over", () => {
    figure({ open: { first: false, last: true, isNow: true } });
    expect(screen.getByText("not over yet")).toBeInTheDocument();
  });

  it("names the last whole one, beside it", () => {
    const months = ["Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov"];
    figure({
      layers: [{ name: "New", values: Array(9).fill(100), fill: "teal" }],
      labels: [...months, "Dec"],
      ticks: [...months, "Dec"],
      open: { first: false, last: true, isNow: true },
    });
    expect(screen.getByText("Nov")).toBeInTheDocument();
  });

  it("fades it, but never everything", () => {
    const veils = (ticks: string[]) => {
      const { container, unmount } = figure({
        layers: [{ name: "Signed up", values: [10, 20, 30], fill: "navy" }],
        labels: ticks,
        ticks,
        open: { first: false, last: true, isNow: true },
      });
      const { length } = container.querySelectorAll("g.fill-background rect");
      unmount();
      return length;
    };
    expect([
      veils(["Sep 14", "Sep 21", "Sep 28"]),
      veils(["Sep 21", "Sep 28"]),
    ]).toEqual([1, 0]);
  });
});

describe("Layers with people behind", () => {
  withBox(1000, 500);
  const people = () => {
    const take = vi.fn();
    figure({
      layers: [
        { name: "New", values: [100, 0, 300], fill: "teal", onSelect: take },
        { name: "Gone", values: [0, -20, null], fill: "red", onSelect: take },
        { name: "All", values: [10, 20, 30], fill: "navy" },
      ],
    });
    return take;
  };
  const [FIRST, SECOND] = [52, 417]; // pixels
  const bands = () => document.querySelectorAll("path[style]");

  it("takes those of a layer in the period under the pointer", () => {
    const take = people();
    fireEvent.click(bands()[0], { clientX: FIRST });
    expect(take).toHaveBeenLastCalledWith(0);
    fireEvent.click(bands()[1], { clientX: SECOND });
    expect(take).toHaveBeenLastCalledWith(1);
  });

  it("takes nobody where there is nobody", () => {
    const take = people();
    fireEvent.click(bands()[0], { clientX: SECOND });
    fireEvent.click(bands()[2], { clientX: FIRST });
    expect(take).not.toHaveBeenCalled();
  });

  it("takes those of the last period from its number", async () => {
    const take = people();
    const doors = screen.getAllByRole("button");
    expect(doors.map(({ textContent }) => textContent)).toEqual(["300"]);
    await userEvent.click(doors[0]);
    expect(take).toHaveBeenCalledWith(2);
  });
});

describe("Layers to look at closer", () => {
  withBox(1000, 500);
  const [FIRST, SECOND] = [52, 417]; // pixels
  const held = () => {
    const takes = { onStretch: vi.fn(), onSelect: vi.fn() };
    const { onSelect, onStretch } = takes;
    figure({
      layers: [{ name: "New", values: [10, 20, 30], fill: "teal", onSelect }],
      onStretch,
    });
    return {
      ...takes,
      release: hold(document.querySelector("svg")!, FIRST, SECOND),
    };
  };

  it("takes the periods that the pointer goes over", () => {
    const { release, onStretch, onSelect } = held();
    release();
    expect(onStretch.mock.calls).toEqual([[0, 1]]);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("says which ones meanwhile, without a number of another one", () => {
    held();
    expect(screen.getByText(/^week of Sep 14 to/)).toHaveTextContent(
      "week of Sep 14 to week of Sep 21release to zoom in",
    );
    expect(document.querySelector("[data-held]")).toBeInTheDocument();
    expect(legend()).toEqual(["New"]);
  });
});

describe("Layers with something under the ground", () => {
  withBox(1000, 530);
  const lifecycle = () =>
    figure({
      layers: [
        { name: "Stayed", values: [0, 100, 150], fill: "navy" },
        { name: "New", values: [300, 200, 150], fill: "teal" },
        { name: "Gone", values: [0, -100, -50], fill: "red" },
      ],
      unit: "people",
    });
  const heights = (name: number) =>
    document.querySelectorAll("path[style]")[name].getAttribute("d")!;

  it("counts only what is above it", () => {
    lifecycle();
    expect(
      screen.getByText("people, week of Sep 28").parentElement,
    ).toHaveTextContent("300 people, week of Sep 28");
  });

  it("names it last, without a sign", () => {
    lifecycle();
    expect(legend()).toEqual(["New150", "Stayed150", "Gone50"]);
  });

  it("keeps the same scale on both sides", () => {
    lifecycle();
    // 300 people are 352.5 pixels high, and 100 are 117.5 pixels low.
    expect([heights(1), heights(2)]).toEqual([
      expect.stringMatching(/^M52 30C/),
      expect.stringMatching(/^M52 382.5C.* 417 500C/),
    ]);
  });
});

describe("Layers on a phone", () => {
  withBox(358, 486);

  it("leaves out the numbers that the layers would cover", () => {
    figure();
    expect(
      [...document.querySelectorAll("svg text")].map((t) => t.textContent),
    ).toEqual(["200", "300", "Sep 14", "Sep 21", "Sep 28"]);
  });
});

describe("Layers, when the numbers change", () => {
  withBox(1000, 500);
  withMotion();

  it("does not jump out of the figure on its way to much smaller ones", () => {
    const layer = (values: number[]) => ({
      layers: [{ name: "Signed up", values, fill: "navy" }],
    });
    const shape = () =>
      document.querySelector("path[style]")!.getAttribute("d");
    const { rerender } = figure(layer([1000, 2000, 3000]));
    const before = shape();
    rerender(drawn(layer([10, 20, 30])));
    expect(shape()).toBe(before);
  });
});
