import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { withBox } from "../../../test/box";
import { Life } from "../Life";
import { YearStrip } from "../YearStrip";

describe("YearStrip", () => {
  withBox(600, 104);

  const strip = (from: number, to: number) => {
    const onChange = vi.fn();
    render(
      <YearStrip
        values={[1, 2, 3, 4, 5, 6, 7, 8]}
        days={56}
        from={from}
        to={to}
        marks={[{ at: 10, label: "Nov" }]}
        onChange={onChange}
      />,
    );
    screen.getByRole("group").focus();
    return onChange;
  };

  it("moves the window by one week with the arrows", async () => {
    const onChange = strip(28, 55);
    await userEvent.keyboard("{ArrowLeft}");
    expect(onChange).toHaveBeenCalledWith(21, 48, true);
  });

  it("changes its end with Shift", async () => {
    const onChange = strip(28, 48);
    await userEvent.keyboard("{Shift>}{ArrowRight}{/Shift}");
    expect(onChange).toHaveBeenCalledWith(28, 55, true);
  });

  it("can be pulled by each of its sides, however short it is", () => {
    render(
      <YearStrip
        values={Array(52).fill(5)}
        days={364}
        from={350}
        to={356}
        marks={[]}
        onChange={vi.fn()}
      />,
    );
    const [start, end] = ["start", "end"].map((side) => {
      const grip = document.querySelector(`[data-grip=${side}]`)!;
      const [x, width] = ["x", "width"].map((name) =>
        Number(grip.getAttribute(name)),
      );
      return { left: x, right: x + width };
    });
    expect(start.right).toBeLessThanOrEqual(end.left);
  });

  it("stays inside what it shows", async () => {
    const onChange = strip(28, 55);
    await userEvent.keyboard("{ArrowRight}");
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("Life", () => {
  withBox(900, 72);

  it("names the moments that count", () => {
    render(
      <Life
        fill={() => "teal"}
        events={[
          { at: 0, name: "Signed up", label: "Signed up, Sep 14" },
          { at: 500, name: "Page viewed" },
          { at: 1000, name: "Upgraded plan", label: "Upgraded plan, Oct 2" },
        ]}
      />,
    );
    expect(
      screen.getAllByText(/,/).map((element) => element.textContent),
    ).toEqual(["Signed up, Sep 14", "Upgraded plan, Oct 2"]);
  });

  it("draws each moment two pixels wide, inside its box", () => {
    const events = [0, 500, 1000].map((at) => ({ at, name: "Page viewed" }));
    const { container } = render(<Life fill={() => "teal"} events={events} />);
    const drawn = [...container.querySelectorAll("rect")].map((line) => ({
      x: Number(line.getAttribute("x")),
      width: Number(line.getAttribute("width")),
    }));
    expect(drawn).toEqual([
      { x: 8, width: 2 },
      { x: 449, width: 2 },
      { x: 890, width: 2 },
    ]);
  });
});
