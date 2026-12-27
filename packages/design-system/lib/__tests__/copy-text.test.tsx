import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Dialog, DialogContent, DialogTitle } from "../../components/ui/dialog";
import { copyText } from "../copy-text";

/** What the browser takes: the text that is selected where the focus is. */
let copied: string | undefined;

beforeEach(() => {
  copied = undefined;
  vi.stubGlobal("navigator", { ...navigator, clipboard: undefined });
  document.execCommand = () => {
    const field = document.activeElement as HTMLTextAreaElement;
    copied = field.value?.slice(field.selectionStart, field.selectionEnd);
    return Boolean(copied);
  };
});
afterEach(() => vi.unstubAllGlobals());

it("copies on a page served over plain HTTP", async () => {
  await copyText("SELECT 1");
  expect(copied).toBe("SELECT 1");
});

it("copies from a dialog, that takes the focus back from the rest of the page", async () => {
  render(
    <Dialog open>
      <DialogContent aria-describedby={undefined}>
        <DialogTitle>Replace your query?</DialogTitle>
        <button>Copy my query</button>
      </DialogContent>
    </Dialog>,
  );
  const button = screen.getByRole("button", { name: "Copy my query" });
  button.focus();
  await copyText("SELECT 1");
  expect(copied).toBe("SELECT 1");
  expect(button).toHaveFocus();
});

it("fails when the browser copies nothing", async () => {
  document.execCommand = () => false;
  await expect(copyText("SELECT 1")).rejects.toThrow("did not copy");
});
