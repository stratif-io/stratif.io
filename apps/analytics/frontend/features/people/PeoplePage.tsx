import { useState } from 'react'
import { Answer, Sentence } from '@stratif-io/design-system'
import { Ending } from '@/features/question/components/Ending'
import { useNothing } from '@/features/question/hooks/useNothing'
import { PeopleList } from './components/PeopleList'
import { Person } from './components/Person'
import { usePeople } from './hooks/usePeople'
import { usePerson } from './hooks/usePerson'

export function PeoplePage() {
  const nothing = useNothing()
  const [typed, setTyped] = useState('')
  const list = usePeople(typed)
  const { person, choose } = usePerson(list)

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
            onChoose={choose}
          />
          <div className="min-h-0 min-w-0 wrap-anywhere desk:-mx-2 desk:overflow-y-auto desk:px-2">
            {person && <Person key={person} name={person} />}
          </div>
        </div>
      )}
    </div>
  )
}
