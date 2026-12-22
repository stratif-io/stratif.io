import { beforeEach, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { StoriesPage } from "../StoriesPage";

beforeEach(() => {
  window.history.replaceState(null, "", "/");
  render(<StoriesPage />);
});
const card = (name: string) => screen.getByRole("article", { name });

it("tells nine stories", () => {
  expect(screen.getAllByRole("article")).toHaveLength(9);
});

it("gives the source of what it says", () => {
  expect(
    within(card("Netflix")).getByRole("link", { name: "Engadget" }),
  ).toHaveAttribute("href", expect.stringContaining("engadget.com"));
});

it("says that the settings are estimates", () => {
  expect(screen.getByText(/our estimates/)).toBeInTheDocument();
});

it("opens each page on the story", () => {
  const links = within(card("Tinder")).getAllByRole("link");
  expect(links.map((link) => link.getAttribute("href"))).toEqual(
    expect.arrayContaining([
      "/retention?story=tinder",
      "/active-users?story=tinder",
      "/session?story=tinder",
    ]),
  );
});
