import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import { NumberTab, NumberTabs } from "../number-tabs";

const NUMBERS = { People: "7,520", Events: "308,677", Visits: null };

function Figures() {
  const [open, setOpen] = useState("People");
  return (
    <NumberTabs label="Measures">
      {Object.entries(NUMBERS).map(([name, value]) => (
        <NumberTab
          key={name}
          name={name}
          value={value}
          note="+49%"
          hint={`What ${name} means`}
          open={open === name}
          onOpen={() => setOpen(name)}
        />
      ))}
    </NumberTabs>
  );
}
const tab = (name: RegExp) => screen.getByRole("tab", { name });

it("opens one number at a time", async () => {
  render(<Figures />);
  await userEvent.click(tab(/Events/));
  expect([tab(/People/), tab(/Events/)]).toEqual([
    expect.objectContaining({ ariaSelected: "false" }),
    expect.objectContaining({ ariaSelected: "true" }),
  ]);
});

it("is one stop for the keyboard, and goes round with the arrows", async () => {
  render(<Figures />);
  await userEvent.tab();
  expect(tab(/People/)).toHaveFocus();
  await userEvent.keyboard("{ArrowLeft}");
  expect(tab(/Visits/)).toHaveFocus();
  expect(tab(/Visits/)).toHaveAttribute("aria-selected", "true");
  await userEvent.tab();
  expect(document.body).toHaveFocus();
});

it("leaves the other arrows to the page, and the shortcuts to the browser", async () => {
  render(<Figures />);
  await userEvent.tab();
  await userEvent.keyboard("{ArrowDown}{Meta>}{ArrowLeft}{/Meta}");
  expect(tab(/People/)).toHaveFocus();
});

it("says what it counts", async () => {
  render(<Figures />);
  await userEvent.hover(tab(/Events/));
  const hint = await screen.findByRole("tooltip");
  expect(hint).toHaveTextContent("What Events means");
  // The row cuts what goes over its ends: a hint inside would not be seen.
  expect(screen.getByRole("tablist")).not.toContainElement(hint);
});

it("waits for its number without its change", () => {
  render(<Figures />);
  expect(tab(/Visits/)).toHaveTextContent(/^Visits$/);
});
