import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { Ranks } from "../Ranks";

it("draws each value against the first one", () => {
  render(
    <Ranks
      rows={[
        { name: "Opened project", value: 6302 },
        { name: "Signed up", value: 3151 },
      ]}
    />,
  );
  const rows = screen.getAllByRole("listitem");
  expect(rows.map(({ textContent }) => textContent)).toEqual([
    "Opened project6,302",
    "Signed up3,151",
  ]);
  expect(rows.map((row) => row.querySelector("i")!.style.width)).toEqual([
    "100%",
    "50%",
  ]);
});

it("can take the people of a row", async () => {
  const onSelect = vi.fn();
  render(
    <Ranks rows={[{ name: "Signed up", value: 3151 }]} onSelect={onSelect} />,
  );
  await userEvent.click(screen.getByRole("button", { name: /Signed up/ }));
  expect(onSelect).toHaveBeenCalledWith("Signed up");
});

it("shows what a value looks like", () => {
  render(<Ranks rows={[{ name: "France", value: 12, icon: "flags/fr" }]} />);
  const flag = screen.getByRole("listitem").querySelector("img");
  expect(flag).toHaveAttribute("src", expect.stringContaining("fr.svg"));
});
