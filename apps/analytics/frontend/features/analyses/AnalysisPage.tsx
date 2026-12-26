import { useParams, useSearchParams } from 'react-router-dom'
import { Answer } from '@stratif-io/design-system'
import { Failed } from '@/features/question/components/Failed'
import { QuestionPage } from '@/features/question/components/QuestionPage'
import { useLonger } from '@/features/question/hooks/useLonger'
import { literal, useSqlWords } from '@/features/question/hooks/useSqlWords'
import { useEvents } from '@/features/question/hooks/useWarehouse'
import { capital } from '@/lib/words'
import type { Analysis } from '@/types'
import { said } from './answer'
import { AnalysisFigure } from './components/AnalysisFigure'
import { AnalysisSentence } from './components/AnalysisSentence'
import { AnalysisTable } from './components/AnalysisTable'
import { useAnalyses } from './hooks/useAnalyses'
import { useAnalysis } from './hooks/useAnalysis'
import { useDoors } from './hooks/useDoors'
import { useWordsInAddress } from './hooks/useWords'

/** Every standard analysis: the server gives its question, then its answer. */
export function AnalysisPage() {
  const { id } = useParams()
  const query = useAnalyses()
  const analysis = query.data?.find((one) => one.id === id)
  if (query.error) return <Failed query={query} className="mt-4" />
  if (analysis) return <Question key={id} analysis={analysis} />
  return <Answer title={query.data ? `There is no analysis named “${id}”` : null} />
}

function Question({ analysis }: { analysis: Analysis }) {
  const [address] = useSearchParams()
  const { data: events } = useEvents()
  const { query, shown, sql, isEmpty, ...question } = useAnalysis(analysis, address)
  const { words, unit } = question
  useWordsInAddress(words)
  const doors = useDoors(analysis, shown)
  const longer = useLonger()
  const sqlWords = useSqlWords({
    Unit: [literal(unit)],
    ...Object.fromEntries(
      Object.entries(words).map(([name, value]) => [capital(name), value ? [literal(value)] : []])
    ),
  })
  return (
    <QuestionPage
      chart={analysis.id}
      query={query}
      answer={
        shown && {
          title: said(shown.title, shown),
          detail: said(shown.detail, shown),
          next: shown.rows.length ? undefined : longer,
        }
      }
      isEmpty={isEmpty || events?.length === 0}
      views={['chart', 'table', 'sql']}
      table={shown && <AnalysisTable shown={shown} doors={doors} />}
      sql={sql}
      words={sqlWords}
      sentence={<AnalysisSentence analysis={analysis} {...question} />}
    >
      {shown && <AnalysisFigure analysis={analysis} shown={shown} doors={doors} />}
    </QuestionPage>
  )
}
