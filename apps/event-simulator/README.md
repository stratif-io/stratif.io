# The maths of product analytics

Pages to play with: move a setting, see the curve and where its numbers come from.

```bash
bun run --cwd apps/event-simulator dev:web   # http://localhost:5180
```

- `/`: retention. 1,000 dots, one per user, beside the formulas that predict them.
- `/active-users`: DAU, MAU, stickiness and the K-factor. One dot per user, above
  the day they signed up. Gives the `uv run seed --audience` command that
  generates these users.
- `/studio`: the former editor of the scenarios of `uv run seed`, until the pages
  replace it. It needs its server: `bun run dev:simulator` starts both.

`src/model/` holds the formulas and the draw of the users, without interface. Every
number of a page comes from it. The settings are in the address: a link opens the same curve.

Not part of the releases yet.
