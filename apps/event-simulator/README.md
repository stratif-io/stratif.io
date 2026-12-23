# The maths of product analytics

See what each person does, and what it makes of the numbers that everyone looks at.

```bash
bun run dev:simulator   # http://localhost:5180
```

| Page    | It shows                                                                        |
| ------- | ------------------------------------------------------------------------------- |
| `/`     | Nine stories of known products: growth, churn, a funnel                         |
| `/play` | The people of a story, from one to 10,000, and the formulas that add up to them |

On `/play`, people are a Markov chain. One dot is a person: they come from the left, follow the
arrows from step to step, go away, come back, and leave for good. Each arrow has its chance. Below, one line is their life. Read by date, the lines add up to DAU
and MAU. All moved to the same first day, they add up to retention.

The story, the number of people and what was changed are in the address, so a link opens the
same thing. The page gives the `uv run seed` command that writes the story in a data warehouse.

- `src/model/` holds the formulas and the draw of the people, without interface. Every
  number of the page comes from it.
- The stories are in `services/event_simulator/stories.json`, which the seeder reads too.

Not part of the releases yet.
