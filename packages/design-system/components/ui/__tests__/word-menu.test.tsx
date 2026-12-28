import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { WordMenu, WordPopover, type WordMenuProps } from "../word-menu";

const COUNTRIES = [
  { value: "", label: "all countries" },
  { value: "FR", label: "France", note: "1,204 people" },
  { value: "DE", label: "Germany", note: "860 people" },
];
const LETTERS = [..."abcdefghijkl"].map((letter) => ({
  value: letter,
  label: `Letter ${letter}`,
}));
const named = (many: number) =>
  Array.from({ length: many }, (_, i) => ({
    value: `${i + 1}`,
    label: `Company ${i + 1}`,
  }));

function menu(props: Partial<WordMenuProps> = {}) {
  const onChange = vi.fn();
  render(
    <WordMenu
      name="Country"
      word="all countries"
      options={COUNTRIES}
      values={[""]}
      onChange={onChange}
      {...props}
    />,
  );
  return { onChange, user: userEvent.setup() };
}
const word = () => screen.getByRole("button", { name: /^Country/ });
const options = () =>
  screen.getAllByRole("option").map((option) => option.textContent);

describe("WordMenu", () => {
  it("reads as a word of the sentence, and says what it is", () => {
    menu();
    expect(word()).toHaveAccessibleName("Country: all countries");
  });

  it("keeps the comma that follows on the same line", () => {
    menu({ end: "," });
    expect(word().parentElement).toHaveTextContent("all countries,");
    expect(word().parentElement).toHaveClass("whitespace-nowrap");
  });

  it("breaks a word that is longer than the line, not the page", () => {
    menu({ word: "https://shop.example/a/very/long/address" });
    expect(word()).toHaveClass("wrap-anywhere");
  });

  it("offers the other words, each with its number", async () => {
    const { user } = menu();
    await user.click(word());
    expect(options()).toEqual([
      "all countries",
      "France1,204 people",
      "Germany860 people",
    ]);
  });

  it("shows what each of them looks like", async () => {
    const { user } = menu({
      options: [{ value: "FR", label: "France", icon: "flags/fr" }],
    });
    await user.click(word());
    const flag = screen.getByRole("option").querySelector("img");
    expect(flag).toHaveAttribute("src", expect.stringContaining("fr.svg"));
  });

  it("can show what the word itself looks like", () => {
    render(
      <WordPopover name="Country" word="France" icon="flags/fr">
        {() => null}
      </WordPopover>,
    );
    const flag = word().querySelector("img");
    expect(flag).toHaveAttribute("src", expect.stringContaining("fr.svg"));
  });

  it("changes the word and closes", async () => {
    const { user, onChange } = menu();
    await user.click(word());
    await user.click(screen.getByRole("option", { name: /France/ }));
    expect([onChange.mock.calls, screen.queryByRole("listbox")]).toEqual([
      [[["FR"]]],
      null,
    ]);
  });

  it("works with the keyboard alone", async () => {
    const { user, onChange } = menu();
    word().focus();
    await user.keyboard("{Enter}");
    await user.keyboard("{ArrowDown}{Enter}");
    expect(onChange).toHaveBeenCalledWith(["FR"]);
  });

  it("searches when there are many", async () => {
    const { user } = menu({ options: LETTERS, values: ["a"], word: "a" });
    await user.click(word());
    await user.type(screen.getByRole("combobox"), "letter k");
    expect(options()).toEqual(["Letter k"]);
  });

  it("finds a name whatever its accents and its capitals", async () => {
    const company = { value: "7", label: "Groupe Bâtisud" };
    const { user } = menu({ options: [...LETTERS, company] });
    await user.click(word());
    await user.type(screen.getByRole("combobox"), "BATI");
    expect(options()).toEqual(["Groupe Bâtisud"]);
  });

  it("says how many there are when it does not show them all", async () => {
    const many = named(420);
    const { user } = menu({ options: many });
    await user.click(word());
    expect(screen.getByText("The first 100 of 420")).toBeVisible();
    await user.type(screen.getByRole("combobox"), "company 41");
    expect(options()).toHaveLength(11);
    expect(screen.queryByText(/^The first/)).not.toBeInTheDocument();
  });

  it("knows that there are more when the list was cut before", async () => {
    const { user } = menu({ options: named(5000), open: true });
    await user.click(word());
    expect(screen.getByText("The first 100 of more than 5,000")).toBeVisible();
  });

  it("is ready to search as soon as the options are there", async () => {
    const props = {
      name: "Country",
      word: "all countries",
      values: [""],
      onChange: vi.fn(),
    };
    const { rerender } = render(<WordMenu {...props} options={[]} loading />);
    await userEvent.click(word());
    rerender(<WordMenu {...props} options={LETTERS} />);
    expect(screen.getByRole("combobox")).toHaveFocus();
  });

  it("leaves the search to somebody who knows more options", async () => {
    const onSearch = vi.fn();
    const { user } = menu({ onSearch });
    await user.click(word());
    await user.type(screen.getByRole("combobox"), "zoe");
    expect([onSearch.mock.lastCall, options().length]).toEqual([["zoe"], 3]);
  });

  it("takes a word that is not in the list, as it is written", async () => {
    const { user, onChange } = menu({ options: LETTERS, open: true });
    await user.click(word());
    await user.type(screen.getByRole("combobox"), "Quito");
    expect(options()).toEqual(["Quitoas written"]);
    await user.keyboard("{Enter}");
    expect(onChange).toHaveBeenCalledWith(["Quito"]);
  });

  describe("when several values can be picked", () => {
    it("adds one with its box, and stays open", async () => {
      const { user, onChange } = menu({
        several: true,
        values: ["FR"],
        word: "France",
      });
      await user.click(word());
      await user.click(screen.getByTestId("box-DE"));
      expect([onChange.mock.calls, screen.getByRole("listbox")]).toEqual([
        [[["FR", "DE"]]],
        expect.anything(),
      ]);
    });

    it("adds one with the space bar", async () => {
      const { user, onChange } = menu({
        several: true,
        values: ["FR"],
        word: "France",
      });
      await user.click(word());
      await user.keyboard("{ArrowDown} ");
      expect(onChange).toHaveBeenCalledWith(["FR", "DE"]);
    });

    it("goes back to all of them when the last one is taken away", async () => {
      const { user, onChange } = menu({
        several: true,
        values: ["FR"],
        word: "France",
      });
      await user.click(word());
      await user.click(screen.getByTestId("box-FR"));
      expect(onChange).toHaveBeenCalledWith([]);
    });
  });

  it("can end with something else to do", async () => {
    const onSelect = vi.fn();
    const { user } = menu({ last: [{ label: "Remove this step", onSelect }] });
    await user.click(word());
    await user.click(screen.getByRole("button", { name: "Remove this step" }));
    expect([onSelect.mock.calls.length, screen.queryByRole("listbox")]).toEqual(
      [1, null],
    );
  });

  it.each(["{Enter}", " "])(
    "does it from the keyboard, and changes nothing else: %j",
    async (key) => {
      const onSelect = vi.fn();
      const last = [{ label: "Remove this step", onSelect }];
      const { user, onChange } = menu({ last, several: true, values: ["FR"] });
      await user.click(word());
      await user.tab();
      expect(screen.getByRole("button", { name: last[0].label })).toHaveFocus();
      await user.keyboard(key);
      expect(onSelect).toHaveBeenCalledOnce();
      expect(onChange).not.toHaveBeenCalled();
    },
  );

  it("and with what is true or not", async () => {
    const onSelect = vi.fn();
    const label = "People can skip it";
    const { user } = menu({ last: [{ label, isOn: true, onSelect }] });
    await user.click(word());
    const button = screen.getByRole("button", { name: label });
    expect(button).toHaveAttribute("aria-pressed", "true");
    await user.click(button);
    expect(onSelect).toHaveBeenCalledOnce();
  });
});
