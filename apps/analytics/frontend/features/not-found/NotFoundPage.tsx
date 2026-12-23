import { useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Button } from '@stratif-io/design-system'
import { useTheme } from '@/hooks'
import { TYPOGRAPHY } from '@/lib/constants'
import { cn } from '@/lib/utils'

/** A wrong address: we show it, a mistake in it is easy to see. */
export function NotFoundPage() {
  const { pathname } = useLocation()
  useTheme() // the menu does it everywhere else, and there is none here
  useEffect(() => {
    document.title = 'Not found — stratif.io'
  }, [])

  return (
    <main
      id="main-content"
      className="mx-auto flex min-h-dvh max-w-xl flex-col items-start justify-center p-6"
    >
      <h1 className={cn(TYPOGRAPHY.pageTitle, '[overflow-wrap:anywhere]')}>
        There is nothing at {pathname}
      </h1>
      <div className="mt-6 flex flex-wrap gap-2">
        <Button asChild size="lg">
          <Link to="/dashboard">Back to the overview</Link>
        </Button>
        <Button asChild size="lg" variant="ghost">
          <a href="https://docs.stratif.io" target="_blank" rel="noopener noreferrer">
            Read the documentation
          </a>
        </Button>
      </div>
    </main>
  )
}
