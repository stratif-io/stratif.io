import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { withBox } from "../../../test/box";
import { Hill, type HillPoint } from "../Hill";

const MONTHS = [
  ["June", 60],
  ["July", 90],
  ["August", 0],
  ["November", 160],
].map(([name, value]): HillPoint => ({
  id: String(name),
  name: String(name),
  short: String(name).slice(0, 3),
  value: Number(value),
}));
const DAYS = Array.from({ length: 31 }, (_, i): HillPoint => ({
  id: `${i + 1}`,
  name: `Dec ${i + 1}`,
  short: `${i + 1}`,
  value: 1000 - 30 * i,
}));
const nothing = () => {};
const buttons = () => screen.getAllByRole("button");
const written = () => buttons().map(({ textContent }) => textContent);

describe("Hill", () => {
  withBox(800, 200);

  it("is a number for each period, and a click takes its people", async () => {
    const onSelect = vi.fn();
    render(<Hill points={MONTHS} onSelect={onSelect} />);
    expect(written()).toEqual(["60Jun", "90Jul", "Aug", "160Nov"]);
    await userEvent.click(screen.getByRole("button", { name: "July: 90" }));
    expect(onSelect).toHaveBeenCalledWith("July");
  });

  it("has nobody to take where there is nobody", () => {
    render(<Hill points={MONTHS} onSelect={nothing} />);
    expect(screen.getByRole("button", { name: "August: 0" })).toBeDisabled();
  });

  it("draws one line through every point", () => {
    const { container } = render(<Hill points={MONTHS} onSelect={nothing} />);
    const [hill] = container.querySelectorAll("path");
    expect(hill.getAttribute("d")).toContain("700 28");
  });
});

describe("Hill on a phone", () => {
  withBox(320, 200);

  it("writes the highest number, or the one that is touched", () => {
    render(<Hill points={DAYS} onSelect={nothing} />);
    const numbers = () =>
      buttons().flatMap((one) => one.querySelector("b")?.textContent ?? []);
    expect(numbers()).toEqual(["1,000"]);
    fireEvent.pointerEnter(buttons()[9]);
    expect(numbers()).toEqual(["730"]);
    expect(buttons()[9]).toHaveTextContent("Dec 10");
  });
});
