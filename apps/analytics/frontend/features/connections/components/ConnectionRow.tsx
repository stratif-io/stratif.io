import { useState } from 'react'
import { format } from 'date-fns'
import { Trash2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@stratif-io/design-system'
import { DbLogo } from '@/components/DbLogo'
import type { Connection } from '@/types'
import { engineName } from '../engines'
import { useDeleteConnection, useTestConnection } from '../hooks/useConnectionsData'
import { Problem } from './Step'

/** A connection in the list: its settings, whether it answers, and the way to remove it. */
export function ConnectionRow({ connection }: { connection: Connection }) {
  const { id, name, db_type, created_at } = connection
  const test = useTestConnection()
  const remove = useDeleteConnection()
  const [isAsking, setAsking] = useState(false)
  const reason = test.error?.message ?? test.data?.error

  return (
    <li className="relative flex items-center gap-x-3.5 gap-y-2 border-b py-3 hover:bg-accent/50 max-desk:flex-wrap">
      <span className="grid size-9 shrink-0 place-items-center max-desk:hidden">
        <DbLogo dbType={db_type} size={20} />
      </span>
      <div className="min-w-0 flex-1 max-desk:basis-full">
        <Link
          to={`/connections/${id}`}
          className="block truncate text-[15px] font-[640] after:absolute after:inset-0"
        >
          {name}
        </Link>
        <p className="text-sm text-muted-foreground">
          {engineName(db_type)}, added on {format(new Date(created_at), 'MMM d, yyyy')}
        </p>
        <p role="status" className="text-sm empty:hidden">
          {test.isSuccess && test.data.ok && <span className="text-success">Connected</span>}
          {(test.isError || test.data?.ok === false) && (
            <span className="whitespace-pre-line break-words text-hot-ink">Failed: {reason}</span>
          )}
        </p>
      </div>
      <div className="relative flex shrink-0 items-center gap-1 max-desk:-ml-px">
        <Button
          size="sm"
          variant="outline"
          loading={test.isPending}
          onClick={() => test.mutate(id)}
        >
          Test connection
        </Button>
        <Button
          size="icon"
          variant="ghost"
          aria-label="Delete connection"
          onClick={() => {
            remove.reset()
            setAsking(true)
          }}
          className="text-muted-foreground"
        >
          <Trash2 className="size-4" aria-hidden="true" />
        </Button>
      </div>

      <Dialog open={isAsking} onOpenChange={setAsking}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete connection?</DialogTitle>
            <DialogDescription>
              “{name}” will be permanently removed. This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          {remove.error && <Problem>{remove.error.message}</Problem>}
          <DialogFooter>
            <Button variant="outline" disabled={remove.isPending} onClick={() => setAsking(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              loading={remove.isPending}
              onClick={() => remove.mutate(id, { onSuccess: () => setAsking(false) })}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </li>
  )
}
