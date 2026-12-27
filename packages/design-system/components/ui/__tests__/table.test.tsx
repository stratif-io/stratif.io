import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SortHead } from "../sort-head";
import { Table, TableHeader, TableRow } from "../table";

const WEEKS = ["Client", "Dec 7", "Dec 14", "Dec 21"];

/** A table of 500 pixels in a place of 300. Each column has 125 of them. */
function wide(size = 500) {
  vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(300);
  vi.spyOn(Element.prototype, "scrollWidth", "get").mockReturnValue(size);
  render(
    <Table>
      <TableHeader>
        <TableRow>
          {WEEKS.map((week) => (
            <SortHead key={week} onSort={() => {}}>
              {week}
            </SortHead>
          ))}
        </TableRow>
      </TableHeader>
    </Table>,
  );
  return screen.getByRole("table").parentElement!;
}

describe("Table", () => {
  beforeEach(() => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
      function (this: Element) {
        const place = WEEKS.indexOf(this.textContent ?? "");
        if (place < 0) return new DOMRect(0, 0, 300, 100);
        const scrolled = this.closest("table")!.parentElement!.scrollLeft;
        return new DOMRect(place * 125 - scrolled, 0, 125, 30);
      },
    );
  });
  afterEach(() => vi.restoreAllMocks());

  it("shows at its edge that there is more, until its end", () => {
    const box = wide();
    expect(box).toHaveAttribute("data-more");
    box.scrollLeft = 200;
    fireEvent.scroll(box);
    expect(box).not.toHaveAttribute("data-more");
  });

  it("shows nothing when all of it is there", () => {
    expect(wide(300)).not.toHaveAttribute("data-more");
  });

  it("follows the keyboard to a column that is out of sight, and back", () => {
    const box = wide();
    screen.getByRole("button", { name: "Dec 21" }).focus();
    expect(box.scrollLeft).toBe(200);
    screen.getByRole("button", { name: "Dec 7" }).focus();
    expect(box.scrollLeft).toBe(125);
  });

  it("does not move under a click, that would then miss its button", () => {
    const box = wide();
    const button = screen.getByRole("button", { name: "Dec 21" });
    vi.spyOn(button, "matches").mockReturnValue(false); // :focus-visible
    button.focus();
    expect(box.scrollLeft).toBe(0);
  });
});
