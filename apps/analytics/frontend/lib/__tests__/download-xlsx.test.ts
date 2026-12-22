import { utils, writeFile } from 'xlsx'
import { downloadXlsx } from '../download-xlsx'

vi.mock('xlsx', async (original) => ({
  ...(await original<typeof import('xlsx')>()),
  writeFile: vi.fn(),
}))

it('saves the rows in a sheet', async () => {
  await downloadXlsx('events.xlsx', 'Events', [
    ['name', 'count'],
    ['signup', 2],
  ])
  const [book, filename] = vi.mocked(writeFile).mock.lastCall!
  expect(filename).toBe('events.xlsx')
  expect(utils.sheet_to_json(book.Sheets.Events)).toEqual([{ name: 'signup', count: 2 }])
})
