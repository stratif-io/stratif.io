import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { wait, withMotion } from "../../../test/motion";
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
const thread = (...lines: Partial<ThreadLineProps>[]) => (
  <Thread>
    {lines.map((one, i) => (
      <ThreadLine key={i} {...line(one)} />
    ))}
  </Thread>
);
const show = (...lines: Partial<ThreadLineProps>[]) => render(thread(...lines));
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

  it("shows the first rows only of another list, whatever was asked of this one", async () => {
    const parts = Array.from({ length: 12 }, (_, i) => part(`C${i}`, 50 - i));
    const { rerender } = show({ parts });
    await userEvent.click(button("See 4 more"));
    expect(screen.queryByRole("button", { name: /more$/ })).toBeNull();
    rerender(thread({ parts, said: "of them did not come in May" }));
    expect(button("See 4 more")).toBeVisible();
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
    rerender(thread({ figure, kept }));
    expect(screen.getByText("Iceland")).toBeVisible();
  });

  it("waits for what it does not know yet", () => {
    show({ value: null, finding: null, parts: null });
    expect(screen.getByText("of them came in May")).toBeVisible();
    expect(screen.getByText("Asking your warehouse")).toBeInTheDocument();
    // Rows that say nothing yet are not read aloud: the only item is the line.
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
  });
});

describe("a line that changes", () => {
  withMotion();
  const change = (from: Partial<ThreadLineProps>) => {
    const { rerender } = show(from);
    return (to: Partial<ThreadLineProps>) =>
      rerender(thread({ ...from, ...to }));
  };
  const isGoing = (words: string | RegExp) =>
    screen.getByText(words).closest("[aria-hidden=true]") !== null;

  it("folds all that it said in one movement, then forgets it", () => {
    const words = ["Events", /^70% were/, "Some of them", "The 9 others"];
    const go = change({
      note: "Some of them",
      others: { label: "The 9 others", onSelect: nothing },
      parts: Array.from({ length: 12 }, (_, i) => part(`C${i}`, 50 - i)),
    });
    expect([...words, "See 4 more"].map(isGoing)).not.toContain(true);
    go({ finding: "", kept: { id: "C2", value: 48 } });
    expect([...words, "See 4 more", "C1"].map(isGoing)).not.toContain(false);
    wait(500);
    expect(words.flatMap((one) => screen.queryAllByText(one))).toEqual([]);
  });

  it("takes no click on what folds: a double click keeps one row, not two", () => {
    const go = change({});
    go({ finding: "", kept: { id: "Iceland", value: 350 } });
    const folds = [screen.getByText("France"), screen.getByText("Events")];
    for (const one of folds)
      expect(one.closest("[aria-hidden=true]")).toHaveClass(
        "pointer-events-none",
      );
  });

  it("goes to another look row by row, and folds those that are left", () => {
    const go = change({});
    const first = button(/^Iceland/);
    go({ look: "events", parts: [part("Signed up", 90)] });
    expect(button("Signed up: 90, 18%")).toBe(first);
    expect(isGoing("France")).toBe(true);
    wait(500);
    expect(screen.queryByText("France")).toBeNull();
  });

  it("leaves their length to the rows that fold", () => {
    const go = change({});
    const long = () =>
      screen.getByText("France").closest("button")!.querySelector("i")!.style
        .width;
    const before = long();
    go({ look: "events", parts: [part("Signed up", 90)] });
    expect(long()).toBe(before);
  });

  it("opens again from where it is, when it had only begun to fold", () => {
    const go = change({});
    const tab = screen.getByRole("tab", { name: "Events" });
    go({ kept: { id: "Iceland", value: 350 } });
    wait(200);
    go({});
    wait(500);
    expect(screen.getByRole("tab", { name: "Events" })).toBe(tab);
  });

  it("has a place for the rows that are on their way", () => {
    const go = change({ finding: null, parts: null });
    const [place] = screen
      .getByText("500")
      .closest("li")!
      .querySelectorAll("li");
    go({ finding: "", parts: [part("Iceland", 350)] });
    expect(place).toContainElement(button(/^Iceland/));
  });

  it("fills the row that is kept from its share, however small", () => {
    const go = change({
      value: 3500,
      parts: [{ id: "Malta", name: "Malta", value: 7 }],
    });
    go({ value: 3500, kept: { id: "Malta", value: 7 } });
    const row = screen.getByText("Malta").closest("div")!;
    expect(row.querySelector("i")!.style.getPropertyValue("--from")).toBe(
      "0.2%",
    );
  });

  it("empties the row that opens again, and draws the others from nothing", () => {
    const go = change({ kept: { id: "Iceland", value: 350 } });
    go({ kept: undefined });
    const drawnFrom = (name: RegExp) =>
      button(name).querySelector("i")!.style.getPropertyValue("--from");
    expect(drawnFrom(/^Iceland/)).toBe("100%");
    expect(drawnFrom(/^France/)).toBe("0%");
  });

  it("says who goes on before it knows how many they are", () => {
    const kept = { id: "Iceland", value: null };
    const go = change({ value: null, parts: [part("Iceland", 0)], kept });
    const fills = () =>
      screen.getByText("Iceland").parentElement!.querySelector("i");
    expect(fills()!.style.getPropertyValue("--from")).toBe("100%");
    expect(screen.queryByText("0")).toBeNull();
    go({ value: 500, kept: { ...kept, value: 350 } });
    expect(screen.getByText("70%")).toBeVisible();
    expect(fills()!.style.getPropertyValue("--from")).toBe("100%");
  });

  it("leaves where it is the row that goes on, when the others come late", () => {
    const go = change({
      parts: [part("France", 30)],
      kept: { id: "France", value: 30 },
    });
    const row = screen.getByText("France").closest("li");
    go({ parts: [part("Iceland", 350), part("France", 30)] });
    expect(screen.getByText("France").closest("li")).toBe(row);
  });

  it("folds the lines that a cut leaves out, under the one that opens again", () => {
    const kept = { id: "Iceland", value: 350 };
    const { rerender } = show({ kept }, { value: 350 });
    rerender(thread({}));
    const [list] = screen.getAllByRole("list");
    expect(list.nextElementSibling).toHaveTextContent(
      /^350of them came in May/,
    );
    wait(400);
    expect(screen.queryByText("350", { selector: "strong" })).toBeNull();
  });

  it("does not jump when the title above it takes one more line", () => {
    const page = document.documentElement;
    vi.spyOn(
      HTMLOListElement.prototype,
      "getBoundingClientRect",
    ).mockImplementation(function (this: Element) {
      const pushed = this.children.length > 1 ? 29 : 0;
      return { top: 100 + pushed - page.scrollTop } as DOMRect;
    });
    const { rerender } = show({});
    const kept = { id: "Iceland", value: 350 };
    rerender(thread({ kept }, { value: 350 }));
    expect(page.scrollTop).toBe(29);
    page.scrollTop = 0;
  });

  it("fills the row that goes on, from what it was of the others", () => {
    const go = change({});
    go({ kept: { id: "Iceland", value: 350 } });
    const fills = () =>
      screen
        .getByText("Iceland")
        .parentElement!.querySelector("i")!
        .style.getPropertyValue("--from");
    expect(fills()).toBe("70%");
    go({ kept: { id: "Iceland", value: 150, isRest: true } });
    expect(screen.getByText("Not in Iceland")).toBeVisible();
  });
});
