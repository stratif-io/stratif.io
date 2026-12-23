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

it("opens on the first person of the story", () => {
  expect(
    within(card("Tinder")).getByRole("link", { name: /^Play the story/ }),
  ).toHaveAttribute("href", "/play?story=tinder");
});

it("tells each story over its own time", () => {
  expect(card("Netflix")).toHaveTextContent("Jan 2011 to Dec 2012");
  expect(card("Pokémon GO")).toHaveTextContent("Jul 2016 to Jan 2017");
});
