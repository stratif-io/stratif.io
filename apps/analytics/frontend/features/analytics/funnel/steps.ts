/** The steps of a funnel, as its address says them. */

export interface Step {
  name: string
  /** People can go without it from the step before to the next one. */
  optional?: boolean
}

export const WORD = 'events'
const OPTIONAL = 'optional' // the numbers of the steps that people can skip: the first step is 1

/** Names in one text, "a,b". The comma of a name comes after a backslash. */
export const joined = (names: string[]) => names.map((name) => name.replace(/,/g, '\\,')).join()
export const namesIn = (text: string | null) =>
  text?.match(/(\\,|[^,])+/g)?.map((name) => name.replace(/\\,/g, ',')) ?? []

/** A step that is between two others can be skipped, unless people can skip one of these. */
export function canSkip(steps: Step[], at: number): boolean {
  const [before, after] = [steps[at - 1], steps[at + 1]]
  if (!before || !after || before.optional || after.optional) return false
  return after.name !== steps[at].name
}

/** Whether people have already done it, at a step that nobody can skip. */
export const isAgain = (steps: Step[], at: number) =>
  steps.slice(0, at).some(({ name, optional }) => !optional && name === steps[at].name)

/** Without the marks that make no sense. Of two in a row, the first one stays. */
function tidy(steps: Step[]): Step[] {
  return steps.reduce<Step[]>((done, { name, optional }, at) => {
    const next = steps.slice(at + 1, at + 2).map(({ name }) => ({ name }))
    const isRight = optional && canSkip([...done, { name }, ...next], at)
    return [...done, isRight ? { name, optional } : { name }]
  }, [])
}

export function readSteps(address: URLSearchParams): Step[] {
  const skipped = namesIn(address.get(OPTIONAL)).map(Number)
  const steps = namesIn(address.get(WORD)).map((name, k) => ({
    name,
    optional: skipped.includes(k + 1),
  }))
  return tidy(steps)
}

/** What the address says of these steps. It is what the server is asked too. */
export function wordsOf(steps: Step[]) {
  const skipped = tidy(steps).flatMap(({ optional }, k) => (optional ? k + 1 : []))
  return {
    [WORD]: joined(steps.map(({ name }) => name)),
    [OPTIONAL]: skipped.join() || null,
  }
}
