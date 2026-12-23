import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { withBox } from "../../../test/box";
import { Layers } from "../Layers";

const figure = (more: Partial<React.ComponentProps<typeof Layers>> = {}) =>
  render(
    <Layers
      layers={[
        { name: "Page viewed", values: [100, 200, 300], fill: "teal" },
        { name: "Signed up", values: [10, 20, 30], fill: "navy" },
      ]}
      labels={["week of Sep 14", "week of Sep 21", "week of Sep 28"]}
      ticks={["Sep 14", "Sep 21", "Sep 28"]}
      unit="events"
      {...more}
    />,
  );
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

  it("points at the thing to look at", () => {
    figure({ mark: { at: 1, text: "+100% in one week" } });
    expect(screen.getByText("+100% in one week")).toBeInTheDocument();
  });

  it("says when the last period is not over", () => {
    figure({ open: { first: false, last: true, isNow: true } });
    expect(screen.getByText("not over yet")).toBeInTheDocument();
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

  it("leaves out those that a flag would cross", () => {
    const days = Array.from({ length: 25 }, (_, i) => `Dec ${i + 1}`);
    const values = days.map((_, i) => (i + 1) * 100);
    figure({
      layers: [{ name: "Page viewed", values, fill: "teal" }],
      labels: days,
      ticks: days,
      mark: { at: 1, text: "+100% in one day" },
    });
    const numbers = ["1,000", "2,000"].map((one) => screen.queryByText(one));
    expect(numbers).toEqual([null, expect.any(Element)]);
  });
});
