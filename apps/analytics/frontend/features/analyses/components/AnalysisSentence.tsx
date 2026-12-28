import { Fragment } from 'react'
import { WordMenu } from '@stratif-io/design-system'
import { Ending } from '@/features/question/components/Ending'
import { EventWord } from '@/features/question/components/EventWord'
import { UnitWord } from '@/features/question/components/UnitWord'
import { useAsk } from '@/features/question/hooks/useAsk'
import { useProperties } from '@/features/question/hooks/useWarehouse'
import { optionOf } from '@/features/question/options'
import { propertyNamed } from '@/lib/conditions'
import { capital } from '@/lib/words'
import type { Analysis } from '@/types'
import type { useAnalysis } from '../hooks/useAnalysis'
import { piecesOf } from '../question'

interface Props extends Pick<
  ReturnType<typeof useAnalysis>,
  'words' | 'unit' | 'units' | 'hasEvent'
> {
  analysis: Analysis
}

/** The question of an analysis. Its words are menus. */
export function AnalysisSentence({ analysis, words, unit, units, hasEvent }: Props) {
  const ask = useAsk()
  const properties = useProperties().filter(({ name }) => name !== 'user_id')
  return (
    <>
      {piecesOf(analysis.question, words).map((piece, i) => {
        if (typeof piece === 'string') return <Fragment key={i}>{piece}</Fragment>
        const word = analysis.words[piece.word]
        const value = words[piece.word]
        const name = capital(piece.word)
        const change = (next: string | null) => ask({ words: { [piece.word]: next } })
        if (word.kind === 'unit') return <UnitWord key={i} unit={unit} units={units} {...piece} />
        if (word.kind === 'event')
          return (
            <EventWord
              key={i}
              name={name}
              value={value || null}
              any={word.any ?? (value ? undefined : 'an event')}
              end={piece.end}
              onChange={change}
            />
          )
        if (word.kind === 'choice') {
          const said = (option: string) => (piece.many ? `${option}s` : option)
          return (
            <WordMenu
              key={i}
              name={name}
              word={value ? said(value) : word.any}
              end={piece.end}
              options={[
                { value: '', label: word.any },
                ...word.options.map((option) => ({ value: option, label: said(option) })),
              ]}
              values={[value]}
              onChange={([next]) => change(next || null)}
            />
          )
        }
        return (
          <WordMenu
            key={i}
            name={name}
            word={value ? propertyNamed(value, properties).label : 'a property'}
            end={piece.end}
            options={properties.map(optionOf)}
            values={value ? [value] : []}
            onChange={([next]) => change(next)}
          />
        )
      })}{' '}
      <Ending every={hasEvent} />
    </>
  )
}
