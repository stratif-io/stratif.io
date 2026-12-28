import { useState } from 'react'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  copyText,
} from '@stratif-io/design-system'

interface ReplaceProps {
  /** The query that somebody wrote, and that the pages read. */
  query: string
  /** What takes its place, once somebody wants it. */
  replace?: () => void
  onClose: () => void
}

/** Nobody loses a query that they wrote without knowing it. */
export function Replace({ query, replace, onClose }: ReplaceProps) {
  const [said, setSaid] = useState('Copy my query')
  return (
    <Dialog open={Boolean(replace)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Replace your query?</DialogTitle>
          <DialogDescription>
            Your pages read the query that you wrote. This takes its place, and stratif.io does not
            keep a copy of it.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() =>
              void copyText(query).then(
                () => setSaid('Copied'),
                () => setSaid('Your browser did not copy it')
              )
            }
          >
            {said}
          </Button>
          <Button variant="outline" onClick={onClose}>
            Keep my query
          </Button>
          <Button
            onClick={() => {
              onClose()
              replace!()
            }}
          >
            Replace it
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
