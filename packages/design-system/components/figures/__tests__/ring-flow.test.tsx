import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { withBox } from "../../../test/box";
import { wait, withMotion } from "../../../test/motion";
import { colourAt } from "../../../lib/tones";
import { RingFlow, type RingFlowProps } from "../RingFlow";

const STEPS = [
  { name: "Added to cart" },
  { name: "Opened checkout" },
  { name: "Paid" },
];
const GROUPS = [
  { name: "iPhone", fill: "indigo", users: [400, 160, 40] },
  { name: "Android", fill: "green", users: [300, 180, 90] },
  { name: "Mac", fill: "blue", users: [100, 60, 30] },
];
const WHOLE = "hsl(var(--data))";
const drawn = (more: Partial<RingFlowProps> = {}) => (
  <RingFlow steps={STEPS} groups={GROUPS} onChoose={() => {}} {...more} />
);
const figure = (more?: Partial<RingFlowProps>) => render(drawn(more));

const texts = (all: HTMLElement[]) => all.map((one) => one.textContent);
const steps = () => texts(screen.getAllByRole("listitem"));
const groups = () => {
  const choice = screen.getByRole("radiogroup", { name: "Go all the way" });
  return within(choice).getAllByRole("radio");
};
const partsOf = (fill: string) =>
  [...document.querySelectorAll<SVGPathElement>("path")].filter(
    (path) => path.style.fill === fill && path.querySelector("title"),
  );
const TEN = Array.from({ length: 10 }, (_, i) => ({
  name: `Plan ${"ABCDEFGHIJ"[i]}`,
  fill: "grey",
  users: [100 - i, 50, 10],
}));

it("waits for its size", () => {
  figure();
  expect(screen.queryAllByRole("listitem")).toEqual([]);
});

