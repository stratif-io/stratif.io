import { describe, expect, it } from 'vitest'
import { canSkip, isAgain, readSteps, wordsOf } from '../steps'

const read = (events: string, optional?: string) =>
  readSteps(new URLSearchParams({ events, ...(optional && { optional }) }))
/** "a (b) c": people can skip b. */
const said = (events: string, optional?: string) =>
  read(events, optional)
    .map(({ name, optional }) => (optional ? `(${name})` : name))
    .join(' ')

describe('the steps of an address', () => {
  it('are in their order, and people can skip some of them', () => {
    expect(said('a,b,c')).toBe('a b c')
    expect(said('a,b,c', '2')).toBe('a (b) c')
    expect(said('a,b,c,d,e', '4,2')).toBe('a (b) c (d) e')
  })

  it.each([
    ['the first one', 'a,b,c', '1', 'a b c'],
    ['the last one', 'a,b,c', '3', 'a b c'],
    ['no such step', 'a,b,c', '7,x', 'a b c'],
    ['two in a row', 'a,b,c,d', '2,3', 'a (b) c d'],
    ['the same event as the next one', 'a,b,b,c', '2', 'a b b c'],
  ])('leaves out a mark that makes no sense: %s', (_, events, optional, steps) => {
    expect(said(events, optional)).toBe(steps)
  })

  it('goes back to the same address', () => {
    expect(wordsOf(read('a,b,c,d', '3'))).toEqual({ events: 'a,b,c,d', optional: '3' })
    expect(wordsOf(read('a,b'))).toEqual({ events: 'a,b', optional: null })
  })

  it('can have a comma in their name', () => {
    const steps = [{ name: 'Signed up, with Google' }, { name: 'Paid' }]
    const { events } = wordsOf(steps)
    expect(events).toBe('Signed up\\, with Google,Paid')
    expect(read(events!).map(({ name }) => name)).toEqual(steps.map(({ name }) => name))
  })

  it('forgets a mark that a change makes senseless', () => {
    const steps = read('a,b,c', '2')
    expect(wordsOf(steps.slice(0, 2))).toEqual({ events: 'a,b', optional: null })
  })
})

describe('isAgain', () => {
  it('is for what people have done already, at a step that nobody can skip', () => {
    const again = (events: string, optional?: string) => {
      const steps = read(events, optional)
      return steps.flatMap((_, k) => (isAgain(steps, k) ? k + 1 : []))
    }
    expect(again('a,b,a,b')).toEqual([3, 4])
    expect(again('a,b,c,b', '2')).toEqual([])
  })
})

describe('canSkip', () => {
  it('is for a step between two that nobody can skip', () => {
    const possible = (events: string, optional?: string) => {
      const steps = read(events, optional)
      return steps.filter((_, k) => canSkip(steps, k)).map(({ name }) => name)
    }
    expect(possible('a,b,c,d')).toEqual(['b', 'c'])
    expect(possible('a,b,c,d', '2')).toEqual(['b'])
    expect(possible('a,b,c,d', '3')).toEqual(['c'])
    expect(possible('a,b')).toEqual([])
    expect(possible('a,b,b')).toEqual([])
  })
})
