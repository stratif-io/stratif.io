const plain = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** What is typed finds a name whatever its accents and its capitals: "bati" is in "Bâtisud". */
export function finder(typed: string) {
  const wanted = plain(typed.trim());
  return (name: string) => plain(name).includes(wanted);
}
