import { useEffect, useId, useRef, useState } from 'react'
import { Play } from 'lucide-react'
import { Button, Checkbox, PageHeader, count } from '@stratif-io/design-system'
import { useAnalytics } from '@/lib/analytics'
import { CatalogBrowser } from './components/CatalogBrowser'
import { LastQueries } from './components/LastQueries'
import { QueryEditor, type Editor } from './components/QueryEditor'
import { ResultsPanel } from './components/ResultsPanel'
import { useQueryStudio, type Origin } from './hooks/useQueryStudio'
import { MOST } from './sql'

const CMD = /Mac/.test(navigator.platform) ? 'Cmd' : 'Ctrl'

const LINES: Record<Origin, string> = {
  question: 'This is the query of your last question. Change it, then run it.',
  proposal: 'Start from this one. Change it, then run it.',
  nothing: 'Write a query, then run it.',
}

/** For the questions that no sentence asks. */
export function QueryStudioPage() {
  const { track } = useAnalytics()
  useEffect(() => track('sql_studio_opened'), [track])

  const { sql, origin, write, last, takeAgain, result, isCut, isRunning, run } = useQueryStudio()
  const editor = useRef<Editor>(null)
  const [isLimited, setLimited] = useState(true)
  const limit = useId()

  const format = async () => {
    const { prettySql } = await import('@stratif-io/design-system/lib/format-sql')
    write(prettySql(sql))
  }

  return (
    <div className="flex min-h-full flex-col">
      <PageHeader title="Ask it yourself" subtitle={LINES[origin]} />
      <div className="mt-[22px] grid flex-1 grid-cols-[186px_minmax(0,1fr)] gap-9 max-desk:block">
        <div className="relative *:absolute *:inset-0 max-desk:hidden">
          <CatalogBrowser
            onTable={(name) =>
              sql.trim()
                ? editor.current?.insert(name, ' ')
                : write(`SELECT * FROM ${name} LIMIT 100`)
            }
            onColumn={(name) => editor.current?.insert(name, ', ')}
          />
        </div>
        <div className="flex min-w-0 flex-col">
          <QueryEditor
            ref={editor}
            value={sql}
            onChange={write}
            onRun={() => run(isLimited)}
            onFormat={() => void format()}
          />
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <Button
              size="sm"
              loading={isRunning}
              disabled={!sql.trim()}
              onClick={() => run(isLimited)}
            >
              {!isRunning && <Play aria-hidden="true" className="size-4" />}
              Run
            </Button>
            <span className="text-faint max-[1180px]:hidden">or {CMD} + Enter</span>
            <label
              htmlFor={limit}
              className="ml-auto flex cursor-pointer items-center gap-2 text-muted-foreground max-desk:min-h-11"
            >
              <Checkbox
                id={limit}
                checked={isLimited}
                onCheckedChange={(on) => setLimited(on === true)}
              />
              {count(MOST)} rows at most
            </label>
            <span className="flex max-desk:-ml-3">
              <LastQueries last={last} onTake={takeAgain} />
              <Button variant="ghost" size="sm" onClick={() => void format()}>
                Format
              </Button>
              <Button variant="ghost" size="sm" onClick={() => write('')}>
                Clear
              </Button>
            </span>
          </div>
          <div className="mt-5 flex flex-1 flex-col">
            <ResultsPanel result={result} isCut={isCut} isRunning={isRunning} />
          </div>
        </div>
      </div>
    </div>
  )
}
