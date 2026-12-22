/** Copies text. Browsers hide `navigator.clipboard` over plain HTTP. */
export async function copyText(text: string): Promise<void> {
  // eslint-disable-next-line no-restricted-properties
  const { clipboard } = navigator;
  if (clipboard) return clipboard.writeText(text);
  const field = document.createElement("textarea");
  field.value = text;
  document.body.append(field);
  field.focus();
  field.select();
  document.execCommand("copy");
  field.remove();
}
