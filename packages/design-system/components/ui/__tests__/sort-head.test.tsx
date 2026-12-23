import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { SortHead, type SortHeadProps } from "../sort-head";

const head = (props: Partial<SortHeadProps> = {}) =>
  render(
    <table>
      <thead>
        <tr>
          <SortHead onSort={() => {}} {...props}>
            Events
          </SortHead>
        </tr>
      </thead>
    </table>,
  );
const column = () => screen.getByRole("columnheader", { name: "Events" });

describe("SortHead", () => {
  it("sorts its column", async () => {
    const onSort = vi.fn();
    head({ onSort });
    await userEvent.click(screen.getByRole("button", { name: "Events" }));
    expect(onSort).toHaveBeenCalledOnce();
  });

  it("says how its column is sorted", () => {
    head({ sorted: "desc" });
    expect(column()).toHaveAttribute("aria-sort", "descending");
  });

  it("says that its column could be sorted", () => {
    head();
    expect(column()).toHaveAttribute("aria-sort", "none");
  });
});
