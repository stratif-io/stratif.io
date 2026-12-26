import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  Thread,
  ThreadLine,
  type ThreadLineProps,
  type ThreadPart,
} from "../Thread";

const part = (name: string, value: number, more = {}): ThreadPart => ({
  id: name,
  name,
  rest: `Not in ${name}`,
  value,
  ...more,
});
const nothing = () => {};
const line = (given: Partial<ThreadLineProps> = {}): ThreadLineProps => ({
  value: 500,
  said: "of them came in May",
  looks: [
    { id: "events", name: "Events" },
    { id: "country", name: "Country" },
  ],
  look: "country",
  onLook: nothing,
  finding: "70% were in Iceland, against 15% in the other months",
  parts: [part("Iceland", 350, { hot: true }), part("France", 30)],
  onKeep: nothing,
  onResume: nothing,
  ...given,
});
const show = (...lines: Partial<ThreadLineProps>[]) =>
  render(
    <Thread>
      {lines.map((one, i) => (
        <ThreadLine key={i} {...line(one)} />
      ))}
    </Thread>,
  );
const lineOf = (number: string) =>
  within(screen.getByText(number).closest("li")!);
const button = (name: string | RegExp) => screen.getByRole("button", { name });

describe("Thread", () => {
  it("says how many, who they are, and what stands out", () => {
    show({});
    expect(screen.getByText("500")).toBeVisible();
    expect(screen.getByText("of them came in May")).toBeVisible();
    expect(screen.getByText(/^70% were in Iceland/)).toBeVisible();
    expect(button("Iceland: 350, 70%")).toBeVisible();
  });

  it("keeps the people of a row, or all the others", async () => {
    const onKeep = vi.fn();
    show({ onKeep });
    await userEvent.click(button(/^Iceland/));
    await userEvent.click(button("without Iceland"));
    expect(onKeep.mock.calls).toEqual([
      ["Iceland", false],
      ["Iceland", true],
    ]);
  });

  it("can add a word about the rows, as long as they are there", () => {
    const note = "Some of them are in several rows.";
    show({ note }, { note, kept: { id: "Iceland", value: 350 } });
    expect(screen.getAllByText(note)).toHaveLength(1);
  });

  it.each([
    ["everybody is there", part("Linux", 500)],
    ["the others have a row", part("Linux", 12, { rest: undefined })],
  ])("offers no one else when %s", (_, only) => {
    show({ parts: [only] });
    expect(screen.queryByRole("button", { name: /^without/ })).toBeNull();
  });

  it("opens another look, with the arrows too", async () => {
    const onLook = vi.fn();
    show({ onLook });
    const looks = within(screen.getByRole("tablist"));
    expect(looks.getByRole("tab", { name: "Country" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await userEvent.click(looks.getByRole("tab", { name: "Events" }));
    await userEvent.keyboard("{ArrowRight}");
    expect(onLook.mock.calls).toEqual([["events"], ["country"]]);
  });

  it("folds a line that another one follows, around the row they share", async () => {
    const onResume = vi.fn();
    show(
      { kept: { id: "Iceland", value: 350 }, onResume },
      { value: 350, said: "of them were in Iceland" },
    );
    const folded = lineOf("500");
    expect(folded.queryByRole("tablist")).toBeNull();
    expect(folded.getByText("Iceland")).toBeVisible();
    expect(folded.queryByRole("button", { name: /^France/ })).toBeNull();
    await userEvent.click(folded.getByRole("button", { name: "Reopen" }));
    expect(onResume).toHaveBeenCalled();
  });

  it("says who left, when it goes on without them", () => {
    show({ kept: { id: "Iceland", value: 150, isRest: true } }, { value: 150 });
    const row = lineOf("500").getByText("Not in Iceland").parentElement;
    expect(row).toHaveTextContent("Not in Iceland15030%");
  });

  it("goes to the people that the line has left out", async () => {
    const onSelect = vi.fn();
    show({ others: { label: "The 2,500 others", onSelect } });
    await userEvent.click(button("The 2,500 others"));
    expect(onSelect).toHaveBeenCalled();
  });

  it("starts with the first rows of a long list", async () => {
    show({
      parts: Array.from({ length: 12 }, (_, i) => part(`C${i}`, 50 - i)),
    });
    expect(screen.queryByText("C8")).toBeNull();
    await userEvent.click(button("See 4 more"));
    expect(screen.getByText("C11")).toBeVisible();
  });

  it("always has the row that ends a list", () => {
    const parts = Array.from({ length: 12 }, (_, i) => part(`C${i}`, 50 - i));
    show({ parts: [...parts, part("Nothing else", 90, { isLast: true })] });
    expect(screen.getByText("Nothing else")).toBeVisible();
    expect(screen.queryByText("C7")).toBeNull();
    expect(button("See 5 more")).toBeVisible();
  });

  it("leaves its rows to a figure, but the one that is kept", () => {
    const figure = <p>A hill</p>;
    const { rerender } = show({ figure });
    expect(screen.getByText("A hill")).toBeVisible();
    expect(screen.queryByRole("button", { name: /^Iceland/ })).toBeNull();
    const kept = { id: "Iceland", value: 350 };
    rerender(
      <Thread>
        <ThreadLine {...line({ figure, kept })} />
      </Thread>,
    );
    expect(screen.getByText("Iceland")).toBeVisible();
  });

  it("waits for what it does not know yet", () => {
    show({ value: null, finding: null, parts: null });
    expect(screen.getByText("of them came in May")).toBeVisible();
    expect(screen.getByText("Asking your warehouse")).toBeInTheDocument();
  });
});
