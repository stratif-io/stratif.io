import { useState } from 'react'
import { Beads, Segmented, Skeleton, cn, deal, type BeadsProps } from '@stratif-io/design-system'
import { Link, useSearchParams } from 'react-router-dom'
import { said } from '@/features/analyses/answer'
import { beadsOf } from '@/features/analyses/beads'
import { useAnalyses } from '@/features/analyses/hooks/useAnalyses'
import { useAnalysis } from '@/features/analyses/hooks/useAnalysis'
import { useDoors } from '@/features/analyses/hooks/useDoors'
import { analysisPath } from '@/features/analyses/path'
import { Failed } from '@/features/question/components/Failed'
import { useAddressOf, useAsk } from '@/features/question/hooks/useAsk'
import { useFollow } from '@/features/question/hooks/useFollow'
import { useScope } from '@/features/question/hooks/useScope'
import { EVENT, useProperties } from '@/features/question/hooks/useWarehouse'
import { propertyNamed } from '@/lib/conditions'
import { capital, people } from '@/lib/words'
import type { Analysis, Stitch } from '@/types'

const PATH = analysisPath('engagement')
const WORD = 'by'
const EVERYBODY = ''
/** Whom a thread finds behind each colour. */
const BEHIND: Stitch[][] = [
  [{ once: true }],
  [
    { once: true, not: true },
    { returned: true, not: true },
  ],
  [{ returned: true }],
]

/** Everybody as if they were a hundred: how much they do, and who does more than the others. */
export function Engagement() {
  const { data, error } = useAnalyses()
  const analysis = data?.find(({ id }) => analysisPath(id) === PATH)
  if (analysis) return <Hundred analysis={analysis} />
  return error || data ? null : <Waiting />
}

function Hundred({ analysis }: { analysis: Analysis }) {
  const [address] = useSearchParams()
  const ask = useAsk()
  const addressOf = useAddressOf()
  const { sew } = useFollow()
  const { filters } = useScope()
  const { words, query, shown, isEmpty } = useAnalysis(analysis, address)
  const doors = useDoors(analysis, shown)
  const splits = useSplits(analysis, words[WORD])

  const old = query.isPlaceholderData
  // With a condition, a thread only sees the events that fit: it would find other people.
  const canBeAll = !Object.values(filters).some(Boolean)
  const asked = address.get(WORD) ?? (canBeAll ? EVERYBODY : words[WORD])
  const isAll = useLast(asked === EVERYBODY, old)

  if (query.error) return <Failed query={query} />
  if (isEmpty) return null
  if (!shown) return <Waiting />
  const beads = beadsOf(shown, doors)
  const all = togetherOf(beads)
  return (
    <section>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <h2
          className={cn(
            'text-balance text-[17px] font-[640] leading-tight [font-stretch:92%]',
            fading(old)
          )}
        >
          <Link
            to={addressOf({ path: PATH, words })}
            className="decoration-[1.5px] underline-offset-4 hover:underline"
          >
            {isAll ? sentenceOf(beads.kinds, all) : said(shown.title, shown)}
          </Link>
        </h2>
        <Segmented
          label="Everybody, or by"
          options={[
            ...(canBeAll ? [{ value: EVERYBODY, label: 'Everybody' }] : []),
            ...splits.map(({ name, label }) => ({
              value: name,
              label: name === EVENT.name ? 'First event' : capital(label),
            })),
          ]}
          value={asked ?? EVERYBODY}
          onChange={(by) => ask({ words: { [WORD]: by || null }, replace: true })}
          className="max-w-full overflow-x-auto"
        />
      </div>
      <Beads
        {...(isAll ? { ...beads, packs: byKind(beads.kinds, all, sew), rest: undefined } : beads)}
        className={cn('mt-5', fading(old))}
      />
    </section>
  )
}

/** An answer that comes at once has no time to be pale. */
const fading = (old: boolean) =>
  cn('transition-opacity duration-200', old && 'opacity-40 delay-150')

const Waiting = () => (
  <div>
    <span className="sr-only">Asking your warehouse</span>
    <Skeleton className="h-[22px] w-2/3" />
    <Skeleton className="mt-6 h-[300px]" />
  </div>
)

/** What it was for the answer that is on the screen. */
function useLast<Value>(value: Value, old: boolean): Value {
  const [last, setLast] = useState(value)
  if (!old && last !== value) setLast(value)
  return old ? last : value
}

/** What tells people apart: the first property of each kind that the question is about. */
function useSplits({ words }: Analysis, by?: string) {
  const properties = useProperties()
  const kinds = Object.values(words).flatMap((word) =>
    word.kind === 'property' ? word.categories : []
  )
  const splits = kinds.flatMap((kind) => properties.find(({ category }) => category === kind) ?? [])
  if (!by || splits.some(({ name }) => name === by)) return splits
  return [...splits, propertyNamed(by, properties)]
}

/** How many people of each kind there are, whatever their pack. */
const togetherOf = ({ kinds, packs, rest = [] }: BeadsProps) =>
  kinds.map((_, i) => packs.reduce((sum, { counts }) => sum + counts[i], rest[i] ?? 0))

/** The packs of everybody: those of each kind. */
const byKind = (
  kinds: string[],
  all: number[],
  sew: (...stitches: Stitch[]) => void
): BeadsProps['packs'] =>
  kinds.map((name, i) => ({
    name,
    counts: all.map((count, k) => (k === i ? count : 0)),
    onSelect: all[i] ? () => sew(...BEHIND[i]) : undefined,
  }))

/** "Out of 100 people, 47 did a single thing and 12 came back on another day". */
function sentenceOf(kinds: string[], all: number[]) {
  const [beads] = deal([all])
  const last = kinds.length - 1
  const said = (i: number) => `${beads[i] || (all[i] ? 'less than one' : 'none')} ${kinds[i]}`
  return `Out of ${people(beads.reduce((sum, n) => sum + n, 0))}, ${said(0)} and ${said(last)}`
}
