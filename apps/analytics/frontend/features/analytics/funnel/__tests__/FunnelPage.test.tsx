import { colourAt } from '@stratif-io/design-system'
import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { iconsIn, openPage, type Answer } from '@/test/app'
import { FunnelPage } from '../FunnelPage'

const AUTUMN = 'from=2026-09-14&to=2026-12-13&per=week'
const FUNNEL = (asked: URLSearchParams) => ({
  sql: ["SELECT … WHERE event_name = 'Signed up'", 'SELECT COUNT(*)'],
  data: asked
    .get('events')!
    .split(',')
    .map((event, i) => ({ event, users: [1000, 600, 500, 300][i], occurrences: 1000 })),
})
const page = (address = `/funnel?${AUTUMN}`, answers: Record<string, Answer> = {}) =>
  openPage(<FunnelPage />, address, { '/api/path-funnel': FUNNEL, ...answers })
const sentence = () => document.querySelector('p')!.textContent
const word = (name: string | RegExp) => screen.findByRole('button', { name })

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('Funnel', () => {
  it('starts with steps that make sense, and puts them in the address', async () => {
    const { words } = page()
    expect(
      await screen.findByRole('heading', {
        name: '400 people did not go on to “Opened project” by Dec 13',
      })
    ).toBeVisible()
    expect(words().events).toBe('Signed up,Opened project,Created project,Upgraded plan')
    expect(sentence()).toMatch(
      /^How many people did Signed up, then Opened project, then Created project, then Upgraded plan +all together, +between Sep 14/
    )
  })

  it('says who stops when the period goes on', async () => {
    page('/funnel?from=2026-12-01&to=2026-12-23&per=week')
    expect(
      await screen.findByRole('heading', { name: '400 people stop before “Opened project”' })
    ).toBeVisible()
  })

  it('knows that a page is seen, not done', async () => {
    page(`/funnel?${AUTUMN}&events=/demo,/pricing,Signed+up,/welcome`)
    await screen.findByText(/^That is 40%/)
    expect(sentence()).toMatch(
      /^How many people saw \/demo, then \/pricing, then did Signed up, then saw \/welcome /
    )
  })

  it('says when a step is the same thing again', async () => {
    const back = page(`/funnel?${AUTUMN}&events=Signed+up,/demo,Signed+up`)
    await back.user.click(await word('See the ways from “Signed up” to “Signed up” again'))
    expect([back.path(), back.words()]).toEqual([
      '/paths',
      expect.objectContaining({ start: 'Signed up', end: 'Signed up' }),
    ])
    back.close()
    page(`/funnel?${AUTUMN}&events=Signed+up,/demo,Signed+up,/demo`)
    await word('Step 4: /demo')
    expect(sentence()).toMatch(
      /^How many people did Signed up, then saw \/demo, then did Signed up again, then saw \/demo again /
    )
  })

  it('asks about the steps of the address', async () => {
    const { asked } = page(`/funnel?${AUTUMN}&events=Signed+up,Opened+project`)
    await screen.findByText(/^That is 40%/)
    expect(asked('/api/path-funnel')).toEqual([
      expect.objectContaining({ events: 'Signed up,Opened project', start_date: '2026-09-14' }),
    ])
  })

  it('changes a step, adds one, and takes one away', async () => {
    const { user, words } = page(`/funnel?${AUTUMN}&events=Signed+up,Opened+project`)
    await user.click(await word('Step 2: Opened project'))
    await user.click(await screen.findByRole('option', { name: 'Created project' }))
    expect(words().events).toBe('Signed up,Created project')
    await user.click(await word('Add a step'))
    await user.click(await screen.findByRole('option', { name: 'Upgraded plan' }))
    expect(words().events).toBe('Signed up,Created project,Upgraded plan')
    await user.click(await word('Step 1: Signed up'))
    await user.click(await word('Remove this step'))
    expect(words().events).toBe('Created project,Upgraded plan')
  })

  it('keeps two steps at least, and ten at most', async () => {
    const { user, close } = page(`/funnel?${AUTUMN}&events=Signed+up,Opened+project`)
    await user.click(await word('Step 1: Signed up'))
    expect(screen.queryByRole('button', { name: 'Remove this step' })).not.toBeInTheDocument()
    close()
    page(`/funnel?${AUTUMN}&events=${Array(5).fill('Signed+up,Opened+project').join()}`)
    expect(await word('Step 10: Opened project')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Add a step' })).not.toBeInTheDocument()
  })

  it('follows those who got to a step, or stopped before it', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(360)
    const address = `/funnel?${AUTUMN}&events=Signed+up,Opened+project,Created+project`
    const follow = async (name: string) => {
      const { user, words, path, close } = page(address)
      await user.click(await word(name))
      const taken = [path(), JSON.parse(words().thread)]
      close()
      return taken
    }
    const [signed, opened] = [{ did: 'Signed up' }, { did: 'Opened project' }]
    const step = 'step 2, “Opened project”'
    expect(await follow(`Follow the 600 people of ${step}`)).toEqual(['/thread', [signed, opened]])
    expect(await follow(`Follow the 400 people who stopped before ${step}`)).toEqual([
      '/thread',
      [signed, { ...opened, not: true }],
    ])
  })

  describe('by country', () => {
    const [FR, DE] = [
      [600, 240, 60],
      [400, 360, 240],
    ]
    const GROUPS = (asked: URLSearchParams) => {
      const funnel = FUNNEL(asked)
      const data = funnel.data.map((step, i) => ({ ...step, users: FR[i] + DE[i] }))
      const to = (users: number[]) => users.slice(0, data.length)
      const groups = [
        { value: 'FR', users: to(FR) },
        { value: 'DE', users: to(DE) },
      ]
      const apart = [{ group: 'FR', from_step: 1, to_step: 2 }]
      return asked.has('by') ? { ...funnel, data, groups, others: null, apart } : funnel
    }
    const STEPS = `${AUTUMN}&events=Signed+up,Opened+project,Created+project`
    const groups = (more = '&by=country', width = 1100) => {
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width)
      return page(`/funnel?${STEPS}${more}`, { '/api/path-funnel': GROUPS })
    }
    const title = (name: RegExp) => screen.findByRole('heading', { level: 1, name })
    const radio = (name: string | RegExp) => screen.findByRole('radio', { name })

    it('says who stops more than the others', async () => {
      const { user, words, asked } = groups('')
      await user.click(await word('Split: all together'))
      await user.click(screen.getByRole('option', { name: 'country' }))
      expect(words().by).toBe('country')
      expect(asked('/api/path-funnel')[0].by).toBe('country')
      await title(/^In France, 40% go from “Signed up” to “Opened project”, against 90%/)
      expect(sentence()).toMatch(/Created project .*by country, +between Sep 14/)
    })

    it('goes back to everybody', async () => {
      const { user, words } = groups('&by=country&group=FR')
      await user.click(await word('Split: by country'))
      await user.click(screen.getByRole('option', { name: 'all together' }))
      expect(words()).not.toHaveProperty('by')
      expect(words()).not.toHaveProperty('group')
      await title(/^400 people did not go on to “Opened project” by Dec 13$/)
    })

    it('is not for an event, nor for each person', async () => {
      const { user } = groups('')
      await user.click(await word('Split: all together'))
      const options = screen.getAllByRole('option').map(({ textContent }) => textContent)
      expect(options).toEqual(['all together', 'country', 'device', 'plan'])
    })

    it('looks at one group, and says how far it goes', async () => {
      const { user, words } = groups()
      await user.click(await radio(/^Germany/))
      expect(words().group).toBe('DE')
      await title(/^In Germany, 60% go all the way, against 10% of the others/)
      await user.click(await radio(/^Everybody/))
      expect(words()).not.toHaveProperty('group')
    })

    it('goes back to the question before, not to each group', async () => {
      const { user, words, back } = groups('')
      await user.click(await word('Split: all together'))
      await user.click(screen.getByRole('option', { name: 'country' }))
      await user.click(await radio(/^Germany/))
      await user.click(await radio(/^France/))
      back()
      expect(words()).not.toHaveProperty('by')
    })

    it('has a place for the group that it names, and one for all the small ones', async () => {
      const small = Array.from({ length: 9 }, (_, k) => ({ value: `C${k}`, users: [90 - k, 9, 9] }))
      const answer = {
        data: FUNNEL(new URLSearchParams({ events: 'a,b,c' })).data,
        groups: [{ value: 'FR', users: [500, 400, 300] }, ...small],
        others: { groups: 30, users: [100, 50, 30] },
        apart: [{ group: 'C8', from_step: 1, to_step: 2 }],
      }
      const open = (more = '') => {
        vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1100)
        const address = `/funnel?${STEPS}&by=country${more}`
        return page(address, { '/api/path-funnel': answer })
      }
      const first = open()
      expect(await radio(/^C8/)).toBeVisible()
      // Five of the ones that have a row, and thirty more.
      expect(screen.getByTitle('35 others')).toBeVisible()
      first.close()
      open('&view=table')
      expect(await screen.findByRole('row', { name: /^30 others 100 50/ })).toBeVisible()
    })

    it('keeps its colours until the next answer is there', async () => {
      const { user } = page(`/funnel?${STEPS}&by=country`, {
        '/api/pivot?country': { data: [{ country: 'FR', count_events: 9, unique_users: 9 }] },
        '/api/path-funnel': (asked) =>
          asked.get('by') === 'country' ? GROUPS(asked) : new Promise<object>(() => {}),
      })
      const colour = async () => (await radio(/^France/)).querySelector('i')!.style.background
      await waitFor(async () => expect(await colour()).toBe(colourAt(0)))
      await user.click(await word('Split: by country'))
      await user.click(screen.getByRole('option', { name: 'device' }))
      expect(await word('Split: by device')).toBeVisible()
      expect(await colour()).toBe(colourAt(0))
    })

    it('follows the people of a group: those who started there', async () => {
      const { user, path, words } = groups('&by=country&group=DE')
      await user.click(await word('Follow the 360 people of step 2, “Opened project”'))
      expect([path(), JSON.parse(words().thread)]).toEqual([
        '/thread',
        [
          { did: 'Signed up' },
          { is: 'country', value: 'DE', step: true },
          { did: 'Opened project' },
        ],
      ])
    })

    it('and the people of a step, whatever their group', async () => {
      const { user, words } = groups()
      await user.click(await word('Follow the 600 people of step 2, “Opened project”'))
      expect(JSON.parse(words().thread)).toEqual([{ did: 'Signed up' }, { did: 'Opened project' }])
    })

    it('leads to the ways of the group, not to those of everybody', async () => {
      const { user, path, words } = groups('&by=country&group=DE')
      await user.click(await word('See their ways from “Signed up” to “Created project”'))
      const thread = [{ did: 'Signed up' }, { is: 'country', value: 'DE', step: true }]
      expect([path(), JSON.parse(words().who)]).toEqual([
        '/paths',
        [{ from: '2026-09-14', to: '2026-12-13', thread }],
      ])
    })

    it('puts every number in a table', async () => {
      groups('&by=country&view=table')
      const rows = await screen.findAllByRole('row')
      const cells = rows.map((row) => [...row.children].map(({ textContent }) => textContent))
      expect(cells).toEqual([
        ['Country', 'Signed up', 'Opened project', 'Created project', 'All the way'],
        ['Everybody', '1,000', '600 60%', '300 50%', '30%'],
        ['France', '600', '240 40%', '60 25%', '10%'],
        ['Germany', '400', '360 90%', '240 67%', '60%'],
      ])
      expect(rows.map(iconsIn).flat()).toEqual(['fr', 'de'])
    })

    it('has one row for the groups that nobody named', async () => {
      const others = { groups: 1, users: [100, 50, 30] }
      page(`/funnel?${STEPS}&by=country&view=table`, {
        '/api/path-funnel': (asked) => ({ ...GROUPS(asked), others }),
      })
      expect(await screen.findByRole('row', { name: /^1 other 100 50/ })).toBeVisible()
    })

    it('keeps the direction that people chose, in this browser', async () => {
      const first = groups()
      expect(await radio('Left to right')).toBeChecked()
      await first.user.click(await radio('Top to bottom'))
      expect(await radio('Top to bottom')).toBeChecked()
      first.close()
      const second = groups()
      expect(await radio('Top to bottom')).toBeChecked()
      await second.user.click(await radio('Left to right'))
      second.close()
      // Nothing is kept: it goes as it fits.
      const third = groups()
      expect(await radio('Left to right')).toBeChecked()
      third.close()
      groups('&by=country', 340)
      expect(await radio('Top to bottom')).toBeChecked()
    })

    it('says when nobody started', async () => {
      const nobody = (asked: URLSearchParams) => ({
        data: FUNNEL(asked).data.map((step) => ({ ...step, users: 0 })),
        ...{ groups: [], others: null, apart: [] },
      })
      page(`/funnel?${STEPS}&by=country`, { '/api/path-funnel': nobody })
      await title(/^Nobody did “Signed up” here/)
      expect(screen.queryByRole('button', { name: /^See the ways/ })).toBeNull()
    })
  })

  describe('with a step that people can skip', () => {
    const SKIPPED = (asked: URLSearchParams) => {
      const at = Number(asked.get('optional')) - 1
      const mark = { optional: true, went_on: 150 }
      const { data, ...funnel } = FUNNEL(asked)
      return { ...funnel, data: data.map((step, k) => (k === at ? { ...step, ...mark } : step)) }
    }
    const STEPS = `${AUTUMN}&events=Signed+up,Opened+project,Created+project`
    const skipped = (more = '&optional=2') => {
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1100)
      return page(`/funnel?${STEPS}${more}`, { '/api/path-funnel': SKIPPED })
    }
    const says = 'After “Opened project”, 25% go on to “Created project”'

    it('says what comes after it', async () => {
      const { user, words, asked } = skipped('')
      await user.click(await word('Step 2: Opened project'))
      await user.click(await word('People can skip it'))
      expect(words().optional).toBe('2')
      expect(await screen.findByRole('heading', { name: says })).toBeVisible()
      expect(asked('/api/path-funnel')[0].optional).toBe('2')
      expect(screen.getByRole('radio', { name: 'Left to right' })).toBeChecked() // the rings
      expect(sentence()).toMatch(
        /^How many people did Signed up, with or without Opened project, then Created project/
      )
      await user.click(await word('Step 2: Opened project'))
      await user.click(await word('People can skip it'))
      expect(words()).not.toHaveProperty('optional')
    })

    it('stays one that people can skip when it is another event', async () => {
      const { user, words } = skipped()
      await user.click(await word('Step 2: Opened project'))
      await user.click(await screen.findByRole('option', { name: 'Completed task' }))
      expect(words()).toMatchObject({
        ...{ events: 'Signed up,Completed task,Created project', optional: '2' },
      })
    })

    it('leaves the verb of the steps around it', async () => {
      page(`/funnel?${AUTUMN}&events=Signed+up,/demo,Created+project&optional=2`)
      await word('Step 2: /demo')
      expect(sentence()).toMatch(/did Signed up, with or without \/demo, then Created project/)
    })

    it('is not in the steps to start from next time', async () => {
      const first = skipped()
      await screen.findByRole('heading', { name: says })
      first.close()
      const { words } = page()
      await waitFor(() => expect(words().events).toBe('Signed up,Created project'))
    })

    it('cannot be the first one, nor the last one', async () => {
      const { user } = skipped('')
      for (const name of ['Step 1: Signed up', 'Step 3: Created project']) {
        await user.click(await word(name))
        expect(await word('Remove this step')).toBeVisible()
        expect(screen.queryByRole('button', { name: 'People can skip it' })).toBeNull()
        await user.keyboard('{Escape}')
      }
    })

    it('stays the same step when another one goes away', async () => {
      const { user, words } = page(`/funnel?${STEPS},Upgraded+plan&optional=3`)
      await user.click(await word('Step 1: Signed up'))
      await user.click(await word('Remove this step'))
      expect(words()).toMatchObject({
        ...{ events: 'Opened project,Created project,Upgraded plan', optional: '2' },
      })
      await user.click(await word('Step 3: Upgraded plan'))
      await user.click(await word('Remove this step'))
      expect(words()).not.toHaveProperty('optional')
    })

    it('has its own ring, with the people who did it on the way', async () => {
      const follow = async (name: string) => {
        const { user, words, close } = skipped()
        await user.click(await word(name))
        const thread = JSON.parse(words().thread)
        close()
        return thread
      }
      expect(await follow('Follow the 600 people of step 2, “Opened project”')).toEqual([
        { did: 'Signed up' },
        { did: 'Opened project', before: 'Created project' },
      ])
      expect(await follow('Follow the 500 people of step 3, “Created project”')).toEqual([
        { did: 'Signed up' },
        { did: 'Created project' },
      ])
    })

    it('is in the table, with those who went on', async () => {
      skipped('&optional=2&view=table')
      const rows = await screen.findAllByRole('row')
      const cells = rows.map((row) => [...row.children].map(({ textContent }) => textContent))
      expect(cells.slice(1)).toEqual([
        ['Signed up', '1,000', '', '100%', '', '1,000'],
        ['Opened project', '600', '60%', '60%', '', '1,000'],
        ['Opened project, then Created project', '150', '25%', '15%', '', ''],
        ['Created project without Opened project', '350', '35%', '35%', '', ''],
        ['Created project', '500', '50%', '50%', '500', '1,000'],
      ])
    })
  })

  it('remembers the last steps of this connection', async () => {
    const first = page(`/funnel?${AUTUMN}&events=Signed+up,Created+project`)
    await screen.findByText(/^That is 40%/)
    first.close()
    const { words } = page()
    await waitFor(() => expect(words().events).toBe('Signed up,Created project'))
  })

  it('never keeps only some events: the other steps would be empty', async () => {
    const { asked } = page(`/funnel?${AUTUMN}&f_event_name=Signed+up&f_country=FR`)
    await screen.findByText(/^That is 40%/)
    expect(asked('/api/path-funnel')[0].filters).toBe('{"country":"FR"}')
    expect(sentence()).not.toMatch(/event Signed up/)
  })

  it('shows the numbers in a table, and its SQL', async () => {
    const { user } = page(`/funnel?${AUTUMN}&events=Signed+up,Opened+project&view=table`)
    const rows = await screen.findAllByRole('row')
    const cells = (row: HTMLElement) =>
      within(row)
        .getAllByRole('cell')
        .map(({ textContent }) => textContent)
    expect(cells(rows[2])).toEqual(['Opened project', '600', '60%', '60%', '400', '1,000'])
    await user.click(screen.getByRole('radio', { name: 'SQL' }))
    expect(await screen.findByText(/'Signed up'/)).toBeVisible()
  })

  it('leads to the ways between the first and the last step', async () => {
    const { user, path, words } = page(`/funnel?${AUTUMN}&events=Signed+up,Opened+project`)
    await user.click(await word(/^See the ways/))
    expect([path(), words()]).toEqual([
      '/paths',
      expect.objectContaining({ start: 'Signed up', end: 'Opened project', from: '2026-09-14' }),
    ])
  })

  it('finds its steps in older events when nothing is recent', async () => {
    const steps = ['Signed up', 'Upgraded plan']
    const { words } = page(undefined, {
      '/api/path-funnel/first-steps': (asked) => ({ steps: asked.has('start_date') ? [] : steps }),
    })
    await waitFor(() => expect(words().events).toBe('Signed up,Upgraded plan'))
  })

  it('says why when the server cannot find its steps', async () => {
    const lost = () => Promise.reject(new Error('Too many events'))
    page(undefined, { '/api/path-funnel/first-steps': lost })
    expect(await screen.findByRole('alert')).toHaveTextContent('Too many events')
  })

  it('says why when it cannot know the events', async () => {
    const lost = () => Promise.reject(new Error('No table events'))
    page(undefined, { '/api/pivot?event_name': lost })
    expect(await screen.findByRole('alert')).toHaveTextContent('No table events')
  })

  it('has nothing to say about a warehouse without events', async () => {
    page(undefined, { '/api/pivot?event_name': { data: [] } })
    expect(await screen.findByRole('heading', { name: 'Nothing happened here' })).toBeVisible()
  })
})
