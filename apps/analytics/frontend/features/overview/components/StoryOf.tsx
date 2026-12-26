import { Chapter, Chapters, Habit, type Told } from '@stratif-io/design-system'
import { Failed } from '@/features/question/components/Failed'
import { useFollow } from '@/features/question/hooks/useFollow'
import { useScope } from '@/features/question/hooks/useScope'
import { usePeople } from '@/features/thread/hooks/useLine'
import { useAbout } from '@/features/thread/hooks/useThread'
import type { Story, StoryMoment } from '@/types'
import type { useStory } from '../hooks/useStory'
import { asksMore, changeOfHabit, chapterOf, lastDayOf, onceOf, only, type Piece } from '../story'

interface Props {
  query: ReturnType<typeof useStory>
  /** The moment to look at, here or on the curve. */
  lit: StoryMoment | null
  onLight: (moment: StoryMoment | null) => void
}

const LABEL = 'What happened'

/** What happened in the period, and what people do. Every number goes to its people. */
export function StoryOf({ query, lit, onLight }: Props) {
  const { data: story, error, isPlaceholderData: old } = query
  if (error) return <Failed query={query} />
  if (!story) return <Chapters label={LABEL} />
  return (
    <>
      {story.moments.length > 0 && (
        <Chapters label={LABEL} old={old}>
          {story.moments.map((moment) => (
            <Moment
              key={`${moment.kind} ${moment.from}`}
              moment={moment}
              story={story}
              lit={moment === lit}
              onLight={(isOn) => onLight(isOn ? moment : null)}
            />
          ))}
        </Chapters>
      )}
      <Habits story={story} old={old} />
    </>
  )
}

function Moment({
  moment,
  story,
  ...light
}: {
  moment: StoryMoment
  story: Story
  lit: boolean
  onLight: (isOn: boolean) => void
}) {
  const about = useAbout()
  const { line } = usePeople(asksMore(moment) ? [only(moment)] : null, {
    until: lastDayOf(moment),
  })
  const { title, says, adds } = chapterOf(moment, story, about, line)
  const told = useTold()
  return <Chapter title={title} says={told(says)} adds={told(adds)} {...light} />
}

function Habits({ story, old }: { story: Story; old: boolean }) {
  const about = useAbout()
  const told = useTold()
  const { change, unit } = story
  // With a condition, the rest of what they did is not counted: did they leave?
  const isAll = !Object.values(useScope().filters).some(Boolean)
  const habits = [isAll ? onceOf(story) : [], change ? changeOfHabit(change, unit, about) : []]
  if (!habits.some((habit) => habit.length)) return null
  return (
    <div className="grid gap-x-[34px] gap-y-3 desk:grid-cols-2">
      {habits.map((habit, i) => habit.length > 0 && <Habit key={i} says={told(habit)} old={old} />)}
    </div>
  )
}

/** Each number, with the way to its people. */
function useTold() {
  const { sew } = useFollow()
  return (pieces: Piece[]): Told[] =>
    pieces.map((piece) =>
      typeof piece === 'string' ? piece : { text: piece.text, onSelect: () => sew(...piece.sew) }
    )
}
