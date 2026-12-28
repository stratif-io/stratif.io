import { verbOf } from '@/lib/words'

/** The place of a word in a question. */
interface Place {
  word: string
  /** "{unit}s": there are several of them. */
  many: boolean
  /** What stays next to it: a comma. */
  end: string
}

const PLACE = /^\{(\w+)\}(s?)(,?)$/

/**
 * "Each {unit}, how many…" in pieces: its text, and the places of its words. "Do people do {event}"
 * is "do people see {event}" when the event is a page.
 */
export const piecesOf = (question: string, words: Record<string, string>): (string | Place)[] =>
  question
    .replace(/\bdo (?=\{(\w+)\})/g, (_, word) => `${verbOf(words[word], 'do')} `)
    .split(/(\{\w+\}s?,?)/)
    .filter(Boolean)
    .map((piece) => {
      const place = piece.match(PLACE)
      return place ? { word: place[1], many: place[2] === 's', end: place[3] } : piece
    })
