import { Button, copyText, toast } from '@stratif-io/design-system'

/** What is left of a page that stopped working. */
export function Crash({ error }: { error: Error }) {
  const copy = async () => {
    await copyText(`${error.stack}`)
    toast.success('Copied')
  }
  return (
    <div className="mx-auto flex min-h-full max-w-xl flex-col justify-center p-6">
      <h1 className="type-title">This page stopped working</h1>
      <p className="mt-2 text-[15.5px] text-muted-foreground">
        Reloading usually repairs it. If it comes back, send the details to whoever looks after
        stratif.io for you.
      </p>
      {import.meta.env.DEV && (
        <code className="mt-4 rounded-lg bg-muted p-3 text-[13px] text-destructive">
          {error.message}
        </code>
      )}
      <div className="mt-6 flex flex-wrap gap-2">
        <Button onClick={() => window.location.reload()}>Reload</Button>
        <Button variant="secondary" asChild>
          <a href="/">Go to the overview</a>
        </Button>
        <Button variant="ghost" onClick={copy}>
          Copy the details
        </Button>
      </div>
    </div>
  )
}
