import { render, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SqlViewer } from "../sql-viewer";

describe("SqlViewer", () => {
  it("shows the query at once, and formats it when the editor is loaded", async () => {
    const { container } = render(<SqlViewer query="select 1" dark={false} />);
    expect(container.textContent).toBe("select 1");
    await waitFor(() => expect(container.textContent).toBe("SELECT  1"));
  });
});
