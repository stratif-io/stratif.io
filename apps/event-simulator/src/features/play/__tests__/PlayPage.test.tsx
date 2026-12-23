import { expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PlayPage } from "../PlayPage";

const open = (query = "") => {
  window.history.replaceState(null, "", `/play${query}`);
  render(<PlayPage />);
};
const slider = (name: string) => screen.getByRole("slider", { name });
const step = (name: string | RegExp) => screen.getByRole("region", { name });
const choose = (name: string) =>
  userEvent.click(screen.getByRole("radio", { name }));
const move = async (name: string, keys: string) => {
  slider(name).focus();
  await userEvent.keyboard(keys);
};
const scene = () =>
  screen
    .getByRole("img", { name: /on the product/ })
    .getAttribute("aria-label");
const counted = (label: string | null) =>
  label!.match(/[\d,]+/g)!.map((text) => Number(text.replace(",", "")));

// Everyone comes every day, and nobody leaves: all can be counted by hand.
const FAITHFUL =
  "&days=60&invites=0&leave=0&difference=0&activity=1&weekend=1&sessions=1&moments=&journey=Visit:1:0,Buy:0:0";

it("starts with one person, and tells their life", () => {
  open("?story=netflix");
  expect(counted(scene()).reduce((a, b) => a + b)).toBe(1);
  expect(step("The person we follow")).toHaveTextContent(
    /They left for good after \d+ days/,
  );
});

it("brings more people, who all are somewhere", async () => {
  open("?story=netflix");
  await choose("1,000");
  expect(counted(scene()).reduce((a, b) => a + b)).toBe(1000);
  expect(window.location.search).toContain("people=1000");
});

it("adds up lives into DAU and MAU", () => {
  open(`?story=online_store&people=100${FAITHFUL}`);
  const dau = step("DAU");
  const result = within(dau).getByText(/^\d+$/, { selector: "strong" });
  expect(dau).toHaveTextContent(
    `Counted: ${result.textContent} on the product today`,
  );
  expect(step("Stickiness")).toHaveTextContent("100.0%");
  expect(step("Sessions with Buy")).toHaveTextContent(
    `${result.textContent} that day`,
  );
});

it("reads the same people from their first day: it is retention", async () => {
  open(`?story=online_store&people=100${FAITHFUL}`);
  await choose("From their first day");
  await move("Day", "{Home}");
  expect(step("Retention D0")).toHaveTextContent(
    /Counted: (\d+) came that day, of \1 = 100.0%/,
  );
  await move("Day", "{ArrowRight}");
  expect(step("Retention D1")).toHaveTextContent("100.0%");
  expect(step("Churn on day 1")).toHaveTextContent("0.0%");
});

it("shows what a setting changes, everywhere", async () => {
  open(`?story=online_store&people=1000${FAITHFUL}`);
  await choose("From their first day");
  await move("Day", "{Home}{ArrowRight}");
  await move("Usage frequency", "{Home}");
  expect(step("Retention D1")).toHaveTextContent("−95.0 pts");
  await choose("By date");
  expect(step("DAU")).toHaveTextContent(/−\d/);
});

it("shows what a moment changes, and lets go of it", async () => {
  open("?story=netflix&people=100&moments=");
  await move("Day", "{Home}{PageDown}");
  await userEvent.click(screen.getByRole("button", { name: "Campaign" }));
  expect(window.location.search).toContain("moments=arrivals:");
  await userEvent.click(screen.getByRole("button", { name: "Remove" }));
  expect(window.location.search).toMatch(/moments=$/);
});

it("says which step is worth fixing first", async () => {
  open(
    "?story=online_store&people=100&journey=Visit:0.5:0.5,Cart:0.4:0,Buy:0:0",
  );
  expect(step("Conversion")).toHaveTextContent("20.0%");
  await choose("In a session");
  expect(slider("Cart to Buy")).toBeVisible();
  expect(
    screen.getByText(/^\+/, { selector: "li:first-child *" }).closest("li"),
  ).toHaveTextContent("Cart to Buy+5.0 pts");
});

