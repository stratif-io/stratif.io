/** Save rows as an Excel file. The library is large: it is loaded on the first export. */
export async function downloadXlsx(filename: string, sheet: string, rows: unknown[][]) {
  const { utils, writeFile } = await import('xlsx')
  const book = utils.book_new()
  utils.book_append_sheet(book, utils.aoa_to_sheet(rows), sheet)
  writeFile(book, filename)
}
