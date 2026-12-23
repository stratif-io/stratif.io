import { useMutation } from '@tanstack/react-query'
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
  toast,
} from '@stratif-io/design-system'
import { useAnalytics } from '@/lib/analytics'
import { downloadCsv } from '@/lib/csv'
import { downloadXlsx } from '@/lib/download-xlsx'
import { capital } from '@/lib/words'

export interface DownloadMenuProps {
  /** The name of the file: "events". */
  name: string
  /** What is in it: "The first 1,000 events". */
  note: string
  /** The names of the columns, then the rows. */
  sheet: () => unknown[][] | Promise<unknown[][]>
}

/** Takes the rows of a table away. */
export function DownloadMenu({ name, note, sheet }: DownloadMenuProps) {
  const { track } = useAnalytics()
  const { mutate: save, isPending } = useMutation({
    mutationFn: async (format: 'csv' | 'xlsx') => {
      const rows = await sheet()
      if (format === 'csv') downloadCsv(`${name}.csv`, rows)
      else await downloadXlsx(`${name}.xlsx`, capital(name), rows)
      track('export_triggered', { format })
    },
    onError: (error) => toast.error(`The file could not be saved: ${error.message}`),
  })
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" loading={isPending}>
          Download
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel className="text-[12.5px] font-normal text-faint">
          {note}
        </DropdownMenuLabel>
        <DropdownMenuItem onSelect={() => save('csv')}>CSV</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => save('xlsx')}>Excel</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
