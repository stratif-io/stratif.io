import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { QueryError } from "../query-error";

describe("QueryError", () => {
  it("says first that there is no answer", () => {
    render(<QueryError error={new Error("Boom")} />);
    expect(
      screen.getByRole("heading", { name: "This question has no answer" }),
    ).toBeInTheDocument();
  });

  it("says what is missing when it is not an answer", () => {
    render(<QueryError title="No connections" error={new Error("Boom")} />);
    expect(screen.getByRole("alert")).toHaveTextContent("No connectionsBoom");
  });

  it("renders the underlying error message for generic errors", () => {
    render(<QueryError error={new Error("Boom")} />);
    expect(screen.getByText("Boom")).toBeInTheDocument();
  });

  it("renders a timeout-specific message when a DOMException TimeoutError is passed", () => {
    // Matches the error thrown by fetchWithSemaphore on semaphore timeout.
    const err = new DOMException("Query timeout", "TimeoutError");
    render(<QueryError error={err} timeoutSeconds={10} onRetry={() => {}} />);
    expect(
      screen.getByText(
        "No answer came in 10 seconds, so this page stopped waiting. A shorter period, or fewer conditions, will be faster.",
      ),
    ).toBeInTheDocument();
  });

  it("says that a warehouse can have been asleep, where they sleep", () => {
    const err = new DOMException("Query timeout", "TimeoutError");
    const { rerender } = render(<QueryError error={err} timeoutSeconds={10} />);
    expect(screen.getByRole("alert")).not.toHaveTextContent(/asleep/);
    rerender(<QueryError error={err} timeoutSeconds={10} canBeAsleep />);
    expect(screen.getByRole("alert")).toHaveTextContent(
      /asleep, it can need a few minutes to start/,
    );
  });

  it("treats AbortError as a timeout too", () => {
    const err = new DOMException("aborted", "AbortError");
    render(<QueryError error={err} timeoutSeconds={5} />);
    expect(screen.getByText(/came in 5 seconds/)).toBeInTheDocument();
  });

  it("invokes onRetry when the retry button is clicked", () => {
    const onRetry = vi.fn();
    render(
      <QueryError
        error={new DOMException("Query timeout", "TimeoutError")}
        timeoutSeconds={10}
        onRetry={onRetry}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /try again/i }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("leads to what repairs it", () => {
    const next = { label: "Check the connection", onSelect: vi.fn() };
    render(<QueryError error={new Error("Boom")} next={next} />);
    fireEvent.click(screen.getByRole("button", { name: next.label }));
    expect(next.onSelect).toHaveBeenCalledOnce();
  });

  it("returns null when no error is provided", () => {
    const { container } = render(<QueryError error={null} />);
    expect(container).toBeEmptyDOMElement();
  });
});
