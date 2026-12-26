import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { withBox } from "../../../test/box";
import { layOut, placesOf, readCrowd } from "../../../lib/crowd";
import { Crowd, type CrowdProps } from "../Crowd";

const PEOPLE = [
  { id: "ada", days: [0, 7, 14, 21, 28, 35, 42, 89] },
  { id: "bob", days: [2] },
  { id: "cleo", days: [31, 78] },
  { id: "dan", days: [89] },
];
const STAGES = [
  {
    days: 1,
    name: "1 day",
    short: "1 day",
    total: { here: 1, away: 0, gone: 1 },
  },
  {
    days: 2,
    name: "2 to 6 days",
    short: "2 to 6",
    total: { here: 0, away: 1, gone: 0 },
  },
  {
    days: 7,
    name: "7 days or more",
    short: "7 +",
    total: { here: 1, away: 0, gone: 0 },
  },
];
const DAYS = Array.from({ length: 90 }, (_, i) => `day ${i + 1}`);

const show = (props: Partial<CrowdProps> = {}) =>
  render(
    <Crowd
      people={PEOPLE}
      stages={STAGES}
      days={DAYS}
      window={30}
      onSelect={() => {}}
      {...props}
    />,
  );
const heads = () =>
  screen
    .getAllByRole("button", { name: /(people|person)$/ })
    .map((one) => one.getAttribute("aria-label"));
const choose = (day: number) =>
  fireEvent.change(screen.getByRole("slider", { name: "Day" }), {
    target: { value: String(day) },
  });

describe("Crowd", () => {
  withBox(800, 200);
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  });

  it("says on how many days people came, and who is gone", () => {
    show();
    expect(heads()).toEqual([
      "1 day: 2 people",
      "1 day, gone: 1 person",
      "2 to 6 days: 1 person",
      "7 days or more: 1 person",
    ]);
    expect(
      screen.getByRole("img", {
        name: "day 90: 2 people here, 1 away, 1 gone",
      }),
    ).toBeInTheDocument();
  });

  it("goes back to any day", () => {
    show();
    choose(40);
    expect(heads()).toEqual([
      "1 day: 2 people",
      "1 day, gone: 1 person",
      "2 to 6 days: 1 person",
      "7 days or more: 0 people",
    ]);
    expect(screen.getByRole("slider")).toHaveAttribute(
      "aria-valuetext",
      "day 41",
    );
  });

  it("takes the people of a stage, on the day that is shown", async () => {
    const onSelect = vi.fn();
    show({ onSelect });
    await userEvent.click(
      screen.getByRole("button", { name: "2 to 6 days: 1 person" }),
    );
    choose(40);
    await userEvent.click(screen.getByRole("button", { name: /gone/ }));
    expect(onSelect.mock.calls).toEqual([
      [{ stage: 1, isGone: false, day: 89 }],
      [{ stage: 0, isGone: true, day: 40 }],
    ]);
  });

  it("says who a dot is, then opens their page", () => {
    const onOpen = vi.fn();
    const { container } = show({ onOpen });
    const layout = layOut({ width: 800, gutter: 116, size: 4, hasGone: true });
    const { x, y } = placesOf(readCrowd(PEOPLE, [1, 2, 7], 30, 89), {
      ...layout,
      stages: [1, 2, 7],
      window: 30,
      length: 90,
    });
    const area = container.querySelector("canvas")!.nextElementSibling!;
    const cleo = { clientX: x[2] + 2, clientY: y[2] - 2 };
    fireEvent.pointerMove(area, cleo);
    expect(
      screen.getByText("came on 2 days, the last one on day 79"),
    ).toBeInTheDocument();
    fireEvent.click(area, cleo);
    expect(onOpen).toHaveBeenCalledWith("cleo");
  });

  it("only has estimates of the other days when a dot is several people", () => {
    const many = { here: 1204, away: 0, gone: 1377 };
    show({
      weight: 645.25,
      stages: [{ ...STAGES[0], total: many }, STAGES[1], STAGES[2]],
    });
    expect(heads()[0]).toBe("1 day: 2,581 people");
    choose(40);
    expect(heads()[0]).toBe("1 day: 1,300 people");
    expect(
      screen.getByText(/^One dot is about 645 people/),
    ).toBeInTheDocument();
  });

  it("has nobody gone in a period that is too short for it", () => {
    show({ days: DAYS.slice(0, 20), people: [{ id: "ada", days: [0] }] });
    expect(screen.queryByText(/^Gone/)).toBeNull();
    expect(screen.getByText("Away")).toBeInTheDocument();
  });
});
