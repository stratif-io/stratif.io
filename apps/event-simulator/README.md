# The maths of product analytics

See what each person does, and what it makes of the numbers that everyone looks at.

```bash
bun run dev:simulator   # http://localhost:5180
```

| Page    | It shows                                                                        |
| ------- | ------------------------------------------------------------------------------- |
| `/`     | Nine stories of known products: growth, churn, a funnel                         |
| `/play` | The people of a story, from one to 10,000, and the formulas that add up to them |

On `/play`, one dot is a person. The same people are shown in two ways:

- **Their life**: they come from the left and cross milestones as they come back. The longer they
  stay away, the lower they sink, and after 30 days they are lost. Their colour says what they have
  become: new, regular, addict, whale, asleep, passer-by or churned. The green band is DAU, and
  all above the red line is MAU.
- **A session**: a Markov chain. They follow the arrows from step to step, and each has its chance.

Pointing at a formula lights the people that it counts, and a click keeps them lit. A click on a
person follows them: their events are listed, and a ring marks the formulas that count them.

Whales are a setting: how much people differ in their chance to reach the last step. The average
does not move, only who makes it.

The story, the number of people and what was changed are in the address, so a link opens the
same thing. The page gives the `uv run seed` command that writes the story in a data warehouse.

- `src/model/` holds the formulas and the draw of the people, without interface. Every
  number of the page comes from it.
- The stories are in `services/event_simulator/stories.json`, which the seeder reads too.

Not part of the releases yet.
