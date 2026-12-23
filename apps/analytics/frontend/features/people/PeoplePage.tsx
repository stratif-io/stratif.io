import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Answer, Sentence } from '@stratif-io/design-system'
import { Ending } from '@/features/question/components/Ending'
import { useAsk } from '@/features/question/hooks/useAsk'
import { useNothing } from '@/features/question/hooks/useNothing'
import { PeopleList } from './components/PeopleList'
import { Person } from './components/Person'
import { usePeople } from './hooks/usePeople'

const WORD = 'person'

export function PeoplePage() {
  const [address] = useSearchParams()
  const ask = useAsk()
  const nothing = useNothing()
  const [typed, setTyped] = useState('')
  const list = usePeople(typed)

  // Without a name we show the last one who was here. It goes to the address too.
  const asked = address.get(WORD)
  const last = list.people?.[0]?.user_id
  useEffect(() => {
    if (!asked && last) ask({ words: { [WORD]: last }, replace: true })
  }, [ask, asked, last])
  const person = asked ?? last

  return (
    <div className="flex flex-col desk:h-full">
      <Sentence>
        Who was here <Ending />
      </Sentence>
      {list.total === 0 && !list.search ? (
        <Answer {...nothing} />
      ) : (
        <div className="grid min-h-0 flex-1 gap-10 desk:grid-cols-[236px_minmax(0,1fr)] max-desk:mt-3.5 max-desk:gap-2.5">
          <PeopleList
            list={list}
            typed={typed}
            onType={setTyped}
            person={person}
            onChoose={(person) => ask({ words: { [WORD]: person } })}
          />
          <div className="min-h-0 min-w-0 wrap-anywhere desk:-mx-2 desk:overflow-y-auto desk:px-2">
            {person && <Person key={person} name={person} />}
          </div>
        </div>
      )}
    </div>
  )
}
