import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { FOLLOW } from "../../../lib/sew";
import { withBox } from "../../../test/box";
import { Beads } from "../Beads";

const KINDS = ["did one thing", "did more", "came back"];
const BY_COUNTRY = [
  { name: "France", counts: [300, 300, 100] },
  { name: "Spain", counts: [100, 60, 20] },
  { name: "Italy", counts: [52, 58, 0] },
  { name: "Peru", counts: [5, 0, 0] },
  { name: "Chile", counts: [0, 0, 5] },
];
const EVERYBODY = KINDS.map((name, i) => ({
  name,
  counts: [457, 418, 125].map((count, kind) => (kind === i ? count : 0)),
}));
const circles = () => [...document.querySelectorAll("circle")];
const faded = () => circles().filter((bead) => bead.matches("[data-far=true]"));
const legend = () => [
  screen.getByText(/^Out of/).textContent,
  ...screen.getAllByRole("listitem").map(({ textContent }) => textContent),
];

it("waits for its size", () => {
  render(<Beads kinds={KINDS} packs={BY_COUNTRY} />);
  expect(circles()).toEqual([]);
});

describe("Beads", () => {
  withBox(900, 300);

  it("draws a hundred people, and says how many are in each pack", () => {
    render(<Beads kinds={KINDS} packs={BY_COUNTRY} />);
    expect(circles()).toHaveLength(100);
    expect(
      screen.getByRole("img", {
        name: "France: 70 of 100 people, 30 did one thing, 30 did more, 10 came back",
      }),
    ).toHaveTextContent("70France");
    expect(legend()).toEqual([
      "Out of 100 people:",
      "46 did one thing",
      "42 did more",
      "12 came back",
    ]);
  });

  it("puts together those who are too few to be seen", () => {
    render(<Beads kinds={KINDS} packs={BY_COUNTRY} />);
    const names = screen
      .getAllByRole("img")
      .map(({ textContent }) => textContent);
    expect(names).toEqual(["70France", "18Spain", "11Italy", "1others"]);
  });

  it("gives the numbers of the pack under the pointer", () => {
    render(<Beads kinds={KINDS} packs={BY_COUNTRY} />);
    const spain = screen.getByRole("img", { name: /^Spain/ });
    expect(faded()).toEqual([]);
    fireEvent.pointerEnter(spain);
    expect(legend()).toEqual([
      "Out of 18 people:",
      "10 did one thing",
      "6 did more",
      "2 came back",
    ]);
    expect(faded()).toHaveLength(82);
    fireEvent.pointerLeave(spain);
    expect(legend()[0]).toBe("Out of 100 people:");
  });

  it("forgets the pack under the pointer when the question changes", () => {
    const { rerender } = render(<Beads kinds={KINDS} packs={BY_COUNTRY} />);
    fireEvent.pointerEnter(screen.getByRole("img", { name: /^Italy/ }));
    expect(faded()).toHaveLength(89);
    const devices = [
      { name: "laptop", counts: [300, 300, 100] },
      { name: "phone", counts: [157, 118, 25] },
    ];
    rerender(<Beads kinds={KINDS} packs={devices} />);
    expect(faded()).toEqual([]);
    expect(legend()[0]).toBe("Out of 100 people:");
  });

  it("opens the people of a pack, but not those who have none", async () => {
    const open = vi.fn();
    const packs = BY_COUNTRY.map((pack) => ({
      ...pack,
      onSelect: () => open(pack.name),
    }));
    render(<Beads kinds={KINDS} packs={packs} />);
    await userEvent.tab();
    const france = screen.getByRole("button", { name: /^France/ });
    expect(france).toHaveFocus();
    expect(france).toHaveAttribute("title", FOLLOW);
    expect(legend()[0]).toBe("Out of 70 people:");
    await userEvent.keyboard("{Enter}");
    expect(open).toHaveBeenCalledWith("France");
    expect(screen.queryByRole("button", { name: /others/ })).toBeNull();
    await userEvent.tab({ shift: true });
    expect(legend()[0]).toBe("Out of 100 people:");
  });

  it("moves the same people when the question changes", () => {
    const { rerender } = render(<Beads kinds={KINDS} packs={EVERYBODY} />);
    const before = circles();
    const places = before.map(({ style }) => style.transform);
    rerender(<Beads kinds={KINDS} packs={BY_COUNTRY} />);
    expect(circles()).toEqual(before);
    expect(circles().map(({ style }) => style.transform)).not.toEqual(places);
  });

  it("does not say the same numbers twice", () => {
    render(<Beads kinds={KINDS} packs={EVERYBODY} />);
    expect(screen.getAllByRole("img")).toHaveLength(3);
    expect(screen.queryAllByRole("listitem")).toEqual([]);
  });

  it("counts those who have no name of their own with the others", () => {
    const packs = BY_COUNTRY.slice(0, 2);
    render(<Beads kinds={KINDS} packs={packs} rest={[100, 0, 0]} />);
    expect(screen.getAllByRole("img")[2]).toHaveTextContent("10others");
  });

  it("does not say that nobody did what a few people did", () => {
    const packs = [
      { name: "did one thing", counts: [2, 0, 0] },
      { name: "did more", counts: [0, 4998, 0] },
      { name: "came back", counts: [0, 0, 0] },
    ];
    render(<Beads kinds={KINDS} packs={packs} />);
    const numbers = screen.getAllByRole("img").map((pack) => pack.textContent);
    expect(numbers).toEqual(["<1did one thing", "100did more", "0came back"]);
    expect(
      screen.getByRole("img", { name: "did one thing: <1 of 100 people" }),
    ).toBeVisible();
  });

  it("says what everybody did, for a pack that is too small for a bead", () => {
    const packs = [
      { name: "France", counts: [4998, 0, 0] },
      { name: "Spain", counts: [0, 2, 0] },
    ];
    render(<Beads kinds={KINDS} packs={packs} />);
    const spain = screen.getByRole("img", { name: "Spain: <1 of 100 people" });
    fireEvent.pointerEnter(spain);
    expect(legend().slice(0, 2)).toEqual([
      "Out of 100 people:",
      "100 did one thing",
    ]);
  });

  it("knows one person from several", () => {
    render(
      <Beads kinds={KINDS} packs={[{ name: "France", counts: [1, 0, 0] }]} />,
    );
    expect(legend()[0]).toBe("Out of 1 person:");
  });

  it("says that a bead is one person, when they are few", () => {
    const packs = [{ name: "France", counts: [3, 1, 0] }];
    render(<Beads kinds={KINDS} packs={packs} />);
    expect(circles()).toHaveLength(4);
    expect(
      screen.getByRole("img", { name: /^France: 4 of 4 people/ }),
    ).toBeVisible();
  });
});
