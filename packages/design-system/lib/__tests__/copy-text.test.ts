import { expect, it, vi } from "vitest";
import { copyText } from "../copy-text";

it("copies on a page served over plain HTTP", async () => {
  vi.stubGlobal("navigator", { ...navigator, clipboard: undefined });
  const copied: string[] = [];
  document.execCommand = () => {
    copied.push((document.activeElement as HTMLTextAreaElement).value);
    return true;
  };

  await copyText("SELECT 1");
  vi.unstubAllGlobals();
  expect(copied).toEqual(["SELECT 1"]);
});
