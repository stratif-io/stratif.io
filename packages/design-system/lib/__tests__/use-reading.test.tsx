import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { useReading } from "../use-reading";

function Figure({ count = 3, shown }: { count?: number; shown?: number }) {
  const { read, keys } = useReading(count, shown);
  return <output {...keys}>{`reads ${read}`}</output>;
}
const reads = () => screen.getByRole("status").textContent;
const press = async (keys: string) => {
  await userEvent.tab();
  await userEvent.keyboard(keys);
};

describe("useReading", () => {
  it("reads nothing at first", () => {
    render(<Figure />);
    expect(reads()).toBe("reads null");
  });

  it("goes in by the left side", async () => {
    render(<Figure />);
    await press("{ArrowRight}");
    expect(reads()).toBe("reads 0");
  });

  it("or by the right one", async () => {
    render(<Figure />);
    await press("{ArrowLeft}");
    expect(reads()).toBe("reads 2");
  });

  it("starts from the period that is already shown", async () => {
    render(<Figure shown={2} />);
    await press("{ArrowLeft}");
    expect(reads()).toBe("reads 1");
  });

  it("stops at the last period", async () => {
    render(<Figure />);
    await press("{ArrowRight>5/}");
    expect(reads()).toBe("reads 2");
  });

  it("and at the first one", async () => {
    render(<Figure />);
    await press("{ArrowLeft>5/}");
    expect(reads()).toBe("reads 0");
  });

  it("stays inside when the next answer is shorter", async () => {
    const { rerender } = render(<Figure />);
    await press("{ArrowLeft}");
    rerender(<Figure count={2} />);
    expect(reads()).toBe("reads 1");
  });

  it("stops when the focus leaves", async () => {
    render(<Figure />);
    await press("{ArrowRight}");
    await userEvent.tab();
    expect(reads()).toBe("reads null");
  });

  it("leaves the other keys to the page", async () => {
    render(<Figure />);
    await press("a{ArrowDown}");
    expect(reads()).toBe("reads null");
  });
});
