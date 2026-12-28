import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { withBox } from "../../../test/box";
import { Clock } from "../Clock";

/** Nobody at night, then more and more people until this hour, and fewer after it. */
const day = (name: string, busiest: number) => ({
  name,
  values: Array.from({ length: 24 }, (_, hour) =>
    hour < 6 ? 0 : 30 - Math.abs(hour - busiest),
  ),
});
const DAYS = [
  day("All week", 18),
  day("Monday", 9),
  { name: "Sunday", values: Array.from({ length: 24 }, () => null) },
];
const says = (value: number, { name }: { name: string }) =>
  `${value} people, ${name}`;
const clock = () => screen.getByRole("group", { name: /hour by hour/ });
const read = () => screen.getByRole("status").textContent;
/** The clock is 460 wide in this box: noon is above 230, 230. */
const at = (x: number, y: number) => ({ clientX: x, clientY: y });
const picture = () => clock().querySelector("svg")!;

it("waits for its size: a circle cannot be smaller than nothing", () => {
  render(<Clock days={DAYS} says={says} />);
  expect(document.querySelector("circle[r^='-']")).toBeNull();
});

describe("Clock", () => {
  withBox(1000, 460);

  it("says the busiest hour, and how many people come then", () => {
    render(<Clock days={DAYS} says={says} />);
    expect(read()).toBe("18:0030 people, All week");
  });

  it("reads the hour under the pointer", () => {
    render(<Clock days={DAYS} says={says} />);
    fireEvent.pointerMove(picture(), at(240, 80));
    expect(read()).toBe("12:0024 people, All week");
    fireEvent.pointerLeave(picture());
    expect(read()).toBe("18:0030 people, All week");
  });

  it("takes the people of an hour, when somebody comes", () => {
    const take = vi.fn();
    render(<Clock days={DAYS} says={says} onSelect={take} />);
    fireEvent.click(picture(), at(240, 80));
    fireEvent.click(picture(), at(220, 400)); // midnight
    fireEvent.click(picture(), at(230, 235)); // the middle
    expect(take.mock.calls).toEqual([[{ day: 0, hour: 12 }]]);
  });

  it("reads the next hour with the arrows, and takes it with Enter", async () => {
    const take = vi.fn();
    render(<Clock days={DAYS} says={says} onSelect={take} />);
    await userEvent.tab();
    expect(clock()).toHaveFocus();
    await userEvent.keyboard("{ArrowRight}");
    expect(read()).toBe("19:0029 people, All week");
    await userEvent.keyboard("{Enter}");
    expect(take).toHaveBeenCalledWith({ day: 0, hour: 19 });
  });

  it("asks for another day", async () => {
    const ask = vi.fn();
    render(<Clock days={DAYS} says={says} onDay={ask} />);
    await userEvent.click(screen.getByRole("button", { name: "Monday" }));
    expect(ask.mock.calls).toEqual([[1]]);
  });

  it("shows the day that is looked at, with its own busiest hour", () => {
    const take = vi.fn();
    render(<Clock days={DAYS} day={1} says={says} onSelect={take} />);
    const monday = screen.getByRole("button", { name: "Monday" });
    expect(monday).toHaveAttribute("aria-pressed", "true");
    expect(read()).toBe("09:0030 people, Monday");
    expect(screen.getByText(/The line is an average day/)).toBeVisible();
    fireEvent.click(picture(), at(240, 80));
    expect(take).toHaveBeenCalledWith({ day: 1, hour: 12 });
  });

  it("leaves out a day that nobody knows yet", () => {
    render(<Clock days={DAYS} says={says} />);
    const names = screen
      .getAllByRole("button")
      .map(({ textContent }) => textContent);
    expect(names).toEqual(["All week", "Monday"]);
  });
});
