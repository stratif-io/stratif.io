"""What the API says of itself, for people, agents and tools: /openapi.json has it all."""

ABOUT = """
The questions of the interface, for a program: the same numbers, in JSON, from your own
server. Your database computes each answer, and most of them are kept for five minutes.

- `connection_id` says which connection answers. Its id is in `/api/connections/`. With a
  single connection, it can be left out.
- `start_date` and `end_date` are days, `2026-12-01`, or moments, `2026-12-01T10:00:00`.
  Both are in the period. Without them, an answer is about the whole history.
- `filters` keeps a part of the events: `{"country": "US"}`, or `{"country": "US|FR"}`
  for several values. The properties are in `/api/pivot/options`, after the times.
- `people` keeps the people of a thread, whatever the question is about.
- Most questions take these words. One that a question does not have is refused.
- `sql` is the query behind an answer, without `people`. Its `events` is what the setup
  says: `/api/query-studio/execute` knows it.
- When there is no answer, `detail` says why, in one sentence. 400: the question is not
  right. 409: the connection has no setup yet. 503: the database is not there.

Until version 1.0, an address can change from a version to the next. The release notes
say so.
""".strip()

SECTIONS = [
    {"name": "Overview", "description": "What happened, and the main numbers"},
    {"name": "People", "description": "Who they are, and what they did"},
    {"name": "Audience", "description": "Where people come from"},
    {"name": "Behavior", "description": "What people do"},
    {"name": "Conversion", "description": "How many get to the end"},
    {"name": "Retention", "description": "How many come back"},
    {"name": "Data", "description": "The events, and any number of them"},
    {"name": "Setup", "description": "The connections, and where their events are"},
]
