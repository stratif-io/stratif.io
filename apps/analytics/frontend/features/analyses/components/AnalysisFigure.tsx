import { Bars, Beads, Clock, Columns, Layers, tone, toneAt } from '@stratif-io/design-system'
import { useAsk } from '@/features/question/hooks/useAsk'
import { useScope } from '@/features/question/hooks/useScope'
import { useZoom } from '@/features/question/hooks/useZoom'
import { bucketNames, openEnds } from '@/lib/buckets'
import { clock } from '@/lib/period'
import { often } from '@/lib/words'
import type { Analysis, AnalysisValue } from '@/types'
import { subjectsOf, written, type Shown } from '../answer'
import { beadsOf } from '../beads'
import type { Doors } from '../hooks/useDoors'

interface Props {
  analysis: Pick<Analysis, 'figure' | 'counts' | 'people'>
  /** What the page asks: its answer may still be on its way. */
  words: Record<string, string>
  shown: Shown
  doors: Doors
}

/** The rows of an answer, drawn the way its analysis asks for. */
export function AnalysisFigure(props: Props) {
  if (!props.shown.rows.length) return null
  const Figure = {
    columns: AsColumns,
    layers: AsLayers,
    ranks: AsRanks,
    clock: AsClock,
    beads: AsBeads,
  }[props.analysis.figure]
  return <Figure {...props} />
}

const HEIGHT = 'max-desk:h-[420px]' // on a small screen, the page leaves it to the figure

function AsColumns({ shown, doors }: Props) {
  const subjects = subjectsOf(shown)
  return (
    <Columns
      rows={shown.rows.map(([, value], i) => ({
        ...subjects[i],
        value: Number(value),
        onSelect: doors(i, 1),
      }))}
      scale={shown.columns[0].name}
      className={HEIGHT}
    />
  )
}

function AsLayers({ analysis, shown, doors }: Props) {
  const { period } = useScope()
  const zoom = useZoom()
  const { columns, rows, unit } = shown
  const days = rows.map(([day]) => String(day))
  const isUnder = (values: AnalysisValue[]) => values.some((value) => Number(value) < 0)
  const layers = columns.slice(1).map(({ name }, i) => ({
    name,
    values: rows.map((row) => row[i + 1] as number | null),
    onSelect: analysis.people[name] ? (at: number) => doors(at, i + 1)?.() : undefined,
  }))
  const above = layers.filter(({ values }) => !isUnder(values))
  return (
    <Layers
      layers={layers.map((layer) => ({
        ...layer,
        fill: isUnder(layer.values)
          ? 'hsl(var(--hot))'
          : tone(toneAt(above.indexOf(layer), above.length)).fill,
      }))}
      {...bucketNames(days, unit)}
      unit={analysis.counts}
      open={{ ...openEnds(days, unit, clock()), first: false }}
      onStretch={zoom(days, unit, period, ['hour'])}
      className={HEIGHT}
    />
  )
}

function AsRanks({ shown, doors }: Props) {
  const { columns, rows, by } = shown
  const [first, ...heads] = columns
  const subjects = subjectsOf(shown)
  // A second bar is on the same scale as the first, or it is only a number.
  const drawn = heads[0].kind === heads[1]?.kind ? 2 : 1
  return (
    <Bars
      name={by?.label ?? first.name}
      heads={heads.map(({ name }) => name)}
      rows={rows.map(([, ...values], i) => ({
        ...subjects[i],
        values: values.slice(0, drawn).map(Number),
        numbers: values.map((value, k) => {
          const [text, onSelect] = [written(value, heads[k].kind), doors(i, k + 1)]
          return onSelect ? { text, onSelect } : text
        }),
      }))}
    />
  )
}

function AsClock({ words, shown, doors }: Props) {
  const ask = useAsk()
  const [week, ...days] = shown.columns.slice(1).map(({ name }) => name)
  return (
    <Clock
      days={[week, ...days].map((name, i) => ({
        name,
        values: shown.rows.map((row) => row[i + 1] as number | null),
      }))}
      day={days.indexOf(words.day) + 1}
      onDay={(day) => ask({ words: { day: day ? days[day - 1] : null } })}
      says={(value, { name }) => often(value, name === week ? 'day' : name)}
      onSelect={({ day, hour }) => doors(hour, day + 1)?.()}
    />
  )
}

const AsBeads = ({ shown, doors }: Props) => <Beads {...beadsOf(shown, doors)} />