describe("RingFlow", () => {
  withBox(1100, 460);

  it("says how many people did each step, and how many go on to the next", () => {
    figure();
    expect(steps()).toEqual([
      "Added to cart800people",
      "Opened checkout40050%of “Added to cart”",
      "Paid16040%of “Opened checkout”",
    ]);
  });

  it("says how many people of each group go all the way", () => {
    figure();
    expect(texts(groups())).toEqual([
      "Everybody20%",
      "iPhone10%",
      "Android30%",
      "Mac30%",
    ]);
    expect(groups()[0]).toBeChecked();
  });

  it("has a part of each ring for each group, that says how many they are", () => {
    figure();
    const parts = GROUPS.map(({ fill }) => partsOf(fill));
    expect(parts.map((all) => all.length)).toEqual([3, 3, 3]);
    expect(parts[0].map((part) => part.textContent)).toEqual([
      "iPhone: 400 of 800",
      "iPhone: 160 of 400",
      "iPhone: 40 of 160",
    ]);
  });

  it("has no part of a ring for a group that nobody has there", () => {
    const [iphone, android] = GROUPS;
    figure({ groups: [iphone, { ...android, users: [300, 180, 0] }] });
    expect(partsOf("green")).toHaveLength(2);
  });

  it("is grey where nobody is", () => {
    figure({ groups: GROUPS.map((one) => ({ ...one, users: [9, 9, 0] })) });
    const greys = [...document.querySelectorAll("path.fill-muted")];
    expect(greys.map((path) => path.getAttribute("fill-opacity"))).toEqual([
      "0",
      "0",
      "1",
    ]);
  });

  it("says that nobody goes all the way when nobody starts", () => {
    figure({ groups: GROUPS.map((one) => ({ ...one, users: [0, 0, 0] })) });
    expect(texts(groups())[1]).toBe("iPhone0%");
  });

  it("has a ring for each time that the same event is a step", () => {
    const warned = vi.spyOn(console, "error");
    figure({ steps: [STEPS[0], STEPS[0], STEPS[2]] });
    expect(steps().map((text) => text?.replace(/\d.*/, ""))).toEqual([
      "Added to cart",
      "Added to cart",
      "Paid",
    ]);
    expect(warned).not.toHaveBeenCalled();
    warned.mockRestore();
  });

  it("looks at a group next to the others", () => {
    figure({ chosen: "iPhone" });
    expect(steps()).toEqual([
      "Added to cart400of 800",
      "Opened checkout160of 40040%of “Added to cart”, against 60% of the othersvs 60%",
      "Paid40of 16025%of “Opened checkout”, against 50% of the othersvs 50%",
    ]);
    // Those who hear it have the whole sentence.
    expect(screen.getByText("vs 60%")).toHaveAttribute("aria-hidden");
    expect(groups()[1]).toBeChecked();
  });

  it("has nobody to compare it with where the others are not", () => {
    const [iphone, android] = GROUPS;
    const alone = [iphone, { ...android, users: [300, 0, 0] }];
    figure({ groups: alone, chosen: "iPhone" });
    expect(screen.getAllByText(/^vs /)).toHaveLength(1);
    expect(steps()[2]).toBe("Paid40of 4025%of “Opened checkout”");
  });

  it("looks at everybody when nobody has this name", () => {
    figure({ chosen: "Windows" });
    expect(steps()[0]).toBe("Added to cart800people");
    expect(groups()[0]).toBeChecked();
  });

  it("goes to a group, or back to everybody", async () => {
    const onChoose = vi.fn();
    const { rerender } = figure({ onChoose });
    await userEvent.click(groups()[2]);
    rerender(drawn({ onChoose, chosen: "Android" }));
    await userEvent.click(groups()[0]);
    expect(onChoose.mock.calls.map(([name]) => name)).toEqual([
      "Android",
      undefined,
    ]);
  });

  it("so do the arrows of the keyboard", async () => {
    const onChoose = vi.fn();
    figure({ onChoose, chosen: "iPhone" });
    groups()[1].focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(onChoose).toHaveBeenCalledWith("Android");
    expect(groups()[2]).toHaveFocus();
  });

  it("so does a click on a part of a ring", () => {
    const onChoose = vi.fn();
    const { rerender } = figure({ onChoose });
    fireEvent.click(partsOf("green")[1]);
    rerender(drawn({ onChoose, chosen: "Android" }));
    fireEvent.click(partsOf("green")[0]);
    expect(onChoose.mock.calls.map(([name]) => name)).toEqual([
      "Android",
      undefined,
    ]);
  });

  it("pulls the group out of its rings, in front of the others", () => {
    const { rerender } = figure();
    const [before] = partsOf("indigo");
    const [d, opacity] = [before.getAttribute("d"), "fill-opacity"];
    rerender(drawn({ chosen: "iPhone" }));
    expect(partsOf("indigo")[0].getAttribute("d")).not.toBe(d);
    expect(partsOf("indigo")[0]).toHaveAttribute(opacity, "1");
    expect(Number(partsOf("green")[0].getAttribute(opacity))).toBeLessThan(0.5);
  });

  it("draws the ways in the colour of the group that it looks at", () => {
    const colours = () =>
      [...document.querySelectorAll<SVGPathElement>("path")]
        .filter((path) => path.getAttribute("fill-opacity") === "0.17")
        .map((path) => path.style.fill);
    const { rerender } = figure();
    expect(colours()).toEqual([WHOLE, WHOLE]);
    rerender(drawn({ chosen: "iPhone" }));
    expect(colours()).toEqual(["indigo", "indigo"]);
  });

  it("has the colour of everybody for a group without one", () => {
    figure({ groups: [{ name: "Everybody", users: [400, 160, 40] }] });
    expect(partsOf(WHOLE)).toHaveLength(3);
  });

  it("breaks a word of a name that is wider than its room", () => {
    figure();
    expect(screen.getByTitle("Opened checkout")).toHaveClass("wrap-anywhere");
  });

  it("has nothing to choose when everybody is in one group", () => {
    const onChoose = vi.fn();
    const alone = { groups: [GROUPS[0]], chosen: "iPhone" };
    figure({ ...alone, onChoose, onDirection: () => {} });
    expect(texts(screen.getAllByRole("radio"))).toEqual(["", ""]);
    expect(screen.getByRole("radio", { name: "Left to right" })).toBeChecked();
    expect(steps()[0]).toBe("Added to cart400people");
    fireEvent.click(partsOf("indigo")[0]);
    expect(onChoose).not.toHaveBeenCalled();
  });

  it("pulls less a group that is nearly everybody", () => {
    const pulled = (users: number) => {
      const groups = [
        { name: "Many", fill: "indigo", users: [users, 1, 1] },
        { name: "Few", fill: "green", users: [100 - users, 1, 1] },
      ];
      const top = () =>
        Number(/M([\d.]+)/.exec(partsOf("indigo")[0].getAttribute("d")!)![1]);
      const { rerender, unmount } = figure({ groups });
      const before = top();
      rerender(drawn({ groups, chosen: "Many" }));
      const after = top();
      unmount();
      return Math.abs(after - before);
    };
    expect(pulled(75)).toBeGreaterThan(2);
    expect(pulled(95)).toBeLessThan(1);
  });

  it("takes the people of a step, those of a group when it looks at one", async () => {
    const onSelect = vi.fn();
    const { rerender } = figure({ onSelect });
    const take = (name: string) =>
      userEvent.click(screen.getByRole("button", { name }));
    await take("Follow the 400 people of step 2, “Opened checkout”");
    rerender(drawn({ onSelect, chosen: "iPhone" }));
    await take("Follow the 40 people of step 3, “Paid”");
    expect(onSelect.mock.calls).toEqual([
      [1, undefined],
      [2, "iPhone"],
    ]);
  });

  it("knows one person from several", () => {
    const users = [400, 160, 1];
    figure({ onSelect: () => {}, groups: [{ ...GROUPS[0], users }] });
    const name = "Follow the 1 person of step 3, “Paid”";
    expect(screen.getByRole("button", { name })).toBeVisible();
  });

  it("follows nobody when there is nobody", () => {
    const users = [400, 160, 0];
    figure({ onSelect: () => {}, groups: [{ ...GROUPS[0], users }] });
    expect(screen.getAllByRole("button")).toHaveLength(2);
    expect(steps()[2]).toMatch(/^Paid00%/);
  });

  it("puts together the groups that are too many to be told apart", () => {
    const onChoose = vi.fn();
    const rest = { groups: 40, users: [160, 40, 8] };
    figure({ groups: TEN, rest, onChoose });
    expect(texts(groups())).toHaveLength(6);
    const others = screen.getByTitle("45 others").parentElement;
    expect(others).toHaveTextContent("45 others9%");
    expect(steps()[0]).toBe("Added to cart1,115people");
    // Nobody can look at them as one group.
    fireEvent.click(partsOf(colourAt(-1))[0]);
    expect(onChoose).not.toHaveBeenCalled();
  });

  it.each([
    [1, "1 other"],
    [1200, "1,200 others"],
  ])("counts these groups: %d", (number, name) => {
    const rest = { groups: number, users: [160, 40, 8] };
    figure({ rest });
    expect(screen.getByTitle(name)).toBeVisible();
  });

  it.each([
    [3, "of 6,455,700"],
    [8, "of 6.5M"], // these rings are smaller
  ])(
    "shortens a number that is wider than its ring: %d steps",
    (many, says) => {
      const all = (users: number) => Array<number>(many).fill(users);
      const groups = [
        { ...GROUPS[0], users: all(100) },
        { ...GROUPS[1], users: all(6_455_600) },
      ];
      const steps = Array.from({ length: many }, (_, k) => ({ name: `${k}` }));
      figure({ steps, groups, chosen: "iPhone", direction: "across" });
      expect(screen.getAllByText(/^of \d/)[0].textContent).toBe(says);
    },
  );

  it("keeps a place for the group that the answer names, and the chosen one", () => {
    const { rerender } = figure({ groups: TEN, mark: "Plan I" });
    const names = () =>
      texts(groups()).map((text) => text?.replace(/\d+%/, ""));
    expect(names()).toContain("Plan I");
    rerender(drawn({ groups: TEN, mark: "Plan I", chosen: "Plan G" }));
    expect(names()).toContain("Plan G");
    expect(
      groups().find((one) => one.ariaChecked === "true"),
    ).toHaveTextContent("Plan G");
  });

  it("gives another tone to a colour that comes back", () => {
    const [iphone, , mac] = GROUPS;
    figure({ groups: [iphone, { ...mac, fill: "indigo" }] });
    expect(partsOf("indigo")).toHaveLength(3);
  });

  it("goes around a step that people can skip", () => {
    const refused = { name: "Payment refused", optional: true };
    figure({
      steps: [STEPS[0], STEPS[1], refused, STEPS[2]],
      groups: [
        {
          name: "iPhone",
          fill: "indigo",
          users: [400, 200, 80, 90],
          onward: { 2: 10 },
        },
      ],
    });
    expect(steps().slice(2)).toEqual([
      "Payment refused8040%of “Opened checkout”",
      "Paid90" +
        "13%of “Payment refused”" +
        "40%of “Opened checkout” without “Payment refused”without it",
    ]);
    // Those who hear it have the whole name.
    expect(screen.getByText("without it")).toHaveAttribute("aria-hidden");
  });

  it("goes from left to right, or from top to bottom", async () => {
    const onDirection = vi.fn();
    const { rerender } = figure({ onDirection });
    const way = (name: string) => screen.getByRole("radio", { name });
    expect(way("Left to right")).toBeChecked();
    await userEvent.click(way("Top to bottom"));
    expect(onDirection).toHaveBeenCalledWith("down");
    rerender(drawn({ onDirection, direction: "down" }));
    expect(way("Top to bottom")).toBeChecked();
  });

  it("has nothing to keep when people choose the way that fits", async () => {
    const onDirection = vi.fn();
    figure({ onDirection, direction: "down" });
    await userEvent.click(screen.getByRole("radio", { name: "Left to right" }));
    expect(onDirection.mock.calls).toEqual([[undefined]]);
  });

  it("only offers the direction where somebody keeps it", () => {
    figure();
    expect(screen.queryByRole("radio", { name: "Left to right" })).toBeNull();
  });
});

