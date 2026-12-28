import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { useReading } from "../use-reading";

type Options = Parameters<typeof useReading>[1];
function Figure({ count = 3, ...options }: { count?: number } & Options) {
  const { read, keys } = useReading(count, options);
  return (
    <output {...keys}>
      {`reads ${read}`}
      <button>Inside</button>
    </output>
  );
}
const reads = () => screen.getByRole("status").firstChild!.textContent;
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

  it("takes the period that is read with Enter, and nothing before", async () => {
    const onTake = vi.fn();
    render(<Figure onTake={onTake} />);
    await press("{Enter}{ArrowRight}{ArrowRight}{Enter}");
    expect(onTake.mock.calls).toEqual([[1]]);
  });

  it("leaves Enter to a button inside the figure", async () => {
    const onTake = vi.fn();
    render(<Figure onTake={onTake} />);
    await press("{ArrowRight}{Tab}{Enter}");
    expect(onTake).not.toHaveBeenCalled();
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
