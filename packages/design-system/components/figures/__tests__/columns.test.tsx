import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { withBox } from "../../../test/box";
import { Columns } from "../Columns";

const DAYS = [300, 60, 0, 40].map((value, i) => ({
  name: `${i + 1}`,
  value,
}));
const MONTH = Array.from({ length: 31 }, (_, i) => ({
  name: `${i + 1}`,
  value: 1000 - 30 * i,
}));
const texts = () =>
  screen.getAllByRole("listitem").map(({ textContent }) => textContent);
const visible = () =>
  screen
    .getAllByRole("listitem")
    .flatMap((item) => [...item.querySelectorAll("b")])
    .filter((number) => !number.classList.contains("sr-only"))
    .map(({ textContent }) => textContent);

describe("Columns", () => {
  withBox(1000, 400);

  it("says how many there are at each step, and their share", () => {
    render(<Columns rows={DAYS} scale="Days" />);
    expect(texts()).toEqual(["30075%1", "6015%2", "00%3", "4010%4"]);
  });

  it("draws each one against the highest", () => {
    const { container } = render(<Columns rows={DAYS} scale="Days" />);
    const heights = [...container.querySelectorAll("i")].map((bar) =>
      Number(bar.style.getPropertyValue("--share")),
    );
    expect(heights).toEqual([1, 0.2, 0, expect.closeTo(0.133)]);
  });

  it("names the scale under them", () => {
    render(<Columns rows={DAYS} scale="Days" />);
    expect(screen.getByText("Days")).toBeInTheDocument();
  });
});

describe("Columns on a phone", () => {
  withBox(358, 420);

  it("writes only the number of the highest, or of the one that is touched", () => {
    render(<Columns rows={MONTH} scale="Days" />);
    expect(visible()).toEqual(["1,000"]);
    fireEvent.pointerEnter(screen.getAllByRole("listitem")[9]);
    expect(visible()).toEqual(["730"]);
  });
});
