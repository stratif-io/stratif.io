import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CodeBlock } from "../code-block";
import { Fold } from "../fold";
import { JsonViewer } from "../json-viewer";
import { Prose } from "../prose";

vi.mock("../../../lib/copy-text", () => ({ copyText: vi.fn(async () => {}) }));
const { copyText } = await import("../../../lib/copy-text");

describe("CodeBlock", () => {
  it("gives its code away, and says so until something else has the focus", async () => {
    render(<CodeBlock label="With curl" code={"curl 'http://shop.example'"} />);
    const copy = screen.getByRole("button", { name: "Copy" });
    await userEvent.click(copy);
    expect(copyText).toHaveBeenLastCalledWith("curl 'http://shop.example'");
    expect(copy).toHaveTextContent("Copied");
    fireEvent.blur(copy);
    expect(copy).toHaveTextContent("Copy");
  });

  it("makes what is between quotes stand out", () => {
    render(<CodeBlock label="With curl" code={"curl -G 'by=country'"} />);
    expect(screen.getByText("curl -G")).toHaveClass("text-faint");
    expect(screen.getByText("'by=country'")).not.toHaveClass("text-faint");
  });
});

describe("JsonViewer", () => {
  it("says what each field is beside it, and copies all of it", async () => {
    const answer = { rows: [["FR", 1], ["US", 2], ["UK", 3], ["DE", 4]] }; // prettier-ignore
    render(
      <JsonViewer
        label="The answer"
        value={answer}
        noteOf={(path) => (path[0] === "rows" ? "The `numbers`" : undefined)}
      />,
    );
    const shown = screen.getByRole("region", { name: "The answer" });
    expect(shown).toHaveTextContent("… 1 more");
    expect(screen.getByText("numbers").tagName).toBe("CODE");
    await userEvent.click(screen.getByRole("button", { name: "Copy" }));
    expect(copyText).toHaveBeenLastCalledWith(JSON.stringify(answer, null, 2));
  });
});

describe("Prose", () => {
  it("reads paragraphs, lists and code", () => {
    const text = "Two\nlines.\n\n- `one`: the\n  first\n- two";
    const { container } = render(<Prose text={text} />);
    expect(container.querySelectorAll("p")).toHaveLength(1);
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getByText("one").tagName).toBe("CODE");
  });
});

describe("Fold", () => {
  it("opens and closes under its name", async () => {
    render(
      <Fold name="Audience" startsOpen={false}>
        Sources
      </Fold>,
    );
    const name = screen.getByRole("button", { name: "Audience" });
    expect(screen.queryByText("Sources")).toBeNull();
    await userEvent.click(name);
    expect(name).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Sources")).toBeInTheDocument();
  });

  it("opens when it has to, and never closes by itself", () => {
    const fold = (startsOpen: boolean) => (
      <Fold name="Audience" startsOpen={startsOpen}>
        Sources
      </Fold>
    );
    const { rerender } = render(fold(false));
    rerender(fold(true));
    expect(screen.getByText("Sources")).toBeInTheDocument();
    rerender(fold(false));
    expect(screen.getByText("Sources")).toBeInTheDocument();
  });
});
