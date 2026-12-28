import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Chapter, Chapters, Habit } from "../story";

const record = {
  title: "September, the record",
  says: [
    { text: "540 people", onSelect: vi.fn() },
    ", 35% more than in August.",
  ],
  adds: [{ text: "80 of them", onSelect: vi.fn() }, " were in Iceland."],
};

describe("Chapters", () => {
  it("tells what happened, one moment after the other", () => {
    render(
      <Chapters label="What happened">
        <Chapter title="March, the calm" says={["About 140 people."]} />
        <Chapter {...record} />
      </Chapters>,
    );
    expect(screen.getByRole("list", { name: "What happened" })).toBeVisible();
    expect(
      screen.getAllByRole("listitem").map(({ textContent }) => textContent),
    ).toEqual([
      "March, the calmAbout 140 people.",
      "September, the record540 people: follow them, 35% more than in August. 80 of them: follow them were in Iceland.",
    ]);
  });

  it("goes from a number to its people", async () => {
    render(<Chapter {...record} />);
    await userEvent.click(screen.getByRole("button", { name: /^80 of them/ }));
    expect(record.adds[0]).toHaveProperty("onSelect.mock.calls.length", 1);
    expect(record.says[0]).toHaveProperty("onSelect.mock.calls.length", 0);
  });

  it("says that it is read, with the pointer or the keyboard", async () => {
    const onLight = vi.fn();
    render(<Chapter {...record} onLight={onLight} />);
    await userEvent.hover(screen.getByRole("listitem"));
    await userEvent.unhover(screen.getByRole("listitem"));
    await userEvent.tab();
    expect(onLight.mock.calls).toEqual([[true], [false], [true]]);
  });

  it("lights up when it is read on the curve", () => {
    const { rerender } = render(<Chapter {...record} />);
    const title = screen.getByRole("heading", { name: record.title });
    expect(title).not.toHaveClass("text-data");
    rerender(<Chapter {...record} lit />);
    expect(title).toHaveClass("text-data");
  });

  it("waits for the warehouse", () => {
    render(<Chapters label="What happened" />);
    expect(screen.getByText("Asking your warehouse")).toBeInTheDocument();
    expect(screen.queryByRole("list")).toBeNull();
  });
});

describe("Habit", () => {
  it("says what people do, with the way to them", async () => {
    const onSelect = vi.fn();
    render(
      <Habit says={["Half of them left: ", { text: "80 people", onSelect }]} />,
    );
    await userEvent.click(screen.getByRole("button", { name: /^80 people/ }));
    expect(onSelect).toHaveBeenCalledOnce();
  });

  it("keeps a comma with the number before it, on the same line", () => {
    const them = { text: "80 people", onSelect: vi.fn() };
    render(
      <Habit says={["Of these ", them, ", half left. ", them, " came."]} />,
    );
    expect(screen.getByRole("paragraph")).toHaveTextContent(
      "Of these 80 people: follow them, half left. 80 people: follow them came.",
    );
    const [first, second] = screen.getAllByRole("button");
    expect(first.parentElement).toHaveTextContent(/^80 people: follow them,$/);
    expect(first.parentElement).toHaveClass("whitespace-nowrap");
    expect(second.parentElement).toHaveTextContent(/follow them$/);
  });

  it("leads to the next question, when no number in it is one of people", async () => {
    const next = { label: "See where people come from", onSelect: vi.fn() };
    render(<Habit says={["28 people a week come from ads."]} next={next} />);
    expect(screen.getByRole("paragraph")).toHaveTextContent(
      "28 people a week come from ads. See where people come from",
    );
    await userEvent.click(screen.getByRole("button", { name: next.label }));
    expect(next.onSelect).toHaveBeenCalledOnce();
  });
});
