import { expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AudiencePage } from "../AudiencePage";

const open = (query = "") => {
  window.history.replaceState(null, "", `/active-users${query}`);
  render(<AudiencePage />);
};
const slider = (name: string) => screen.getByRole("slider", { name });
const step = (name: string) =>
  screen.getByRole("button", { name: new RegExp(`^${name}`) });
const crowd = () => screen.getByRole("img", { name: /^Day/ });
const move = async (name: string, keys: string) => {
  slider(name).focus();
  await userEvent.keyboard(keys);
};

it("opens on day 60, with the maths already there", () => {
  open();
  expect(step("New users")).toHaveTextContent("25");
  expect(step("DAU")).toHaveTextContent("297");
  expect(step("MAU")).toHaveTextContent("1,016");
  expect(step("Stickiness")).toHaveTextContent("29.2%");
});

it("reaches a stickiness of 100% when all come every day", () => {
  open("?arrivals=10&invites=0&leave=0&difference=0&activity=1&moments=");
  expect(step("DAU")).toHaveTextContent("610");
  expect(step("MAU")).toHaveTextContent("610");
  expect(step("Stickiness")).toHaveTextContent("100.0%");
});

it("counts the same people in the crowd and beside the formulas", () => {
  open();
  const [, daily, monthly] = /(\d+) active today, (\d+) in the last/.exec(
    crowd().getAttribute("aria-label")!,
  )!;
  expect(step("DAU")).toHaveTextContent(`${daily} active today`);
  expect(step("Stickiness")).toHaveTextContent(`${daily} of`);
  expect(Number(daily)).toBeLessThan(Number(monthly));
});

it("shows that more arrivals grow the audience, not its habits", async () => {
  open("?arrivals=10&invites=0");
  await move("New users per day", "{End}");
  expect(step("New users")).toHaveTextContent("+20");
  expect(step("Stickiness")).toHaveTextContent("no change");
});

it("shows what invitations add", async () => {
  open("?arrivals=20&invites=0");
  await move("K-factor", "{End}");
  expect(step("New users")).toHaveTextContent("+252");
});

it("keeps the retention settings when going to the other page", async () => {
  open("?leave=0.1&arrivals=10");
  await move("Usage frequency", "{End}");
  const href = screen
    .getByRole("link", { name: "Retention" })
    .getAttribute("href");
  expect(href).toMatch(/^\/retention\?/);
  expect(href).toContain("leave=0.1");
  expect(href).toContain("activity=1");
  expect(href).toContain("arrivals=10");
});

it("gives the command that generates these users", () => {
  open("?story=netflix&leave=0.1");
  expect(
    screen.getByText('uv run seed --story netflix --settings "leave=0.1"'),
  ).toBeInTheDocument();
});

it("lists every day, and explains the one that is clicked", async () => {
  open();
  await userEvent.click(screen.getByText("Every day in numbers"));
  const rows = screen.getAllByRole("row");
  expect(rows).toHaveLength(92);
  await userEvent.click(rows[31]);
  expect(slider("Day")).toHaveAttribute("aria-valuetext", "30");
});

it("shows what a moment changes, and lets go of it", async () => {
  open("?moments=");
  await userEvent.click(screen.getByRole("button", { name: "Campaign" }));
  expect(step("MAU")).toHaveTextContent(/\+\d/);
  expect(window.location.search).toContain("moments=arrivals:");
  await userEvent.click(screen.getByRole("button", { name: "Remove" }));
  expect(step("MAU")).toHaveTextContent("1,016");
  expect(window.location.search).toContain("moments=");
});

it("moves a moment in time", async () => {
  open("?moments=activity:60:1:0");
  expect(step("DAU")).toHaveTextContent(/DAU25/);
  await userEvent.click(
    screen.getByRole("button", { name: /^Outage, day 60/ }),
  );
  await move("Starts on day", "{ArrowRight}");
  expect(step("DAU")).toHaveTextContent("297");
});

it("tells the story, and what was changed in it", async () => {
  open("?story=netflix");
  expect(screen.getByText(/The exodus starts on day 50/)).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Back to the story" })).toBeNull();
  await move("K-factor", "{End}");
  expect(
    screen.getByRole("link", { name: "Back to the story" }),
  ).toHaveAttribute("href", "/active-users?story=netflix");
});
