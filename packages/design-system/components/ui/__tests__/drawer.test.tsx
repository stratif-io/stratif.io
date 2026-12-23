import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { Drawer } from "../drawer";

const drawer = (open: boolean) => {
  const onOpenChange = vi.fn();
  render(
    <Drawer open={open} onOpenChange={onOpenChange} title="Menu">
      <button>Trends</button>
    </Drawer>,
  );
  return onOpenChange;
};

it("holds what it is given, and says what it is", () => {
  drawer(true);
  expect(screen.getByRole("dialog", { name: "Menu" })).toContainElement(
    screen.getByRole("button", { name: "Trends" }),
  );
});

it("is not there until it is opened", () => {
  drawer(false);
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("closes with the keyboard", async () => {
  const onOpenChange = drawer(true);
  await userEvent.keyboard("{Escape}");
  expect(onOpenChange).toHaveBeenCalledWith(false);
});
