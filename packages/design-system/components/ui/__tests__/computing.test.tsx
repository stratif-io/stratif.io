import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Computing } from "../computing";

const story = {
  ...{ asked: 7, answered: 3, running: 2 },
  names: ["Visits", "Story"],
  since: 0,
};
const one = { asked: 1, answered: 0, running: 1, since: 0 };

afterEach(() => vi.useRealTimers());

describe("Computing", () => {
  it("says how many answers there are, and what is being computed", () => {
    vi.useFakeTimers({ now: 400 });
    const { container } = render(<Computing {...story} />);
    expect(container).toHaveTextContent(
      "3 of 7 answers. Computing Visits, Story",
    );
    expect(screen.getByRole("progressbar")).toHaveAttribute(
      "aria-valuetext",
      "3 of 7 answers",
    );
  });

  it("has a bead for each answer: it is there, it is being computed, or it waits", () => {
    const { container } = render(<Computing {...story} />);
    expect(
      [...container.querySelectorAll("i")].map(({ dataset }) => dataset.state),
    ).toEqual(["there", "there", "there", "now", "now", "later", "later"]);
  });

  it("counts the seconds: something goes on", () => {
    vi.useFakeTimers({ now: 400 });
    const { container } = render(<Computing {...story} />);
    act(() => vi.advanceTimersByTime(4000));
    expect(container).toHaveTextContent("3 of 7 answers in 4 s.");
  });

  it("names nothing when it is only about menus", () => {
    vi.useFakeTimers({ now: 400 });
    const { container } = render(<Computing {...story} names={[]} />);
    expect(container).toHaveTextContent(/^3 of 7 answers$/);
  });

  it("says a single answer as one", () => {
    vi.useFakeTimers({ now: 2100 });
    const { container, rerender } = render(
      <Computing {...one} names={["Funnel"]} />,
    );
    expect(container).toHaveTextContent(/^Computing Funnel for 2 s$/);
    rerender(<Computing {...one} names={[]} />);
    expect(container).toHaveTextContent(/^Computing for 2 s$/);
  });

  it("is silent when nothing was asked", () => {
    const { container } = render(
      <Computing {...story} asked={0} answered={0} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
