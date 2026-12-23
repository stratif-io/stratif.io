import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { withBox } from "../../../test/box";
import { Flow, MiniFlow } from "../Flow";

const STEPS = [
  { name: "Signed up", users: 1000, lost: 0 },
  { name: "Created project", users: 700, lost: 300 },
  { name: "Invited teammate", users: 200, lost: 500 },
];
const heads = () =>
  within(screen.getByRole("list"))
    .getAllByRole("listitem")
    .map((item) => item.textContent);

describe("Flow", () => {
  describe("with room", () => {
    withBox(900, 500);

    it("says how many people reach each step, and their share", () => {
      render(<Flow steps={STEPS} worst={2} />);
      expect(heads()).toEqual([
        "Signed up1,000people start here",
        "Created project70070% of the step before",
        "Invited teammate20029% of the step before",
      ]);
    });

    it("says how many people stop on the way", () => {
      const { container } = render(<Flow steps={STEPS} worst={2} />);
      expect(container.querySelector("svg")).toHaveTextContent(
        /300stopped here.*500.*stopped here/,
      );
    });
  });

  describe("with many steps", () => {
    withBox(900, 500);
    const words = (count: number) => {
      const steps = Array.from({ length: count }, (_, k) => ({
        name: `Step ${k + 1}`,
        users: 1000 - 90 * k,
        lost: k ? 90 : 0,
      }));
      const { container } = render(<Flow steps={steps} worst={-1} />);
      return [...container.querySelectorAll("svg text")].map(
        (text) => text.textContent,
      );
    };

    it("writes only the number where the words do not fit", () => {
      expect([words(4)[0], words(9)[0]]).toEqual(["90stopped here", "90"]);
    });
  });

  describe("on a phone", () => {
    withBox(360, 600);

    it("is a list of bars", () => {
      const { container } = render(<Flow steps={STEPS} worst={2} />);
      expect([container.querySelector("svg"), heads()[2]]).toEqual([
        null,
        "Invited teammate200500 stopped29% of the step before",
      ]);
    });
  });
});

describe("MiniFlow", () => {
  withBox(300, 140);

  it("tells its numbers to those who cannot see it", () => {
    render(<MiniFlow steps={STEPS} worst={2} />);
    expect(
      screen.getByRole("img", {
        name: "Signed up: 1,000, Created project: 700, Invited teammate: 200",
      }),
    ).toBeInTheDocument();
  });

  it("writes them under the shape", () => {
    render(<MiniFlow steps={STEPS} worst={2} />);
    expect(
      ["1,000", "700", "200"].map((text) => screen.getByText(text).tagName),
    ).toEqual(["SPAN", "SPAN", "SPAN"]);
  });
});
