import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation, useRoutes } from "react-router-dom";
import { routes } from "../routes";

/** Opens the demo at `path`, and says where the visitor is now. */
function visit(path: string) {
  const visitor = { at: path };
  function Demo() {
    visitor.at = useLocation().pathname;
    return useRoutes(routes);
  }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <Demo />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return visitor;
}

beforeEach(() => {
  vi.stubGlobal("fetch", async () => new Response("[]"));
});
// The pages are loaded on demand: let them arrive before the browser closes.
afterEach(() => vi.dynamicImportSettled());

it("shows the pages of stratif.io, without its connections", async () => {
  visit("/dashboard");
  expect(
    await screen.findByRole("button", { name: "Funnel" }),
  ).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Connections" })).toBeNull();
});

it.each(["/", "/connections", "/connections/demo", "/nowhere"])(
  "%s leads to the dashboard",
  async (path) => {
    const visitor = visit(path);
    await screen.findByRole("button", { name: "Funnel" });
    expect(visitor.at).toBe("/dashboard");
  },
);

it("asks visitors for their feedback, on the site", async () => {
  const open = vi.spyOn(window, "open").mockReturnValue(null);
  visit("/dashboard");
  await userEvent.click(
    await screen.findByRole("button", { name: "Share feedback" }),
  );
  expect(open.mock.calls).toEqual([
    ["https://stratif.io/#feedback", "_blank", "noopener"],
  ]);
});
