/** Copies text, or fails. Browsers hide `navigator.clipboard` over plain HTTP. */
export async function copyText(text: string): Promise<void> {
  // eslint-disable-next-line no-restricted-properties
  const { clipboard } = navigator;
  if (clipboard) return clipboard.writeText(text);
  const before = document.activeElement as HTMLElement | null;
  const field = document.createElement("textarea");
  field.value = text;
  // A dialog takes the focus back from the rest of the page.
  (before?.closest("[role=dialog]") ?? document.body).append(field);
  field.focus();
  field.select();
  const isCopied = document.execCommand("copy");
  field.remove();
  before?.focus();
  if (!isCopied) throw new Error("The browser did not copy the text");
}