it("gives the command that generates such a story", () => {
  open("?story=netflix&people=10000&leave=0.1");
  expect(
    screen.getByText(
      'uv run seed --story netflix --users 10000 --settings "leave=0.1"',
    ),
  ).toBeVisible();
});

it("leads back to the story, with as many people", async () => {
  open("?story=netflix&people=10");
  expect(screen.queryByRole("link", { name: "Back to the story" })).toBeNull();
  await move("K-factor", "{End}");
  expect(
    screen.getByRole("link", { name: "Back to the story" }),
  ).toHaveAttribute("href", "/play?story=netflix&people=10");
});

it("writes the events of the person we follow", async () => {
  open(`?story=online_store${FAITHFUL}`);
  const log = step("Event log");
  const rows = () =>
    within(log)
      .getAllByRole("row")
      .slice(1, 4)
      .map((row) => row.textContent);
  // The latest first. They come every day, so days and sessions go together.
  expect(rows()).toEqual([
    expect.stringMatching(/^Day 59 \d\d:\d\d:\d\d#\d+Buy$/),
    expect.stringMatching(/^Day 59 \d\d:\d\d:\d\d#\d+Visit$/),
    expect.stringMatching(/^Day 58 \d\d:\d\d:\d\d#\d+Buy$/),
  ]);
});

it("shows that a log does not say who left", () => {
  open("?story=netflix");
  expect(step("Event log")).toHaveTextContent(
    /No event for \d+ days?.*They left for good, but the log cannot say it/,
  );
});

const caption = () => screen.getByRole("status");

it("shows who a formula counts, and keeps it when clicked", async () => {
  open(`?story=online_store&people=100${FAITHFUL}`);
  expect(caption()).toHaveTextContent(/In truth, 0 left for good/);
  await userEvent.hover(step("DAU"));
  expect(caption()).toHaveTextContent("It is the green band");
  await userEvent.unhover(step("DAU"));
  expect(caption()).toHaveTextContent("In truth");
  await userEvent.click(screen.getByRole("button", { name: "MAU" }));
  await userEvent.unhover(step("MAU"));
  expect(caption()).toHaveTextContent("above the red line");
  await choose("A session");
  expect(caption()).not.toHaveTextContent("red line");
});

it("marks the formulas that count the person we follow", async () => {
  open(`?story=online_store${FAITHFUL}`);
  expect(step("DAU")).toHaveTextContent("Counts the person we follow");
  expect(step("New users")).not.toHaveTextContent("Counts the person");
});

it("follows someone of a persona", async () => {
  open("?story=pokemon_go&people=100");
  await userEvent.click(screen.getByRole("button", { name: /^Churned/ }));
  expect(step("The person we follow")).toHaveTextContent(/^Churned/);
  await userEvent.click(screen.getByRole("button", { name: /^Addict/ }));
  expect(step("The person we follow")).toHaveTextContent(/^Addict/);
});

it("goes from lives to sessions, on the same day", async () => {
  open("?story=netflix&people=100");
  await move("Day", "{Home}{PageDown}");
  const day = slider("Day").getAttribute("aria-valuetext");
  const personas = () =>
    screen.queryByRole("list", { name: "What they have become" });
  expect(personas()).toBeVisible();
  await choose("A session");
  expect(personas()).toBeNull();
  expect(slider("Day")).toHaveAttribute("aria-valuetext", day);
});

it("lets a few whales do most of it, without moving the average", async () => {
  open("?story=candy_crush&people=1000&whales=0");
  const conversion = () =>
    within(step("Conversion")).getByText(/%$/, { selector: "strong" })
      .textContent;
  const share = () =>
    parseFloat(
      within(step("Share of whales")).getByText(/%$/, { selector: "strong" })
        .textContent!,
    );
  const [usual, alike] = [conversion(), share()];
  await choose("In a session");
  await move("Whales", "{End}");
  expect(window.location.search).toContain("whales=0.9");
  expect(conversion()).toBe(usual);
  expect(share()).toBeGreaterThan(alike + 20);
});

it("does not speak of whales among ten people", () => {
  open("?story=candy_crush&people=10");
  expect(screen.queryByRole("region", { name: "Share of whales" })).toBeNull();
});
