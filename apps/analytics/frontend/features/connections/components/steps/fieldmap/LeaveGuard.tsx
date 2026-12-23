import { useBlocker } from 'react-router-dom'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@stratif-io/design-system'

interface LeaveGuardProps {
  /** How many suggestions wait for an answer. */
  waiting: number
  onForget: () => void
  onAccept: () => void
}

/** Nobody leaves suggestions behind without knowing it. */
export function LeaveGuard({ waiting, onForget, onAccept }: LeaveGuardProps) {
  const blocker = useBlocker(waiting > 0)
  const isOne = waiting === 1
  const leave = (settle: () => void) => () => {
    settle()
    blocker.proceed?.()
  }
  return (
    <Dialog open={blocker.state === 'blocked'} onOpenChange={(open) => !open && blocker.reset?.()}>
      <DialogContent data-testid="leave-guard-dialog">
        <DialogHeader>
          <DialogTitle>Unconfirmed suggestions</DialogTitle>
          <DialogDescription>
            {waiting} auto-detected {isOne ? 'field waits' : 'fields wait'} for your review. Accept{' '}
            {isOne ? 'it' : 'them all'} now, or stay on this step to confirm{' '}
            {isOne ? 'it' : 'each one'}.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => blocker.reset?.()}>
            Stay and review
          </Button>
          <Button variant="outline" onClick={leave(onForget)}>
            Leave anyway
          </Button>
          <Button onClick={leave(onAccept)}>Accept all &amp; continue</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
