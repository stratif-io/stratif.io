import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { withBox } from "../../../test/box";
import { Ways } from "../Ways";
import { WayTree, type WayNode } from "../WayTree";

const ROWS = [
  { steps: ["Signed up", "Invited teammate", "Upgraded plan"], people: 120 },
  { steps: ["Signed up", "Upgraded plan"], people: 1 },
];

describe("Ways", () => {
  withBox(900, 500);

  it("writes each way from its first step to its last", () => {
    render(<Ways rows={ROWS} onOpen={() => {}} />);
    expect(
      screen.getAllByRole("listitem").map((item) => item.textContent),
    ).toEqual([
      "120 peopleSigned upInvited teammateUpgraded plan",
      "1 personSigned upUpgraded plan",
    ]);
  });

  it("can go to the line inside a name without spaces", () => {
    const steps = ["signed_up", "CheckoutStarted"];
    render(<Ways rows={[{ steps, people: 12 }]} onOpen={() => {}} />);
    expect(steps.map((name) => screen.getByText(name).innerHTML)).toEqual([
      "signed_<wbr>up",
      "Checkout<wbr>Started",
    ]);
  });

  it("points at the step most of them share", () => {
    render(<Ways rows={ROWS} common="Invited teammate" onOpen={() => {}} />);
    expect(
      screen
        .getAllByText(/./, { selector: "[data-common=true] *" })
        .map((step) => step.textContent),
    ).toEqual(["Invited teammate"]);
  });

  it("opens one", async () => {
    const onOpen = vi.fn();
    render(<Ways rows={ROWS} onOpen={onOpen} />);
    await userEvent.click(
      screen.getByRole("button", { name: "Signed up, then Upgraded plan" }),
    );
    expect(onOpen).toHaveBeenCalledWith(ROWS[1]);
  });
});

describe.each([
  { where: "a wide screen", width: 1146, columns: 10, lines: 1 },
  { where: "a small one", width: 742, columns: 6, lines: 2 },
  { where: "a phone", width: 358, columns: 5, lines: 2 },
])("Ways on $where", ({ width, columns, lines }) => {
  withBox(width, 600);

  it("goes to the line when a step has no more room, and stays as thick", () => {
    const steps = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"];
    render(<Ways rows={[{ steps, people: 30 }]} onOpen={() => {}} />);
    expect(screen.getByRole("button")).toHaveStyle({
      gridTemplateColumns: `repeat(${columns}, 1fr)`,
    });
    expect(screen.getByRole("listitem")).toHaveStyle({ flexGrow: 30 * lines });
  });
});

describe("WayTree", () => {
  withBox(900, 600);

  const ROOT: WayNode = {
    name: "Signed up",
    count: 100,
    next: [
      { name: "Created project", count: 60, next: [] },
      { name: "Nothing more", count: 40, next: [], kind: "stop" },
    ],
  };
  const block = (name: string) => screen.getByTitle(new RegExp(name)).style;

  it("splits people by what they do next, each as tall as they are many", () => {
    render(<WayTree root={ROOT} fill={() => "teal"} />);
    expect(
      ["Signed up", "Created project", "Nothing more"].map((name) => ({
        said: screen.getByTitle(new RegExp(name)).textContent,
        left: block(name).left,
        height: Math.round(parseFloat(block(name).height)),
      })),
    ).toEqual([
      { said: "Signed up100", left: "0px", height: 600 },
      { said: "Created project60", left: "576px", height: 358 },
      { said: "Nothing more40", left: "576px", height: 239 },
    ]);
  });

  it("has the colour of each event, and none for what is not one", () => {
    const fill = (name: string) => (name === "Signed up" ? "blue" : "gold");
    render(<WayTree root={ROOT} fill={fill} />);
    expect(
      ["Signed up", "Created project", "Nothing more"].map((name) =>
        block(name).getPropertyValue("--fill"),
      ),
    ).toEqual(["blue", "gold", ""]);
  });

  it("can go to the line inside a name without spaces", () => {
    const next = [{ name: "CheckoutStarted", count: 60, next: [] }];
    render(<WayTree root={{ ...ROOT, next }} fill={() => "teal"} />);
    expect(screen.getByText("CheckoutStarted").innerHTML).toBe(
      "Checkout<wbr>Started",
    );
  });

  it("keeps a name on its line where there is room for only one", () => {
    const next = [{ name: "CheckoutStarted", count: 4, next: [] }];
    render(<WayTree root={{ ...ROOT, next }} fill={() => "teal"} />);
    expect(screen.getByText("CheckoutStarted").innerHTML).toBe(
      "CheckoutStarted",
    );
  });

  it("ends with the event when it goes back in time", () => {
    render(<WayTree root={ROOT} backwards fill={() => "teal"} />);
    expect([block("Signed up").left, block("Created project").left]).toEqual([
      "576px",
      "0px",
    ]);
  });
});
