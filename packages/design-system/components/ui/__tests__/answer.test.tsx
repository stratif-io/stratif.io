import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Answer } from "../answer";

describe("Answer", () => {
  it("is the title of the page", () => {
    render(<Answer title="7,520 people" detail="308,677 events." />);
    expect([
      screen.getByRole("heading", { level: 1 }).textContent,
      screen.getByRole("paragraph").textContent?.trim(),
    ]).toEqual(["7,520 people", "308,677 events."]);
  });

  it("leads to the next question", async () => {
    const onSelect = vi.fn();
    render(
      <Answer
        title="7,520 people"
        next={{ label: "See that week day by day", onSelect }}
      />,
    );
    await userEvent.click(
      screen.getByRole("button", { name: "See that week day by day" }),
    );
    expect(onSelect).toHaveBeenCalledOnce();
  });

  it.each([
    ["See that week day by day", "y by day"],
    ["See them week by week", "by week"],
    ["See their ways to “an_event_with_a_very_long_name”", "ng_name”"],
    ["Again", "Again"],
  ])("keeps the arrow of a link with its last letters: %s", (label, end) => {
    const next = { label, onSelect: vi.fn() };
    const { container } = render(<Answer title="7,520 people" next={next} />);
    const last = container.querySelector("svg")?.parentElement;
    expect(last?.textContent).toBe(end);
    expect(last).toHaveClass("whitespace-nowrap");
    expect(screen.getByRole("button", { name: label })).toBeInTheDocument();
  });

  it("can be read in several ways", async () => {
    const onView = vi.fn();
    render(
      <Answer
        title="7,520 people"
        views={["chart", "table", "sql"]}
        view="chart"
        onView={onView}
      />,
    );
    await userEvent.click(screen.getByRole("radio", { name: "SQL" }));
    expect(onView).toHaveBeenCalledWith("sql");
  });

  it("keeps the line of the details when there are none: the figure under it stays there", () => {
    const { container } = render(<Answer title="7,520 people" />);
    expect(container.querySelector("p")?.parentElement).toHaveClass(
      "desk:min-h-[1lh]",
    );
  });

  it("keeps its place until it is known", () => {
    render(<Answer title={null} />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Asking your warehouse",
    );
  });

  it("says what goes on until it is known", () => {
    render(<Answer title={null} waiting="2 of 5 answers" />);
    expect(screen.getByText("2 of 5 answers")).toBeInTheDocument();
  });

  it("says it too while it answers the question before, and not after", () => {
    const answer = { title: "7,520 people", waiting: "2 of 5 answers" };
    const { rerender } = render(<Answer {...answer} old />);
    expect(screen.getByText("2 of 5 answers")).toBeInTheDocument();
    rerender(<Answer {...answer} />);
    expect(screen.queryByText("2 of 5 answers")).not.toBeInTheDocument();
  });
});
