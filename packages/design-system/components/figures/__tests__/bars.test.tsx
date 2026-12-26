import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Bars } from "../Bars";

const heads = ["New people", "Then did it", "Share"];
const rows = [
  { name: "no referrer", values: [600, 42], numbers: ["600", "42", "7%"] },
  { name: "github.com", values: [150, 30], numbers: ["150", "30", "20%"] },
];
const cells = (row: HTMLElement) =>
  [
    ...within(row).queryAllByRole("rowheader"),
    ...within(row).getAllByRole("cell"),
  ].map(({ textContent }) => textContent);

describe("Bars", () => {
  it("is a table of numbers, with a line for each value", () => {
    render(<Bars name="referrer" heads={heads} rows={rows} />);
    expect(
      screen.getAllByRole("columnheader").map((head) => head.textContent),
    ).toEqual(["referrer", ...heads]);
    expect(screen.getAllByRole("row").slice(1).map(cells)).toEqual([
      ["no referrer", "600", "42", "7%"],
      ["github.com", "150", "30", "20%"],
    ]);
  });

  it("draws the first two numbers against the highest of all", () => {
    render(<Bars name="referrer" heads={heads} rows={rows} />);
    const [, first, second] = screen.getAllByRole("row");
    const widths = (row: HTMLElement) =>
      [...row.querySelectorAll("i")].map((bar) => bar.style.width);
    expect([widths(first), widths(second)]).toEqual([
      ["100%", "7%"],
      ["25%", "5%"],
    ]);
  });

  it("draws a number that has nothing to compare with as a result", () => {
    const bars = (values: number[]) => {
      const row = { name: "google", values, numbers: ["600", "42"] };
      const { container } = render(
        <Bars name="referrer" heads={["New", "Did it"]} rows={[row]} />,
      );
      return [...container.querySelectorAll("tbody i")].map(
        ({ className }) => className,
      );
    };
    const [, result] = bars([600, 42]);
    expect(bars([600])).toEqual([result]);
  });

  it("shows in the head of a number the colour of its bar", () => {
    render(<Bars name="referrer" heads={heads} rows={rows} />);
    const hasColour = screen
      .getAllByRole("columnheader")
      .map((head) => head.querySelector("i") !== null);
    expect(hasColour).toEqual([false, true, true, false]);
  });

  it("takes the people behind the numbers that have some", async () => {
    const [come, reach] = [vi.fn(), vi.fn()];
    const numbers = [
      { text: "150", onSelect: come },
      { text: "30", onSelect: reach },
      "20%",
    ];
    render(
      <Bars name="referrer" heads={heads} rows={[{ ...rows[1], numbers }]} />,
    );
    expect(cells(screen.getAllByRole("row")[1])).toEqual([
      "github.com",
      "150",
      "30",
      "20%",
    ]);
    await userEvent.click(screen.getByRole("button", { name: "30" }));
    expect([come, reach].map((one) => one.mock.calls.length)).toEqual([0, 1]);
    // The bar is a larger target for the first one.
    await userEvent.click(screen.getByRole("rowheader"));
    expect(come).toHaveBeenCalledOnce();
  });

  it("shows what a value looks like", () => {
    const row = { ...rows[1], icon: "logos/github" as const };
    render(<Bars name="referrer" heads={heads} rows={[row]} />);
    const logo = screen.getByRole("rowheader").querySelector("img");
    expect(logo).toHaveAttribute("src", expect.stringContaining("github.svg"));
  });
});
