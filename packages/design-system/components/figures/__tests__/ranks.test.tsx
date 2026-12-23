import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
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
