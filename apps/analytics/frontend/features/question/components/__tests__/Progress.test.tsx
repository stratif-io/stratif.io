import { act, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAppStore } from '@/stores'
import { Progress } from '../Progress'

const store = useAppStore.getState
const start = (cardName: string, id = cardName) =>
  store().addQueryStart({ id, cardName, querySnippet: '' })

beforeEach(() => {
  store().clearQueryLog()
  store().setQueryCounts(0, 0)
})
afterEach(() => vi.useRealTimers())

describe('Progress', () => {
  it('follows the queries of the page: those that wait, those that run, those that are over', () => {
    const { container } = render(<Progress />)
    act(() => {
      ;['People', 'Visits', 'Story'].forEach((name) => start(name))
      store().addQueryStart({
        ...{ id: 'menu', cardName: 'Your events', querySnippet: '', auxiliary: true },
      })
      store().setQueryCounts(4, 1)
    })
    expect(container).toHaveTextContent('0 of 5 answers. Computing People, Visits, Story')
    act(() => {
      store().markQueryFinish('Visits', 'done')
      store().setQueryCounts(2, 2)
    })
    expect(container).toHaveTextContent('1 of 5 answers. Computing People, Story')
  })

  it('forgets what was over before the question', () => {
    vi.useFakeTimers()
    start('Funnel')
    store().markQueryFinish('Funnel', 'done')
    vi.advanceTimersByTime(10)
    const { container } = render(<Progress />)
    act(() => {
      start('Cohorts')
      store().setQueryCounts(1, 0)
    })
    expect(container).toHaveTextContent(/^Computing Cohorts$/)
  })

  it('does not count what nobody waits for any more', () => {
    const { container } = render(<Progress />)
    act(() => {
      ;['Paths', 'People'].forEach((name) => start(name))
      store().markQueryFinish('Paths', 'stopped')
      store().setQueryCounts(1, 0)
    })
    expect(container).toHaveTextContent(/^Computing People$/)
  })
})