describe("RingFlow on a phone", () => {
  withBox(340, 600);

  it("goes from top to bottom, unless people choose", () => {
    const { rerender } = figure({ onDirection: () => {} });
    const way = (name: string) => screen.getByRole("radio", { name });
    expect(way("Top to bottom")).toBeChecked();
    rerender(drawn({ onDirection: () => {}, direction: "across" }));
    expect(way("Left to right")).toBeChecked();
  });
});

describe("RingFlow, from an answer to the next one", () => {
  withBox(1100, 460);
  withMotion();
  const people = () => Number(/\d+/.exec(steps()[0]!)![0]);

  it("moves", () => {
    const { rerender } = figure();
    rerender(drawn({ chosen: "Mac" }));
    wait(100);
    expect(people()).toBeGreaterThan(100);
    expect(people()).toBeLessThan(800);
    wait(700);
    expect(people()).toBe(100);
  });

  it("so do the shares of the others", () => {
    const theirs = () =>
      Number(/\d+/.exec(screen.getAllByText(/^vs /)[0].textContent!)![0]);
    const { rerender } = figure();
    rerender(drawn({ chosen: "iPhone" }));
    wait(100);
    expect(theirs()).toBeGreaterThan(50);
    expect(theirs()).toBeLessThan(60);
    wait(700);
    expect(theirs()).toBe(60);
  });

  it("is at its place at once, the first time", () => {
    figure();
    expect(people()).toBe(800);
    const before = document.querySelector("svg")!.innerHTML;
    wait(100);
    expect(document.querySelector("svg")!.innerHTML).toBe(before);
  });

  it("grows a new step from nothing", () => {
    const users = [400, 160];
    const two = { ...GROUPS[0], users };
    const { rerender } = figure({ steps: STEPS.slice(0, 2), groups: [two] });
    rerender(drawn());
    expect(document.querySelector("svg")!.innerHTML).not.toMatch(/NaN/);
    wait(700);
    expect(steps()).toHaveLength(3);
  });

  it("keeps the names around their rings, in another direction", () => {
    const { rerender } = figure();
    const [name] = document.querySelectorAll<HTMLElement>("li > [title]");
    const ring = document.querySelector("circle")!;
    const far = () => {
      const [x, y] = name.style.transform.match(/-?[\d.]+(?=px)/g)!.map(Number);
      const [cx, cy, r] = ["cx", "cy", "r"].map((of) =>
        Number(ring.getAttribute(of)),
      );
      return Math.hypot(x - cx, y - cy) - r;
    };
    rerender(drawn({ direction: "down" }));
    for (let time = 0; time < 700; time += 50) {
      expect(far()).toBeGreaterThan(12);
      wait(50);
    }
    expect(far()).toBeGreaterThan(18);
  });

  it("opens the new groups, while the old ones fade away", () => {
    const { rerender } = figure();
    const [france] = [{ name: "France", fill: "blue", users: [800, 400, 160] }];
    rerender(drawn({ groups: [france] }));
    wait(50);
    expect(partsOf("indigo")[0]).toHaveClass("animate-leave");
    wait(700);
    expect(
      [partsOf("indigo"), partsOf("blue")].map((all) => all.length),
    ).toEqual([0, 3]);
  });
});
