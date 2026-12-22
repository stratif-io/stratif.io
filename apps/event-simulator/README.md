# The maths of product analytics

Pages to play with: see what each person does, and what it makes of the numbers
that everyone looks at.

```bash
bun run dev:simulator   # http://localhost:5180
```

| Page            | One dot is                           | It explains                                             |
| --------------- | ------------------------------------ | ------------------------------------------------------- |
| `/`             |                                      | Nine stories of known products: growth, churn, a funnel |
| `/retention`    | a user                               | Churn, survival, retention                              |
| `/active-users` | a user, above the day they signed up | DAU, MAU, stickiness, K-factor, campaigns, outages      |
| `/session`      | a session                            | Conversion, events per session, which step to fix       |

Every page shows the same scenario: a story, and what was changed in it. It is in the
address, so a link opens the same thing. Each page gives the `uv run seed` command that
writes these users in a data warehouse.

- `src/model/` holds the formulas and the draw of the people, without interface. Every
  number of a page comes from it.
- The stories are in `services/event_simulator/stories.json`, which the seeder reads too.

Not part of the releases yet.
