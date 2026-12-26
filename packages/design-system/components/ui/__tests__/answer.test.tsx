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
    const { container } = render(<Answer title="4,363 events" />);
    expect(container.querySelector("p")).toHaveClass("desk:min-h-[1lh]");
  });

  it("keeps its place until it is known", () => {
    render(<Answer title={null} />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Asking your warehouse",
    );
  });
});
