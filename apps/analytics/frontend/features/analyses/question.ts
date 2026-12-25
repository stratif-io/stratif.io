/** The place of a word in a question. */
interface Place {
  word: string
  /** "{unit}s": there are several of them. */
  many: boolean
  /** What stays next to it: a comma. */
  end: string
}

const PLACE = /^\{(\w+)\}(s?)(,?)$/

/** "Each {unit}, how many…" in pieces: its text, and the places of its words. */
export const piecesOf = (question: string): (string | Place)[] =>
  question
    .split(/(\{\w+\}s?,?)/)
    .filter(Boolean)
    .map((piece) => {
      const place = piece.match(PLACE)
      return place ? { word: place[1], many: place[2] === 's', end: place[3] } : piece
    })
