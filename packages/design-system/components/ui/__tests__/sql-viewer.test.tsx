import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SqlViewer } from "../sql-viewer";

describe("SqlViewer", () => {
  it("shows the query at once, then puts it in order", async () => {
    const { container } = render(<SqlViewer query="select 1" />);
    expect(container.textContent).toBe("select 1");
    await waitFor(() => expect(container.textContent).toBe("SELECT\n  1"));
  });

  it("marks the words that come from the question", () => {
    render(
      <SqlViewer
        query="select * from events where country = 'France'"
        words={{ country: ["'France'"] }}
      />,
    );
    expect(screen.getByText("'France'").tagName).toBe("MARK");
  });
});
