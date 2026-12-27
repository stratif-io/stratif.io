"""Discourse is recognised by the days of its members, and its robots are not people."""

import pytest

pytestmark = pytest.mark.parametrize(
    "engine",
    [pytest.param("postgresql", marks=pytest.mark.xdist_group("postgresql"))],
    indirect=True,
)

# As its migrations create them, without the columns that do not matter here.
TABLES = """
    CREATE TABLE users (id INTEGER PRIMARY KEY, username VARCHAR(60) NOT NULL,
        trust_level INTEGER NOT NULL, locale VARCHAR(10),
        created_at TIMESTAMP NOT NULL, updated_at TIMESTAMP NOT NULL);
    CREATE TABLE user_visits (id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL,
        visited_at DATE NOT NULL, posts_read INTEGER, mobile BOOLEAN DEFAULT FALSE);
    CREATE TABLE topics (id SERIAL PRIMARY KEY, title VARCHAR NOT NULL, user_id INTEGER,
        archetype VARCHAR NOT NULL DEFAULT 'regular', created_at TIMESTAMP NOT NULL,
        deleted_at TIMESTAMP);
    CREATE TABLE posts (id SERIAL PRIMARY KEY, user_id INTEGER, topic_id INTEGER NOT NULL,
        post_number INTEGER NOT NULL, post_type INTEGER NOT NULL DEFAULT 1,
        created_at TIMESTAMP NOT NULL, deleted_at TIMESTAMP);
    CREATE TABLE user_actions (id SERIAL PRIMARY KEY, action_type INTEGER NOT NULL,
        user_id INTEGER NOT NULL, acting_user_id INTEGER, target_post_id INTEGER,
        created_at TIMESTAMP NOT NULL);
    INSERT INTO users VALUES
        (-1, 'system', 4, NULL, '2026-01-01 00:00', '2026-01-01 00:00'),
        (1, 'ann', 2, 'fr', '2026-01-02 09:00', '2026-01-02 09:00'),
        (2, 'bob', 0, NULL, '2026-01-03 09:00', '2026-01-03 09:00');
    INSERT INTO user_visits (user_id, visited_at, mobile) VALUES
        (1, '2026-01-02', FALSE), (1, '2026-01-09', TRUE), (2, '2026-01-03', TRUE);
    INSERT INTO topics (id, title, user_id, archetype, created_at, deleted_at) VALUES
        (1, 'Welcome', -1, 'regular', '2026-01-01 00:00', NULL),
        (2, 'Hello', 1, 'regular', '2026-01-02 10:00', NULL),
        (3, 'Oops', 1, 'regular', '2026-01-02 11:00', '2026-01-02 11:05'),
        (4, 'For you only', 1, 'private_message', '2026-01-03 10:00', NULL);
    INSERT INTO posts (user_id, topic_id, post_number, post_type, created_at) VALUES
        (-1, 1, 1, 1, '2026-01-01 00:00'), (1, 2, 1, 1, '2026-01-02 10:00'),
        (2, 2, 2, 1, '2026-01-03 09:30'), (1, 2, 3, 1, '2026-01-09 08:00'),
        -- Somebody pinned the topic, and Bob answers in private.
        (1, 2, 4, 3, '2026-01-09 08:10'), (2, 4, 2, 1, '2026-01-03 11:00');
    -- Bob liked what Ann wrote: a row for him, and one for her.
    INSERT INTO user_actions (action_type, user_id, acting_user_id, created_at) VALUES
        (1, 2, 2, '2026-01-03 09:31'), (2, 1, 2, '2026-01-03 09:31')
"""


def test_what_the_members_do(search, count):
    connection, found = search(TABLES)
    assert found["tool"] == "Discourse"
    assert count(connection, found) == {
        "signed up": (2, 2),
        "visited": (3, 2),
        "topic started": (1, 1),
        "replied": (2, 2),
        "liked": (1, 1),
    }


@pytest.mark.parametrize(
    ("by", "events"),
    [
        ("trust level", {"2": 5, "0": 4}),
        ("device", {"desktop": 1, "mobile": 2, None: 6}),
        ("language", {"fr": 5, None: 4}),
    ],
)
def test_what_is_known_of_them(search, add_up, by, events):
    assert add_up(*search(TABLES), by, "count_events") == events
