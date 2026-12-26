import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Follow } from "../follow";

describe("Follow", () => {
  it("opens the people behind a number", async () => {
    const open = vi.fn();
    render(<Follow onSelect={open}>40</Follow>);
    const number = screen.getByRole("button", { name: "40" });
    expect(number).toHaveAccessibleDescription(
      "click to follow the people behind",
    );
    await userEvent.click(number);
    expect(open).toHaveBeenCalledOnce();
  });

  it("can say more to those who do not see where it is", () => {
    render(
      <Follow onSelect={vi.fn()} label="40 people in France">
        40
      </Follow>,
    );
    expect(
      screen.getByRole("button", { name: "40 people in France" }),
    ).toHaveTextContent("40");
  });

  it("is only a number when nobody is behind it", () => {
    render(<Follow>0</Follow>);
    expect(screen.getByText("0")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
